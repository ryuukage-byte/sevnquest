-- ============================================================================
-- classroom_custom: tugas kustom. Guru memilih item (kosakata ATAU kanji/kana) lalu menyusun langkah:
--   study (hafalan, tidak dinilai) | write (tulis tiap item N kali) | quiz (arah soal sendiri).
-- Nilai akhir = rata-rata nilai langkah yang dinilai. Jenis lama (kotoba_quiz, kanji_quiz, kanji_write)
-- tetap didukung apa adanya.
--
-- settings (kind = 'custom'):
--   { kind:'custom', content:'kotoba'|'kanji', showResultToStudent,
--     steps:[ {type:'study'} | {type:'write', repetitions 1..10} |
--             {type:'quiz', directions[], answerMode, secondsPerQuestion} ] }      (1..6 langkah, min 1 dinilai)
-- Item kosakata dengan langkah menulis membawa payload.writeStrokes (jumlah goresan seluruh kata).
-- Jawaban: [{step, position, ...field jawaban kuis/menulis}].
--
-- Rancangan: docs/architecture/KELAS_GURU_MVP.md bagian 18. Idempoten.
--
-- STATUS: DITERAPKAN 2026-12-02 ke proyek iokhdhqnpslpwsxspvaj atas persetujuan pemilik, tercatat sebagai
-- 20261202071509_classroom_custom, dalam satu transaksi bersama supabase/tests/classroom_custom_live_smoke.sql
-- (uji asap lulus, data uji dibersihkan).
-- ============================================================================

alter table public.assignments drop constraint if exists assignments_kind_check;
alter table public.assignments add constraint assignments_kind_check
  check (kind in ('kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom'));

-- Validasi + normalisasi pengaturan tugas kustom.
create or replace function public.classroom_normalize_custom(p_settings jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_s       jsonb := coalesce(p_settings, '{}'::jsonb);
  v_show    text := case when v_s->>'showResultToStudent' = 'score' then 'score' else 'score_and_answers' end;
  v_content text := case when v_s->>'content' = 'kanji' then 'kanji' else 'kotoba' end;
  v_steps   jsonb := '[]'::jsonb;
  v_step    jsonb;
  v_type    text;
  v_dirs    text[];
  v_graded  int := 0;
begin
  if jsonb_typeof(v_s->'steps') is distinct from 'array' or jsonb_array_length(v_s->'steps') not between 1 and 6 then
    raise exception 'Tugas harus punya 1 sampai 6 langkah.' using errcode = 'P0001';
  end if;
  for v_step in select value from jsonb_array_elements(v_s->'steps') loop
    v_type := v_step->>'type';
    if v_type = 'study' then
      v_steps := v_steps || jsonb_build_array(jsonb_build_object('type', 'study'));
    elsif v_type = 'write' then
      v_graded := v_graded + 1;
      v_steps := v_steps || jsonb_build_array(jsonb_build_object('type', 'write',
        'repetitions', least(greatest(coalesce((v_step->>'repetitions')::int, 1), 1), 10)));
    elsif v_type = 'quiz' then
      v_graded := v_graded + 1;
      select coalesce(array_agg(distinct d), '{}') into v_dirs
        from unnest(public.classroom_jsonb_text_array(v_step->'directions')) d
       where d in ('jp_id', 'id_jp', 'kanji_reading');
      if cardinality(v_dirs) = 0 then v_dirs := array['jp_id']; end if;
      v_steps := v_steps || jsonb_build_array(jsonb_build_object('type', 'quiz',
        'directions', to_jsonb(v_dirs),
        'answerMode', case when v_step->>'answerMode' = 'typed' then 'typed' else 'choice' end,
        'secondsPerQuestion', least(greatest(coalesce((v_step->>'secondsPerQuestion')::int, 20), 0), 120)));
    else
      raise exception 'Jenis langkah tidak dikenal.' using errcode = '22023';
    end if;
  end loop;
  if v_graded = 0 then
    raise exception 'Tambahkan minimal satu langkah menulis atau kuis.' using errcode = 'P0001';
  end if;
  return jsonb_build_object('kind', 'custom', 'content', v_content, 'steps', v_steps, 'showResultToStudent', v_show);
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'Pengaturan tugas tidak valid.' using errcode = '22023';
end;
$$;

-- Nilai tugas kustom (murni, dicerminkan di src/lib/classroomCore.ts gradeCustomSubmission).
-- p_items: [{position, payload}], p_answers: [{step, position, ...}]
-- Hasil: {score 0..100, item_results [{step, position, ...}], total_ms}
create or replace function public.classroom_grade_custom(p_settings jsonb, p_items jsonb, p_answers jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_steps    jsonb := coalesce(p_settings->'steps', '[]'::jsonb);
  v_kind     text := case when p_settings->>'content' = 'kanji' then 'kanji_quiz' else 'kotoba_quiz' end;
  v_n        int := jsonb_array_length(v_steps);
  v_i        int;
  v_step     jsonb;
  v_item     jsonb;
  v_ans      jsonb;
  v_pts      numeric;
  v_sum      numeric;
  v_cnt      int;
  v_total    numeric := 0;
  v_graded   int := 0;
  v_ms       bigint := 0;
  v_results  jsonb := '[]'::jsonb;
  v_correct  boolean;
  v_answer   text;
  v_strokes  int;
  v_reps     int;
  v_mistakes int;
  v_done     boolean;
begin
  for v_i in 0 .. v_n - 1 loop
    v_step := v_steps->v_i;
    continue when v_step->>'type' not in ('write', 'quiz');
    v_sum := 0; v_cnt := 0;
    for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      select a.value into v_ans
        from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) with ordinality a(value, ord)
       where jsonb_typeof(a.value->'step') = 'number' and jsonb_typeof(a.value->'position') = 'number'
         and (a.value->>'step')::int = v_i and (a.value->>'position')::int = (v_item->>'position')::int
       order by a.ord limit 1;
      v_ms := v_ms + least(greatest(coalesce((v_ans->>'ms')::numeric, 0), 0), 3600000)::bigint;
      if v_step->>'type' = 'write' then
        v_strokes := coalesce((v_item->'payload'->>'strokeCount')::numeric::int, (v_item->'payload'->>'writeStrokes')::numeric::int, 1);
        v_reps := coalesce((v_step->>'repetitions')::int, 1);
        v_mistakes := coalesce((v_ans->>'mistakes')::numeric::int, 0);
        v_done := coalesce((v_ans->>'completed')::boolean, false);
        v_pts := public.classroom_grade_write_item(v_strokes, v_reps, v_mistakes, v_done);
        v_results := v_results || jsonb_build_array(jsonb_build_object('step', v_i, 'position', (v_item->>'position')::int,
          'mistakes', least(greatest(v_mistakes, 0), 999), 'completed', v_done, 'score', round(v_pts, 3)));
      else
        v_answer := left(v_ans->>'answer', 200);
        v_correct := (v_ans->>'dir') in (select jsonb_array_elements_text(v_step->'directions'))
                     and public.classroom_grade_quiz_item(v_kind, v_item->'payload', v_ans->>'dir', v_answer);
        v_correct := coalesce(v_correct, false);
        v_pts := case when v_correct then 1 else 0 end;
        v_results := v_results || jsonb_build_array(jsonb_build_object('step', v_i, 'position', (v_item->>'position')::int,
          'dir', v_ans->>'dir', 'answer', v_answer, 'correct', v_correct));
      end if;
      v_sum := v_sum + v_pts; v_cnt := v_cnt + 1;
      v_ans := null;
    end loop;
    v_graded := v_graded + 1;
    v_total := v_total + case when v_cnt > 0 then v_sum / v_cnt else 0 end;
  end loop;
  return jsonb_build_object(
    'score', case when v_graded > 0 then round(v_total / v_graded * 100, 2) else 0 end,
    'item_results', v_results,
    'total_ms', least(v_ms, 2147483647));
end;
$$;

revoke all on function public.classroom_normalize_custom(jsonb)              from public, anon, authenticated;
revoke all on function public.classroom_grade_custom(jsonb, jsonb, jsonb)   from public, anon, authenticated;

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
    v_has_subs := exists (select 1 from public.submissions where assignment_id = p_id);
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

  if p_kind is null or p_kind not in ('kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom') then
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
    if (p_kind = 'kotoba_quiz' or (p_kind = 'custom' and v_settings->>'content' = 'kotoba')) and (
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
    if (p_kind in ('kanji_quiz', 'kanji_write') or (p_kind = 'custom' and v_settings->>'content' = 'kanji')) and (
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
            case when v_a.kind not in ('kanji_write', 'custom') and v_secs > 0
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

    if v_a.kind = 'custom' then
      v_custom := public.classroom_grade_custom(
        v_a.settings,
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
          'total_ms', b.total_ms, 'focus_lost', b.focus_lost)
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

-- Hak eksekusi RPC yang didefinisikan ulang (create or replace mempertahankan grant, ditegaskan lagi).
do $$
declare f text;
begin
  foreach f in array array[
    'public.save_assignment(uuid, uuid, text, text, text, jsonb, jsonb, timestamptz, timestamptz, int)',
    'public.start_attempt(uuid)',
    'public.submit_attempt(uuid, jsonb, int)',
    'public.teacher_assignment_report(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.classroom_normalize_settings(text, jsonb) from public, anon, authenticated;
