-- ============================================================================
-- classroom_checklist: tugas sebagai checklist aktivitas yang memakai mode yang sudah ada.
-- Guru memilih item (deck tugas) + aktivitas: flashcard / writing / kanji_speed / kotoba_guess (dilaporkan
-- aplikasi siswa sebagai jumlah sesi selesai + skor) dan quiz (dinilai server lewat start/submit_attempt).
-- Penilaian akhir oleh guru: classroom_grades (nilai 0..100 + catatan) per siswa per tugas.
--
-- settings (kind = 'checklist'):
--   { kind:'checklist', content:'kotoba'|'kanji', showResultToStudent,
--     activities:[ {type:'flashcard'|'writing'|'kanji_speed'|'kotoba_guess', times 1..10} |
--                  {type:'quiz', directions[], answerMode, secondsPerQuestion} ] }   (1..6, maks 1 quiz)
-- Selesai (classroom_student_done): semua aktivitas count >= times (quiz: >= 1 pengumpulan).
-- Tugas jenis lama tetap berjalan; "selesai" untuknya = pernah mengumpulkan.
-- Rancangan: docs/architecture/KELAS_GURU_MVP.md bagian 20. Idempoten.
-- ============================================================================

alter table public.assignments drop constraint if exists assignments_kind_check;
alter table public.assignments add constraint assignments_kind_check
  check (kind in ('kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom', 'checklist'));

create table if not exists public.classroom_progress (
  assignment_id uuid         not null references public.assignments (id) on delete cascade,
  user_id       uuid         not null references auth.users (id) on delete cascade,
  activity      int          not null check (activity between 0 and 5),
  count         int          not null default 0 check (count >= 0),
  best_score    numeric(8,2),
  last_score    numeric(8,2),
  updated_at    timestamptz  not null default now(),
  primary key (assignment_id, user_id, activity)
);

create table if not exists public.classroom_grades (
  assignment_id uuid         not null references public.assignments (id) on delete cascade,
  user_id       uuid         not null references auth.users (id) on delete cascade,
  grade         numeric(5,2) check (grade is null or grade between 0 and 100),
  comment       text         check (comment is null or char_length(comment) <= 500),
  updated_at    timestamptz  not null default now(),
  primary key (assignment_id, user_id)
);

alter table public.classroom_progress enable row level security;
alter table public.classroom_grades   enable row level security;
drop policy if exists classroom_progress_select on public.classroom_progress;
create policy classroom_progress_select on public.classroom_progress for select to authenticated
  using (user_id = auth.uid() or public.is_assignment_teacher(assignment_id));
drop policy if exists classroom_grades_select on public.classroom_grades;
create policy classroom_grades_select on public.classroom_grades for select to authenticated
  using (user_id = auth.uid() or public.is_assignment_teacher(assignment_id));
revoke all on public.classroom_progress, public.classroom_grades from anon, authenticated;
grant select on public.classroom_progress, public.classroom_grades to authenticated;

-- Hapus progres & nilai ikut terhapus saat siswa keluar / dikeluarkan.
create or replace function public.classroom_purge_member(p_class uuid, p_user uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.submissions s using public.assignments a
   where s.assignment_id = a.id and a.class_id = p_class and s.user_id = p_user;
  delete from public.classroom_progress p using public.assignments a
   where p.assignment_id = a.id and a.class_id = p_class and p.user_id = p_user;
  delete from public.classroom_grades g using public.assignments a
   where g.assignment_id = a.id and a.class_id = p_class and g.user_id = p_user;
  delete from public.class_members where class_id = p_class and user_id = p_user;
$$;
revoke all on function public.classroom_purge_member(uuid, uuid) from public, anon, authenticated;

create or replace function public.classroom_normalize_checklist(p_settings jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_s       jsonb := coalesce(p_settings, '{}'::jsonb);
  v_show    text := case when v_s->>'showResultToStudent' = 'score' then 'score' else 'score_and_answers' end;
  v_content text := case when v_s->>'content' = 'kanji' then 'kanji' else 'kotoba' end;
  v_out     jsonb := '[]'::jsonb;
  v_act     jsonb;
  v_type    text;
  v_dirs    text[];
  v_quiz    int := 0;
begin
  if jsonb_typeof(v_s->'activities') is distinct from 'array' or jsonb_array_length(v_s->'activities') not between 1 and 6 then
    raise exception 'Tugas harus punya 1 sampai 6 aktivitas.' using errcode = 'P0001';
  end if;
  for v_act in select value from jsonb_array_elements(v_s->'activities') loop
    v_type := v_act->>'type';
    if v_type in ('flashcard', 'writing', 'kanji_speed', 'kotoba_guess') then
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', v_type,
        'times', least(greatest(coalesce((v_act->>'times')::int, 1), 1), 10)));
    elsif v_type = 'quiz' then
      v_quiz := v_quiz + 1;
      select coalesce(array_agg(distinct d), '{}') into v_dirs
        from unnest(public.classroom_jsonb_text_array(v_act->'directions')) d
       where d in ('jp_id', 'id_jp', 'kanji_reading');
      if cardinality(v_dirs) = 0 then v_dirs := array['jp_id']; end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', 'quiz',
        'directions', to_jsonb(v_dirs),
        'answerMode', case when v_act->>'answerMode' = 'typed' then 'typed' else 'choice' end,
        'secondsPerQuestion', least(greatest(coalesce((v_act->>'secondsPerQuestion')::int, 20), 0), 120)));
    else
      raise exception 'Jenis aktivitas tidak dikenal.' using errcode = '22023';
    end if;
  end loop;
  if v_quiz > 1 then
    raise exception 'Maksimal satu kuis per tugas.' using errcode = 'P0001';
  end if;
  return jsonb_build_object('kind', 'checklist', 'content', v_content, 'activities', v_out, 'showResultToStudent', v_show);
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'Pengaturan tugas tidak valid.' using errcode = '22023';
end;
$$;

create or replace function public.classroom_quiz_activity_index(p_settings jsonb)
returns int language sql immutable set search_path = public as $$
  select (a.ord - 1)::int from jsonb_array_elements(coalesce(p_settings->'activities', '[]'::jsonb)) with ordinality a(value, ord)
   where a.value->>'type' = 'quiz' order by a.ord limit 1;
$$;

create or replace function public.classroom_quiz_activity(p_settings jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select p_settings->'activities'->public.classroom_quiz_activity_index(p_settings);
$$;

-- Sudah selesai mengerjakan tugas? checklist: semua aktivitas mencapai target; jenis lain: pernah mengumpulkan.
create or replace function public.classroom_student_done(p_assignment uuid, p_user uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_a public.assignments;
begin
  select * into v_a from public.assignments where id = p_assignment;
  if not found then return false; end if;
  if v_a.kind <> 'checklist' then
    return exists (select 1 from public.submissions s
                    where s.assignment_id = p_assignment and s.user_id = p_user and s.submitted_at is not null);
  end if;
  return not exists (
    select 1 from jsonb_array_elements(v_a.settings->'activities') with ordinality a(value, ord)
     where coalesce((select p.count from public.classroom_progress p
                      where p.assignment_id = p_assignment and p.user_id = p_user and p.activity = a.ord - 1), 0)
           < case when a.value->>'type' = 'quiz' then 1 else coalesce((a.value->>'times')::int, 1) end
  );
end;
$$;

revoke all on function public.classroom_normalize_checklist(jsonb)      from public, anon, authenticated;
revoke all on function public.classroom_quiz_activity_index(jsonb)      from public, anon, authenticated;
revoke all on function public.classroom_quiz_activity(jsonb)            from public, anon, authenticated;
revoke all on function public.classroom_student_done(uuid, uuid)        from public, anon, authenticated;

-- Aplikasi siswa melaporkan satu sesi aktivitas selesai (flashcard/menulis/arcade), dengan skor bila ada.
-- Sesi yang dilaporkan < 5 detik setelah laporan sebelumnya untuk aktivitas yang sama tidak dihitung (klik ganda).
create or replace function public.report_activity(p_assignment uuid, p_activity int, p_score numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.classroom_require_uid();
  v_a    public.assignments;
  v_type text;
  v_row  public.classroom_progress;
  v_score numeric := case when p_score is null then null else least(greatest(p_score, 0), 999999) end;
begin
  select * into v_a from public.assignments where id = p_assignment;
  if not found or v_a.status = 'draft' or not public.is_class_member(v_a.class_id) then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_a.kind <> 'checklist' then
    raise exception 'Tugas ini tidak memakai checklist aktivitas.' using errcode = 'P0001';
  end if;
  if v_a.status = 'closed' then
    raise exception 'Tugas sudah ditutup guru.' using errcode = 'P0001';
  end if;
  if v_a.opens_at > now() then
    raise exception 'Tugas belum dibuka.' using errcode = 'P0001';
  end if;
  v_type := v_a.settings->'activities'->(coalesce(p_activity, -1))->>'type';
  if v_type is null or v_type = 'quiz' then
    raise exception 'Aktivitas tidak valid.' using errcode = '22023';
  end if;

  select * into v_row from public.classroom_progress
   where assignment_id = p_assignment and user_id = v_uid and activity = p_activity for update;
  if found and v_row.updated_at > now() - interval '5 seconds' then
    return jsonb_build_object('activity', v_row.activity, 'count', v_row.count, 'best_score', v_row.best_score, 'counted', false);
  end if;
  insert into public.classroom_progress (assignment_id, user_id, activity, count, best_score, last_score)
  values (p_assignment, v_uid, p_activity, 1, v_score, v_score)
  on conflict (assignment_id, user_id, activity) do update
    set count = classroom_progress.count + 1,
        best_score = case when excluded.best_score is null then classroom_progress.best_score
                          else greatest(coalesce(classroom_progress.best_score, excluded.best_score), excluded.best_score) end,
        last_score = coalesce(excluded.last_score, classroom_progress.last_score),
        updated_at = now()
  returning * into v_row;
  return jsonb_build_object('activity', v_row.activity, 'count', v_row.count, 'best_score', v_row.best_score, 'counted', true);
end;
$$;

-- Nilai akhir dari guru (0..100, boleh kosong) + catatan untuk satu siswa.
create or replace function public.set_student_grade(p_assignment uuid, p_user uuid, p_grade numeric, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_a public.assignments;
begin
  perform public.classroom_require_uid();
  select * into v_a from public.assignments where id = p_assignment;
  if not found or not public.is_class_teacher(v_a.class_id) then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.class_members where class_id = v_a.class_id and user_id = p_user) then
    raise exception 'Siswa tidak ada di kelas ini.' using errcode = 'P0002';
  end if;
  if p_grade is not null and (p_grade < 0 or p_grade > 100) then
    raise exception 'Nilai harus 0 sampai 100.' using errcode = 'P0001';
  end if;
  insert into public.classroom_grades (assignment_id, user_id, grade, comment)
  values (p_assignment, p_user, round(p_grade, 2), nullif(left(btrim(coalesce(p_comment, '')), 500), ''))
  on conflict (assignment_id, user_id) do update
    set grade = excluded.grade, comment = excluded.comment, updated_at = now();
end;
$$;

-- Item tugas untuk Buku Saku: checklist = bahan belajar, boleh kapan saja; jenis lain setelah dikumpulkan / ditutup.
create or replace function public.student_assignment_items(p_assignment uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := public.classroom_require_uid();
  v_a   public.assignments;
begin
  select * into v_a from public.assignments where id = p_assignment;
  if not found or v_a.status = 'draft' or not public.is_class_member(v_a.class_id) then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_a.kind <> 'checklist' and v_a.status <> 'closed' and not exists (
       select 1 from public.submissions s
        where s.assignment_id = p_assignment and s.user_id = v_uid and s.submitted_at is not null) then
    raise exception 'Kerjakan dan kumpulkan tugasnya dulu, lalu simpan ke Buku Saku.' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id', v_a.id, 'title', v_a.title, 'kind', v_a.kind, 'settings', v_a.settings,
    'items', coalesce((select jsonb_agg(jsonb_build_object('position', i.position, 'ref_id', i.ref_id, 'payload', i.payload)
                                        order by i.position)
                         from public.assignment_items i where i.assignment_id = p_assignment), '[]'::jsonb)
  );
end;
$$;

create or replace function public.classroom_normalize_settings(p_kind text, p_settings jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_s      jsonb := coalesce(p_settings, '{}'::jsonb);
  v_dirs   text[];
  v_secs   int;
  v_reps   int;
  v_show   text := coalesce(v_s->>'showResultToStudent', 'score_and_answers');
begin
  if v_show not in ('score', 'score_and_answers') then v_show := 'score_and_answers'; end if;
  if p_kind = 'custom' then
    return public.classroom_normalize_custom(v_s);
  elsif p_kind = 'checklist' then
    return public.classroom_normalize_checklist(v_s);
  elsif p_kind in ('kotoba_quiz', 'kanji_quiz') then
    select coalesce(array_agg(distinct d), '{}') into v_dirs
      from unnest(public.classroom_jsonb_text_array(v_s->'directions')) d
     where d in ('jp_id', 'id_jp', 'kanji_reading');
    if cardinality(v_dirs) = 0 then v_dirs := array['jp_id']; end if;
    v_secs := least(greatest(coalesce((v_s->>'secondsPerQuestion')::int, 20), 0), 120);
    return jsonb_build_object(
      'kind', p_kind,
      'directions', to_jsonb(v_dirs),
      'answerMode', case when v_s->>'answerMode' = 'typed' then 'typed' else 'choice' end,
      'secondsPerQuestion', v_secs,
      'showResultToStudent', v_show
    );
  else
    v_reps := least(greatest(coalesce((v_s->>'repetitions')::int, 1), 1), 5);
    return jsonb_build_object('kind', p_kind, 'repetitions', v_reps, 'showOutline', false, 'showResultToStudent', v_show);
  end if;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'Pengaturan tugas tidak valid.' using errcode = '22023';
end;
$$;

create or replace function public.save_assignment(
  p_class        uuid,
  p_id           uuid,
  p_kind         text,
  p_title        text,
  p_instructions text,
  p_settings     jsonb,
  p_items        jsonb,
  p_opens_at     timestamptz default null,
  p_due_at       timestamptz default null,
  p_max_attempts int default 1
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_class    public.classes;
  v_a        public.assignments;
  v_has_subs boolean := false;
  v_settings jsonb;
  v_n        int;
  v_item     jsonb;
  v_pos      int := 0;
  v_id       uuid;
begin
  perform public.classroom_require_uid();
  v_class := public.classroom_own_class(p_class);
  if v_class.archived_at is not null then
    raise exception 'Kelas sudah diarsipkan.' using errcode = 'P0001';
  end if;
  if p_due_at is not null and p_due_at <= coalesce(p_opens_at, now()) then
    raise exception 'Tenggat harus setelah waktu buka.' using errcode = 'P0001';
  end if;

  if p_id is not null then
    select * into v_a from public.assignments where id = p_id and class_id = p_class for update;
    if not found then
      raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
    end if;
    v_has_subs := public.classroom_has_work(p_id);
  end if;

  if v_has_subs then
    if coalesce(p_max_attempts, v_a.max_attempts) < v_a.max_attempts then
      raise exception 'Jumlah percobaan tidak bisa dikurangi setelah ada pengerjaan.' using errcode = 'P0001';
    end if;
    update public.assignments
       set title = btrim(coalesce(p_title, '')),
           instructions = nullif(btrim(coalesce(p_instructions, '')), ''),
           opens_at = coalesce(p_opens_at, opens_at),
           due_at = p_due_at,
           max_attempts = coalesce(p_max_attempts, max_attempts),
           updated_at = now()
     where id = p_id;
    return p_id;
  end if;

  if p_kind is null or p_kind not in ('kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom', 'checklist') then
    raise exception 'Jenis tugas tidak dikenal.' using errcode = '22023';
  end if;
  v_settings := public.classroom_normalize_settings(p_kind, p_settings);

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Daftar item tidak valid.' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_items);
  if v_n not between 1 and 50 then
    raise exception 'Tugas harus berisi 1 sampai 50 item.' using errcode = 'P0001';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item->'payload') is distinct from 'object'
       or coalesce(char_length(v_item->>'ref_id'), 0) not between 1 and 80
       or octet_length((v_item->'payload')::text) > 2048 then
      raise exception 'Item ke-% tidak valid.', v_pos + 1 using errcode = '22023';
    end if;
    if (p_kind = 'kotoba_quiz' or (p_kind in ('custom', 'checklist') and v_settings->>'content' = 'kotoba')) and (
         coalesce(v_item->'payload'->>'word', '') = '' or coalesce(v_item->'payload'->>'reading', '') = ''
         or coalesce(v_item->'payload'->>'meaningId', '') = '') then
      raise exception 'Item kosakata ke-% harus punya word, reading, meaningId.', v_pos + 1 using errcode = '22023';
    end if;
    if p_kind = 'custom' and v_settings->>'content' = 'kotoba'
       and exists (select 1 from jsonb_array_elements(v_settings->'steps') st where st->>'type' = 'write')
       and (jsonb_typeof(v_item->'payload'->'writeStrokes') is distinct from 'number'
            or (v_item->'payload'->>'writeStrokes')::numeric not between 1 and 300) then
      raise exception 'Item kosakata ke-% harus punya writeStrokes (1-300) untuk langkah menulis.', v_pos + 1 using errcode = '22023';
    end if;
    if (p_kind in ('kanji_quiz', 'kanji_write') or (p_kind in ('custom', 'checklist') and v_settings->>'content' = 'kanji')) and (
         char_length(coalesce(v_item->'payload'->>'character', '')) <> 1
         or coalesce(v_item->'payload'->>'meaningId', '') = ''
         or jsonb_typeof(v_item->'payload'->'strokeCount') is distinct from 'number'
         or (v_item->'payload'->>'strokeCount')::numeric not between 1 and 40) then
      raise exception 'Item kanji/kana ke-% harus punya character, meaningId, strokeCount (1-40).', v_pos + 1 using errcode = '22023';
    end if;
    v_pos := v_pos + 1;
  end loop;

  if p_id is null then
    if (select count(*) from public.assignments where class_id = p_class) >= 200 then
      raise exception 'Maksimal 200 tugas per kelas.' using errcode = 'P0001';
    end if;
    insert into public.assignments (class_id, kind, title, instructions, settings, item_count, opens_at, due_at, max_attempts)
    values (p_class, p_kind, btrim(coalesce(p_title, '')), nullif(btrim(coalesce(p_instructions, '')), ''),
            v_settings, v_n, coalesce(p_opens_at, now()), p_due_at, coalesce(p_max_attempts, 1))
    returning id into v_id;
  else
    v_id := p_id;
    update public.assignments
       set kind = p_kind, title = btrim(coalesce(p_title, '')),
           instructions = nullif(btrim(coalesce(p_instructions, '')), ''),
           settings = v_settings, item_count = v_n, opens_at = coalesce(p_opens_at, opens_at),
           due_at = p_due_at, max_attempts = coalesce(p_max_attempts, 1), updated_at = now()
     where id = v_id;
    delete from public.assignment_items where assignment_id = v_id;
  end if;

  insert into public.assignment_items (assignment_id, position, ref_id, payload)
  select v_id, (e.ord - 1)::int, e.value->>'ref_id', e.value->'payload'
    from jsonb_array_elements(p_items) with ordinality as e(value, ord);
  return v_id;
end;
$$;

create or replace function public.start_attempt(p_assignment uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.classroom_require_uid();
  v_a    public.assignments;
  v_sub  public.submissions;
  v_used int;
  v_secs int;
begin
  select * into v_a from public.assignments where id = p_assignment;
  if not found or not public.is_class_member(v_a.class_id) or v_a.status = 'draft' then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  -- Kunci per (tugas, siswa) agar dua klik "Mulai" tidak membuat dua percobaan.
  if v_a.kind = 'checklist' and public.classroom_quiz_activity(v_a.settings) is null then
    raise exception 'Tugas ini tidak punya kuis.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('classroom_attempt:' || p_assignment::text || ':' || v_uid::text));

  select * into v_sub from public.submissions
   where assignment_id = p_assignment and user_id = v_uid and submitted_at is null
     and expires_at + interval '30 minutes' > now()
   order by attempt_no desc limit 1;

  if not found then
    if v_a.status <> 'published' then
      raise exception 'Tugas sudah ditutup guru.' using errcode = 'P0001';
    end if;
    if v_a.opens_at > now() then
      raise exception 'Tugas belum dibuka.' using errcode = 'P0001';
    end if;
    select count(*) into v_used from public.submissions where assignment_id = p_assignment and user_id = v_uid;
    if v_used >= v_a.max_attempts then
      raise exception 'Kesempatan mengerjakan sudah habis.' using errcode = 'P0001';
    end if;
    v_secs := coalesce((v_a.settings->>'secondsPerQuestion')::int, 0);
    insert into public.submissions (assignment_id, user_id, attempt_no, seed, expires_at)
    values (p_assignment, v_uid, v_used + 1, floor(random() * 2147483647)::int,
            case when v_a.kind not in ('kanji_write', 'custom', 'checklist') and v_secs > 0
                 then now() + make_interval(secs => v_a.item_count * v_secs) + interval '2 minutes'
                 else now() + interval '3 hours' end)
    returning * into v_sub;
  end if;

  return jsonb_build_object(
    'submission_id', v_sub.id, 'attempt_no', v_sub.attempt_no, 'seed', v_sub.seed,
    'started_at', v_sub.started_at, 'expires_at', v_sub.expires_at,
    'assignment', jsonb_build_object('id', v_a.id, 'kind', v_a.kind, 'title', v_a.title,
                                     'instructions', v_a.instructions, 'settings', v_a.settings, 'due_at', v_a.due_at),
    'items', coalesce((select jsonb_agg(jsonb_build_object('position', i.position, 'ref_id', i.ref_id, 'payload', i.payload)
                                        order by i.position)
                         from public.assignment_items i where i.assignment_id = p_assignment), '[]'::jsonb)
  );
end;
$$;

create or replace function public.submit_attempt(p_submission uuid, p_answers jsonb, p_focus_lost int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := public.classroom_require_uid();
  v_sub     public.submissions;
  v_a       public.assignments;
  v_results jsonb;
  v_score   numeric;
  v_ms      int;
  v_reps    int;
  v_first   boolean;
  v_custom  jsonb;
begin
  select * into v_sub from public.submissions where id = p_submission and user_id = v_uid for update;
  if not found then
    raise exception 'Pengerjaan tidak ditemukan.' using errcode = 'P0002';
  end if;
  select * into v_a from public.assignments where id = v_sub.assignment_id;

  if v_sub.submitted_at is null then
    if now() > v_sub.expires_at + interval '30 minutes' then
      raise exception 'Waktu pengerjaan sudah habis.' using errcode = 'P0001';
    end if;
    if jsonb_typeof(coalesce(p_answers, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_answers, '[]'::jsonb)) > 200 then
      raise exception 'Jawaban tidak valid.' using errcode = '22023';
    end if;

    if v_a.kind in ('custom', 'checklist') then
      v_custom := public.classroom_grade_custom(
        case when v_a.kind = 'checklist'
             then jsonb_build_object('content', v_a.settings->>'content',
                                     'steps', jsonb_build_array(public.classroom_quiz_activity(v_a.settings)))
             else v_a.settings end,
        coalesce((select jsonb_agg(jsonb_build_object('position', i.position, 'payload', i.payload) order by i.position)
                    from public.assignment_items i where i.assignment_id = v_a.id), '[]'::jsonb),
        coalesce(p_answers, '[]'::jsonb));
      v_results := v_custom->'item_results';
      v_score := (v_custom->>'score')::numeric / 100;
      v_ms := (v_custom->>'total_ms')::int;
    else
    -- Satu jawaban per posisi (yang pertama dipakai); posisi tanpa jawaban = salah.
    with ans as (
      select distinct on ((e.value->>'position')::int)
             (e.value->>'position')::int as pos, e.value as v
        from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) with ordinality e(value, ord)
       where jsonb_typeof(e.value->'position') = 'number'
       order by (e.value->>'position')::int, e.ord
    )
    select
      jsonb_agg(r.res order by r.pos),
      avg(r.pts),
      sum(r.ms)
    into v_results, v_score, v_ms
    from (
      select i.position as pos,
             least(greatest(coalesce((a.v->>'ms')::numeric, 0), 0), 3600000)::int as ms,
             case when v_a.kind = 'kanji_write' then
               public.classroom_grade_write_item((i.payload->>'strokeCount')::int,
                                                 coalesce((v_a.settings->>'repetitions')::int, 1),
                                                 (a.v->>'mistakes')::numeric::int,
                                                 coalesce((a.v->>'completed')::boolean, false))
             else
               case when (a.v->>'dir') in (select jsonb_array_elements_text(v_a.settings->'directions'))
                         and public.classroom_grade_quiz_item(v_a.kind, i.payload, a.v->>'dir', left(a.v->>'answer', 200))
                    then 1::numeric else 0::numeric end
             end as pts,
             case when v_a.kind = 'kanji_write' then
               jsonb_build_object('position', i.position,
                 'mistakes', least(greatest(coalesce((a.v->>'mistakes')::numeric::int, 0), 0), 999),
                 'completed', coalesce((a.v->>'completed')::boolean, false),
                 'score', round(public.classroom_grade_write_item((i.payload->>'strokeCount')::int,
                                  coalesce((v_a.settings->>'repetitions')::int, 1),
                                  (a.v->>'mistakes')::numeric::int,
                                  coalesce((a.v->>'completed')::boolean, false)), 3))
             else
               jsonb_build_object('position', i.position, 'dir', a.v->>'dir', 'answer', left(a.v->>'answer', 200),
                 'correct', (a.v->>'dir') in (select jsonb_array_elements_text(v_a.settings->'directions'))
                            and public.classroom_grade_quiz_item(v_a.kind, i.payload, a.v->>'dir', left(a.v->>'answer', 200)))
             end as res
        from public.assignment_items i
        left join ans a on a.pos = i.position
       where i.assignment_id = v_a.id
    ) r;
    end if;

    update public.submissions
       set submitted_at = now(),
           item_results = coalesce(v_results, '[]'::jsonb),
           score = round(coalesce(v_score, 0) * 100, 2),
           total_ms = v_ms,
           focus_lost = least(greatest(coalesce(p_focus_lost, 0), 0), 1000),
           late = v_a.due_at is not null and now() > v_a.due_at
     where id = v_sub.id
    returning * into v_sub;

    if v_a.kind = 'checklist' then
      insert into public.classroom_progress (assignment_id, user_id, activity, count, best_score, last_score)
      values (v_a.id, v_uid, public.classroom_quiz_activity_index(v_a.settings), 1, v_sub.score, v_sub.score)
      on conflict (assignment_id, user_id, activity) do update
        set count = classroom_progress.count + 1,
            best_score = greatest(coalesce(classroom_progress.best_score, 0), excluded.best_score),
            last_score = excluded.last_score,
            updated_at = now();
    end if;
  end if;

  -- Pengerjaan pertama yang dikumpulkan siswa untuk tugas ini (stabil walau dipanggil ulang).
  select s.id = v_sub.id into v_first from public.submissions s
   where s.assignment_id = v_sub.assignment_id and s.user_id = v_uid and s.submitted_at is not null
   order by s.submitted_at, s.attempt_no limit 1;

  return jsonb_build_object(
    'submission_id', v_sub.id, 'score', v_sub.score, 'late', v_sub.late, 'first_completion', coalesce(v_first, false),
    'item_results', case when v_a.settings->>'showResultToStudent' = 'score' then null else v_sub.item_results end,
    'correct_answers', case when v_a.settings->>'showResultToStudent' = 'score' then null else (
      select jsonb_agg(jsonb_build_object('position', i.position, 'payload', i.payload) order by i.position)
        from public.assignment_items i where i.assignment_id = v_a.id) end
  );
end;
$$;

-- Sudah ada pengerjaan (kuis) atau progres aktivitas checklist: isi & aktivitas dikunci, tugas tidak bisa dihapus.
create or replace function public.classroom_has_work(p_assignment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.submissions where assignment_id = p_assignment)
      or exists (select 1 from public.classroom_progress where assignment_id = p_assignment);
$$;
revoke all on function public.classroom_has_work(uuid) from public, anon, authenticated;

create or replace function public.delete_assignment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_class uuid;
begin
  perform public.classroom_require_uid();
  select class_id into v_class from public.assignments where id = p_id;
  if v_class is null then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  perform public.classroom_own_class(v_class);
  if public.classroom_has_work(p_id) then
    raise exception 'Tugas yang sudah dikerjakan siswa tidak bisa dihapus. Tutup saja.' using errcode = 'P0001';
  end if;
  delete from public.assignments where id = p_id;
end;
$$;

create or replace function public.list_class_assignments(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := public.classroom_require_uid();
begin
  if public.is_class_teacher(p_class) then
    return coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'kind', a.kind, 'title', a.title, 'instructions', a.instructions, 'settings', a.settings,
        'item_count', a.item_count, 'opens_at', a.opens_at, 'due_at', a.due_at, 'max_attempts', a.max_attempts,
        'status', a.status, 'created_at', a.created_at,
        'submitted_count', (select count(*) from public.class_members m
                             where m.class_id = a.class_id and public.classroom_student_done(a.id, m.user_id)),
        'has_work', public.classroom_has_work(a.id)
      ) order by a.created_at desc)
      from public.assignments a where a.class_id = p_class), '[]'::jsonb);
  elsif public.is_class_member(p_class) then
    return coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'kind', a.kind, 'title', a.title, 'instructions', a.instructions, 'settings', a.settings,
        'item_count', a.item_count, 'opens_at', a.opens_at, 'due_at', a.due_at, 'max_attempts', a.max_attempts,
        'status', a.status, 'created_at', a.created_at,
        'attempts_used', (select count(*) from public.submissions s where s.assignment_id = a.id and s.user_id = v_uid),
        'best_score', (select max(s.score) from public.submissions s
                        where s.assignment_id = a.id and s.user_id = v_uid and s.submitted_at is not null),
        'submitted', public.classroom_student_done(a.id, v_uid),
        'progress', coalesce((select jsonb_agg(jsonb_build_object('activity', p.activity, 'count', p.count, 'best_score', p.best_score)
                                               order by p.activity)
                                from public.classroom_progress p where p.assignment_id = a.id and p.user_id = v_uid), '[]'::jsonb),
        'grade', (select g.grade from public.classroom_grades g where g.assignment_id = a.id and g.user_id = v_uid),
        'grade_comment', (select g.comment from public.classroom_grades g where g.assignment_id = a.id and g.user_id = v_uid),
        'in_progress_id', (select s.id from public.submissions s
                            where s.assignment_id = a.id and s.user_id = v_uid and s.submitted_at is null
                              and s.expires_at + interval '30 minutes' > now()
                            order by s.attempt_no desc limit 1)
      ) order by a.created_at desc)
      from public.assignments a where a.class_id = p_class and a.status <> 'draft'), '[]'::jsonb);
  end if;
  raise exception 'Kamu bukan anggota kelas ini.' using errcode = '42501';
end;
$$;

create or replace function public.list_my_classes()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := public.classroom_require_uid();
begin
  return jsonb_build_object(
    'teaching', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'level', c.level, 'teacher_name', c.teacher_name,
        'join_code', c.join_code, 'join_open', c.join_open, 'archived_at', c.archived_at, 'created_at', c.created_at,
        'member_count', (select count(*) from public.class_members m where m.class_id = c.id),
        'published_count', (select count(*) from public.assignments a where a.class_id = c.id and a.status = 'published')
      ) order by c.archived_at nulls first, c.created_at desc)
      from public.classes c where c.teacher_id = v_uid), '[]'::jsonb),
    'studying', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'level', c.level, 'teacher_name', c.teacher_name,
        'display_name', m.display_name, 'joined_at', m.joined_at,
        'pending_count', (
          select count(*) from public.assignments a
           where a.class_id = c.id and a.status = 'published' and a.opens_at <= now()
             and not public.classroom_student_done(a.id, v_uid))
      ) order by m.joined_at desc)
      from public.class_members m join public.classes c on c.id = m.class_id
     where m.user_id = v_uid and c.archived_at is null), '[]'::jsonb)
  );
end;
$$;

create or replace function public.teacher_class_overview(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.classroom_require_uid();
  if not public.is_class_teacher(p_class) then
    raise exception 'Kelas tidak ditemukan atau kamu bukan gurunya.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'display_name', m.display_name, 'student_no', m.student_no, 'joined_at', m.joined_at)
        order by m.student_no nulls last, m.display_name)
      from public.class_members m where m.class_id = p_class), '[]'::jsonb),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'title', a.title, 'kind', a.kind, 'status', a.status, 'due_at', a.due_at, 'created_at', a.created_at)
        order by a.created_at)
      from public.assignments a where a.class_id = p_class and a.status <> 'draft'), '[]'::jsonb),
    'cells', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', x.user_id, 'assignment_id', x.assignment_id, 'attempts', x.attempts,
        'best_score', x.best_score, 'submitted', x.done, 'late', x.late, 'grade', x.grade))
      from (
        select m.user_id, a.id as assignment_id,
               (select count(*) from public.submissions s where s.assignment_id = a.id and s.user_id = m.user_id) as attempts,
               (select max(s.score) from public.submissions s
                 where s.assignment_id = a.id and s.user_id = m.user_id and s.submitted_at is not null) as best_score,
               public.classroom_student_done(a.id, m.user_id) as done,
               coalesce((select bool_and(s.late) from public.submissions s
                          where s.assignment_id = a.id and s.user_id = m.user_id and s.submitted_at is not null), false) as late,
               (select g.grade from public.classroom_grades g where g.assignment_id = a.id and g.user_id = m.user_id) as grade
          from public.class_members m
          join public.assignments a on a.class_id = m.class_id and a.status <> 'draft'
         where m.class_id = p_class
      ) x
      where x.attempts > 0 or x.done or x.grade is not null
         or exists (select 1 from public.classroom_progress p where p.assignment_id = x.assignment_id and p.user_id = x.user_id)), '[]'::jsonb)
  );
end;
$$;

create or replace function public.teacher_assignment_report(p_assignment uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_a public.assignments;
begin
  perform public.classroom_require_uid();
  select * into v_a from public.assignments where id = p_assignment;
  if not found or not public.is_class_teacher(v_a.class_id) then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  return (
    with best as (  -- pengerjaan terbaik tiap siswa (seri: yang terbaru)
      select distinct on (s.user_id) s.*
        from public.submissions s
       where s.assignment_id = p_assignment and s.submitted_at is not null
       order by s.user_id, s.score desc, s.submitted_at desc
    ),
    res as (
      select (r->>'position')::int as pos, r
        from best b, jsonb_array_elements(coalesce(b.item_results, '[]'::jsonb)) r
    )
    select jsonb_build_object(
      'assignment', jsonb_build_object('id', v_a.id, 'title', v_a.title, 'kind', v_a.kind, 'settings', v_a.settings,
                                       'due_at', v_a.due_at, 'status', v_a.status, 'max_attempts', v_a.max_attempts),
      'steps', case when v_a.kind = 'custom' then coalesce((
          select jsonb_agg(jsonb_build_object(
            'index', st.ord - 1, 'type', st.value->>'type', 'config', st.value,
            'average', (select round(avg(case
                          when res.r ? 'correct' then case when (res.r->>'correct')::boolean then 1 else 0 end
                          else (res.r->>'score')::numeric end) * 100, 1)
                        from res where (res.r->>'step')::int = st.ord - 1))
            order by st.ord)
          from jsonb_array_elements(v_a.settings->'steps') with ordinality st(value, ord)), '[]'::jsonb)
        else '[]'::jsonb end,
      'students', coalesce((select jsonb_agg(jsonb_build_object(
          'user_id', m.user_id, 'display_name', m.display_name, 'student_no', m.student_no,
          'attempts', (select count(*) from public.submissions s where s.assignment_id = p_assignment and s.user_id = m.user_id),
          'best_score', b.score, 'submitted_at', b.submitted_at, 'late', b.late,
          'total_ms', b.total_ms, 'focus_lost', b.focus_lost,
          'done', public.classroom_student_done(p_assignment, m.user_id),
          'progress', coalesce((select jsonb_agg(jsonb_build_object('activity', p.activity, 'count', p.count,
                                                                    'best_score', p.best_score, 'updated_at', p.updated_at)
                                                 order by p.activity)
                                  from public.classroom_progress p where p.assignment_id = p_assignment and p.user_id = m.user_id), '[]'::jsonb),
          'grade', (select g.grade from public.classroom_grades g where g.assignment_id = p_assignment and g.user_id = m.user_id),
          'grade_comment', (select g.comment from public.classroom_grades g where g.assignment_id = p_assignment and g.user_id = m.user_id))
          order by m.student_no nulls last, m.display_name)
        from public.class_members m left join best b on b.user_id = m.user_id
       where m.class_id = v_a.class_id), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'position', i.position, 'ref_id', i.ref_id, 'payload', i.payload,
          'answered', (select count(*) from res where res.pos = i.position),
          'correct_rate', (select round(avg(case
                              when res.r ? 'correct' then case when (res.r->>'correct')::boolean then 1 else 0 end
                              else (res.r->>'score')::numeric end), 3)
                             from res where res.pos = i.position),
          'top_wrong', (select coalesce(jsonb_agg(jsonb_build_object('answer', w.answer, 'count', w.n) order by w.n desc), '[]'::jsonb)
                          from (select res.r->>'answer' as answer, count(*) as n from res
                                 where res.pos = i.position and res.r ? 'correct'
                                   and not coalesce((res.r->>'correct')::boolean, false)
                                   and coalesce(res.r->>'answer', '') <> ''
                                 group by 1 order by 2 desc limit 3) w))
          order by i.position)
        from public.assignment_items i where i.assignment_id = p_assignment), '[]'::jsonb)
    )
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.save_assignment(uuid, uuid, text, text, text, jsonb, jsonb, timestamptz, timestamptz, int)',
    'public.delete_assignment(uuid)',
    'public.start_attempt(uuid)',
    'public.submit_attempt(uuid, jsonb, int)',
    'public.list_class_assignments(uuid)',
    'public.list_my_classes()',
    'public.teacher_class_overview(uuid)',
    'public.teacher_assignment_report(uuid)',
    'public.report_activity(uuid, int, numeric)',
    'public.set_student_grade(uuid, uuid, numeric, text)',
    'public.student_assignment_items(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.classroom_normalize_settings(text, jsonb) from public, anon, authenticated;
