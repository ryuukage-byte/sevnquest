-- ============================================================================
-- classroom: Ruang Kelas (Mode Guru) MVP. Rancangan: docs/architecture/KELAS_GURU_MVP.md
--
-- Model:
--   classes            = kelas milik satu guru (teacher_id). Siswa bergabung dengan join_code.
--   class_members      = siswa di kelas (bukan guru). Persetujuan data dicatat di consented_at.
--   assignments        = tugas: kotoba_quiz | kanji_quiz | kanji_write.
--   assignment_items   = snapshot item + kunci jawaban (hanya terbaca guru lewat RLS).
--   submissions        = pengerjaan siswa. Nilai diisi server oleh submit_attempt.
--   class_join_failures= log kode salah, untuk membatasi tebak kode.
--
-- Keamanan:
-- - Tabel hanya bisa di-SELECT (RLS). Semua penulisan lewat RPC security definer.
-- - Guru = pemilik kelas; tidak ada peran terpisah. Tamu (anon) tidak punya akses sama sekali.
-- - Siswa tidak melihat daftar teman, pengerjaan orang lain, atau tabel assignment_items.
-- - Nilai dihitung server dari jawaban; klien tidak bisa mengirim nilai.
-- - Siswa keluar kelas / dikeluarkan guru => baris anggota DAN semua pengerjaannya di kelas itu dihapus.
--
-- Batas: 10 kelas aktif per guru, 60 siswa per kelas, 200 tugas per kelas, 1..50 item per tugas,
--        10 kode salah per jam per pengguna.
--
-- STATUS: DITERAPKAN 2026-12-02 ke proyek iokhdhqnpslpwsxspvaj atas persetujuan pemilik, tercatat di
-- supabase_migrations.schema_migrations sebagai 20261202054420_classroom, dalam satu transaksi bersama
-- supabase/tests/classroom_live_smoke.sql (uji asap lulus, data uji dibersihkan). Diuji lokal dengan
-- supabase/tests/classroom_test.sql (npm run test:db).
-- File ini idempoten; aman dijalankan ulang.
-- ============================================================================

-- --------------------------------------------------------------------------- Tabel

create table if not exists public.classes (
  id           uuid        primary key default gen_random_uuid(),
  teacher_id   uuid        not null references auth.users (id) on delete cascade,
  teacher_name text        check (teacher_name is null or char_length(teacher_name) <= 60),
  name         text        not null check (char_length(btrim(name)) between 1 and 60),
  level        text        check (level is null or char_length(level) <= 20),
  join_code    text        not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  join_open    boolean     not null default true,
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists classes_teacher_idx on public.classes (teacher_id);

create table if not exists public.class_members (
  class_id     uuid        not null references public.classes (id) on delete cascade,
  user_id      uuid        not null references auth.users (id) on delete cascade,
  display_name text        not null check (char_length(btrim(display_name)) between 1 and 60),
  student_no   text        check (student_no is null or char_length(student_no) <= 20),
  consented_at timestamptz not null default now(),
  joined_at    timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index if not exists class_members_user_idx on public.class_members (user_id);

create table if not exists public.assignments (
  id           uuid        primary key default gen_random_uuid(),
  class_id     uuid        not null references public.classes (id) on delete cascade,
  kind         text        not null check (kind in ('kotoba_quiz', 'kanji_quiz', 'kanji_write')),
  title        text        not null check (char_length(btrim(title)) between 1 and 80),
  instructions text        check (instructions is null or char_length(instructions) <= 500),
  settings     jsonb       not null default '{}'::jsonb,
  item_count   int         not null default 0,
  opens_at     timestamptz not null default now(),
  due_at       timestamptz,
  max_attempts int         not null default 1 check (max_attempts between 1 and 10),
  status       text        not null default 'draft' check (status in ('draft', 'published', 'closed')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists assignments_class_idx on public.assignments (class_id, created_at desc);

create table if not exists public.assignment_items (
  assignment_id uuid  not null references public.assignments (id) on delete cascade,
  position      int   not null check (position >= 0),
  ref_id        text  not null check (char_length(ref_id) between 1 and 80),
  payload       jsonb not null,
  primary key (assignment_id, position)
);

create table if not exists public.submissions (
  id            uuid         primary key default gen_random_uuid(),
  assignment_id uuid         not null references public.assignments (id) on delete cascade,
  user_id       uuid         not null references auth.users (id) on delete cascade,
  attempt_no    int          not null,
  seed          int          not null,
  started_at    timestamptz  not null default now(),
  expires_at    timestamptz  not null,
  submitted_at  timestamptz,
  score         numeric(5,2) check (score is null or score between 0 and 100),
  item_results  jsonb,
  total_ms      int,
  focus_lost    int          not null default 0 check (focus_lost >= 0),
  late          boolean      not null default false,
  unique (assignment_id, user_id, attempt_no)
);
create index if not exists submissions_user_idx on public.submissions (user_id, assignment_id);

create table if not exists public.class_join_failures (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists class_join_failures_idx on public.class_join_failures (user_id, created_at);

-- --------------------------------------------------------------------------- Helper (dipakai RLS)

create or replace function public.is_class_teacher(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c where c.id = p_class and c.teacher_id = auth.uid());
$$;

create or replace function public.is_class_member(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_members m
     join public.classes c on c.id = m.class_id
     where m.class_id = p_class and m.user_id = auth.uid() and c.archived_at is null
  );
$$;

create or replace function public.is_assignment_teacher(p_assignment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assignments a join public.classes c on c.id = a.class_id
     where a.id = p_assignment and c.teacher_id = auth.uid()
  );
$$;

revoke all on function public.is_class_teacher(uuid)      from public, anon;
revoke all on function public.is_class_member(uuid)       from public, anon;
revoke all on function public.is_assignment_teacher(uuid) from public, anon;
grant execute on function public.is_class_teacher(uuid)      to authenticated;
grant execute on function public.is_class_member(uuid)       to authenticated;
grant execute on function public.is_assignment_teacher(uuid) to authenticated;

-- --------------------------------------------------------------------------- RLS

alter table public.classes             enable row level security;
alter table public.class_members       enable row level security;
alter table public.assignments         enable row level security;
alter table public.assignment_items    enable row level security;
alter table public.submissions         enable row level security;
alter table public.class_join_failures enable row level security; -- tanpa policy: tidak terbaca klien

drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes for select to authenticated
  using (teacher_id = auth.uid() or public.is_class_member(id));

drop policy if exists class_members_select on public.class_members;
create policy class_members_select on public.class_members for select to authenticated
  using (user_id = auth.uid() or public.is_class_teacher(class_id));

drop policy if exists assignments_select on public.assignments;
create policy assignments_select on public.assignments for select to authenticated
  using (public.is_class_teacher(class_id) or (status <> 'draft' and public.is_class_member(class_id)));

drop policy if exists assignment_items_select on public.assignment_items;
create policy assignment_items_select on public.assignment_items for select to authenticated
  using (public.is_assignment_teacher(assignment_id));

drop policy if exists submissions_select on public.submissions;
create policy submissions_select on public.submissions for select to authenticated
  using (user_id = auth.uid() or public.is_assignment_teacher(assignment_id));

revoke all on public.classes, public.class_members, public.assignments, public.assignment_items,
              public.submissions, public.class_join_failures from anon, authenticated;
grant select on public.classes, public.class_members, public.assignments, public.assignment_items,
                public.submissions to authenticated;

-- --------------------------------------------------------------------------- Helper internal

-- Pengguna login wajib; mengembalikan auth.uid().
create or replace function public.classroom_require_uid()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Harus login untuk memakai fitur Kelas.' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- Kelas milik pemanggil (dikunci FOR UPDATE). Gagal bila bukan guru kelas itu.
create or replace function public.classroom_own_class(p_class uuid)
returns public.classes language plpgsql security definer set search_path = public as $$
declare v_row public.classes;
begin
  select * into v_row from public.classes where id = p_class and teacher_id = auth.uid() for update;
  if not found then
    raise exception 'Kelas tidak ditemukan atau kamu bukan gurunya.' using errcode = '42501';
  end if;
  return v_row;
end;
$$;

create or replace function public.classroom_new_join_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  i int;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alpha, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from public.classes where join_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Normalisasi jawaban kana/kanji: trim, tanpa spasi/titik/tanda hubung, katakana -> hiragana.
create or replace function public.classroom_norm_kana(p text)
returns text language sql immutable set search_path = public as $$
  select translate(
    regexp_replace(lower(btrim(coalesce(p, ''))), '[\s　.\-・]', '', 'g'),
    'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ',
    'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖ'
  );
$$;

-- Normalisasi makna Indonesia: huruf kecil, tanpa isi kurung, spasi dirapatkan.
create or replace function public.classroom_norm_meaning(p text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '\([^)]*\)', '', 'g'), '\s+', ' ', 'g'));
$$;

-- Apakah jawaban makna cocok dengan kunci? Cocok bila sama dengan seluruh kunci,
-- atau dengan salah satu bagian kunci yang dipisah , ; /
create or replace function public.classroom_meaning_matches(p_answer text, p_key text)
returns boolean language sql immutable set search_path = public as $$
  select public.classroom_norm_meaning(p_answer) <> '' and (
    public.classroom_norm_meaning(p_answer) = public.classroom_norm_meaning(p_key)
    or exists (
      select 1 from regexp_split_to_table(coalesce(p_key, ''), '[,;/]') part
       where public.classroom_norm_meaning(part) = public.classroom_norm_meaning(p_answer)
    )
  );
$$;

-- Apakah jawaban kana/kanji cocok dengan salah satu kunci? Untuk kunyomi "た.べる" juga menerima
-- "たべる" (titik dibuang oleh normalisasi) dan batang "た".
create or replace function public.classroom_kana_matches(p_answer text, p_keys text[])
returns boolean language sql immutable set search_path = public as $$
  select public.classroom_norm_kana(p_answer) <> '' and exists (
    select 1 from unnest(coalesce(p_keys, '{}'::text[])) k
     where public.classroom_norm_kana(k) = public.classroom_norm_kana(p_answer)
        or (position('.' in k) > 0
            and public.classroom_norm_kana(split_part(k, '.', 1)) = public.classroom_norm_kana(p_answer))
  );
$$;

create or replace function public.classroom_jsonb_text_array(p jsonb)
returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(x), '{}'::text[])
    from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x;
$$;

-- Nilai satu jawaban kuis. p_dir: jp_id | id_jp | kanji_reading.
create or replace function public.classroom_grade_quiz_item(p_kind text, p_payload jsonb, p_dir text, p_answer text)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  if p_answer is null then return false; end if;
  if p_kind = 'kotoba_quiz' then
    if p_dir = 'jp_id' then
      return public.classroom_meaning_matches(p_answer, p_payload->>'meaningId');
    elsif p_dir = 'id_jp' then
      return public.classroom_kana_matches(p_answer, array[p_payload->>'word', p_payload->>'reading']);
    elsif p_dir = 'kanji_reading' then
      return public.classroom_kana_matches(p_answer, array[p_payload->>'reading']);
    end if;
  elsif p_kind = 'kanji_quiz' then
    if p_dir = 'jp_id' then
      return public.classroom_meaning_matches(p_answer, p_payload->>'meaningId');
    elsif p_dir = 'id_jp' then
      return btrim(p_answer) = p_payload->>'character';
    elsif p_dir = 'kanji_reading' then
      return public.classroom_kana_matches(
        p_answer,
        public.classroom_jsonb_text_array(p_payload->'onyomi') || public.classroom_jsonb_text_array(p_payload->'kunyomi')
      );
    end if;
  end if;
  return false;
end;
$$;

-- Nilai satu karakter tugas menulis (0..1).
create or replace function public.classroom_grade_write_item(p_stroke_count int, p_reps int, p_mistakes int, p_completed boolean)
returns numeric language sql immutable set search_path = public as $$
  select case
    when not coalesce(p_completed, false) then 0::numeric
    else greatest(0::numeric,
      1 - least(greatest(coalesce(p_mistakes, 0), 0), greatest(p_stroke_count, 1) * 5 * greatest(p_reps, 1))::numeric
          / (greatest(p_stroke_count, 1) * 2 * greatest(p_reps, 1)))
  end;
$$;

-- Validasi + normalisasi pengaturan tugas.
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
  if p_kind in ('kotoba_quiz', 'kanji_quiz') then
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

revoke all on function public.classroom_require_uid()                           from public, anon, authenticated;
revoke all on function public.classroom_own_class(uuid)                        from public, anon, authenticated;
revoke all on function public.classroom_new_join_code()                        from public, anon, authenticated;
revoke all on function public.classroom_norm_kana(text)                        from public, anon, authenticated;
revoke all on function public.classroom_norm_meaning(text)                     from public, anon, authenticated;
revoke all on function public.classroom_meaning_matches(text, text)            from public, anon, authenticated;
revoke all on function public.classroom_kana_matches(text, text[])             from public, anon, authenticated;
revoke all on function public.classroom_jsonb_text_array(jsonb)                from public, anon, authenticated;
revoke all on function public.classroom_grade_quiz_item(text, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.classroom_grade_write_item(int, int, int, boolean) from public, anon, authenticated;
revoke all on function public.classroom_normalize_settings(text, jsonb)        from public, anon, authenticated;

-- --------------------------------------------------------------------------- RPC: kelas

create or replace function public.create_class(p_name text, p_level text default null, p_teacher_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := public.classroom_require_uid();
  v_id   uuid;
  v_code text;
begin
  perform pg_advisory_xact_lock(hashtext('classroom_create:' || v_uid::text));
  if (select count(*) from public.classes where teacher_id = v_uid and archived_at is null) >= 10 then
    raise exception 'Maksimal 10 kelas aktif. Arsipkan kelas lama dulu.' using errcode = 'P0001';
  end if;
  v_code := public.classroom_new_join_code();
  insert into public.classes (teacher_id, teacher_name, name, level, join_code)
  values (v_uid, nullif(left(btrim(coalesce(p_teacher_name, '')), 60), ''), btrim(coalesce(p_name, '')),
          nullif(left(btrim(coalesce(p_level, '')), 20), ''), v_code)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'join_code', v_code);
end;
$$;

create or replace function public.update_class(p_class uuid, p_name text, p_level text, p_teacher_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.classroom_require_uid();
  perform public.classroom_own_class(p_class);
  update public.classes
     set name = btrim(coalesce(p_name, '')),
         level = nullif(left(btrim(coalesce(p_level, '')), 20), ''),
         teacher_name = nullif(left(btrim(coalesce(p_teacher_name, '')), 60), '')
   where id = p_class;
end;
$$;

create or replace function public.regenerate_join_code(p_class uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  perform public.classroom_require_uid();
  perform public.classroom_own_class(p_class);
  v_code := public.classroom_new_join_code();
  update public.classes set join_code = v_code where id = p_class;
  return v_code;
end;
$$;

create or replace function public.set_join_open(p_class uuid, p_open boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.classroom_require_uid();
  perform public.classroom_own_class(p_class);
  update public.classes set join_open = coalesce(p_open, false) where id = p_class;
end;
$$;

create or replace function public.archive_class(p_class uuid, p_archived boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.classroom_require_uid();
begin
  perform public.classroom_own_class(p_class);
  if not coalesce(p_archived, true)
     and (select count(*) from public.classes where teacher_id = v_uid and archived_at is null) >= 10 then
    raise exception 'Maksimal 10 kelas aktif.' using errcode = 'P0001';
  end if;
  update public.classes
     set archived_at = case when coalesce(p_archived, true) then coalesce(archived_at, now()) else null end
   where id = p_class;
end;
$$;

-- Siswa bergabung. Kode salah TIDAK melempar exception (agar log percobaan tersimpan);
-- hasil: {ok:true, class_id, name} atau {ok:false, error:'invalid_code'|'too_many_attempts'}.
create or replace function public.join_class(p_code text, p_display_name text, p_student_no text default null, p_consent boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := public.classroom_require_uid();
  v_code  text := upper(regexp_replace(coalesce(p_code, ''), '[\s\-]', '', 'g'));
  v_class public.classes;
  v_name  text := btrim(coalesce(p_display_name, ''));
begin
  if not coalesce(p_consent, false) then
    raise exception 'Persetujuan data diperlukan untuk bergabung ke kelas.' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'Nama tampilan wajib diisi (maks 60 karakter).' using errcode = 'P0001';
  end if;
  if (select count(*) from public.class_join_failures
       where user_id = v_uid and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  end if;

  select * into v_class from public.classes where join_code = v_code for update;
  if not found or v_class.archived_at is not null or not v_class.join_open then
    insert into public.class_join_failures (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;
  if v_class.teacher_id = v_uid then
    raise exception 'Kamu adalah guru kelas ini.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.class_members where class_id = v_class.id and user_id = v_uid) then
    update public.class_members
       set display_name = v_name, student_no = nullif(left(btrim(coalesce(p_student_no, '')), 20), '')
     where class_id = v_class.id and user_id = v_uid;
  else
    if (select count(*) from public.class_members where class_id = v_class.id) >= 60 then
      raise exception 'Kelas sudah penuh (maks 60 siswa).' using errcode = 'P0001';
    end if;
    insert into public.class_members (class_id, user_id, display_name, student_no)
    values (v_class.id, v_uid, v_name, nullif(left(btrim(coalesce(p_student_no, '')), 20), ''));
  end if;
  return jsonb_build_object('ok', true, 'class_id', v_class.id, 'name', v_class.name);
end;
$$;

-- Hapus keanggotaan + semua pengerjaan siswa di kelas itu.
create or replace function public.classroom_purge_member(p_class uuid, p_user uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.submissions s using public.assignments a
   where s.assignment_id = a.id and a.class_id = p_class and s.user_id = p_user;
  delete from public.class_members where class_id = p_class and user_id = p_user;
$$;
revoke all on function public.classroom_purge_member(uuid, uuid) from public, anon, authenticated;

create or replace function public.leave_class(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.classroom_require_uid();
begin
  perform public.classroom_purge_member(p_class, v_uid);
end;
$$;

create or replace function public.remove_member(p_class uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.classroom_require_uid();
  perform public.classroom_own_class(p_class);
  perform public.classroom_purge_member(p_class, p_user);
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
             and not exists (select 1 from public.submissions s
                              where s.assignment_id = a.id and s.user_id = v_uid and s.submitted_at is not null))
      ) order by m.joined_at desc)
      from public.class_members m join public.classes c on c.id = m.class_id
     where m.user_id = v_uid and c.archived_at is null), '[]'::jsonb)
  );
end;
$$;

-- --------------------------------------------------------------------------- RPC: tugas

-- Buat (p_id null) atau ubah tugas. Bila sudah ada pengerjaan, jenis/pengaturan/item tidak diubah;
-- hanya judul, instruksi, waktu buka, tenggat, dan max_attempts (tidak boleh turun).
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

  if p_kind is null or p_kind not in ('kotoba_quiz', 'kanji_quiz', 'kanji_write') then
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
    if p_kind = 'kotoba_quiz' and (
         coalesce(v_item->'payload'->>'word', '') = '' or coalesce(v_item->'payload'->>'reading', '') = ''
         or coalesce(v_item->'payload'->>'meaningId', '') = '') then
      raise exception 'Item kosakata ke-% harus punya word, reading, meaningId.', v_pos + 1 using errcode = '22023';
    end if;
    if p_kind in ('kanji_quiz', 'kanji_write') and (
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

-- draft -> published -> closed (dan closed -> published untuk membuka lagi).
create or replace function public.set_assignment_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare v_class uuid;
begin
  perform public.classroom_require_uid();
  select class_id into v_class from public.assignments where id = p_id;
  if v_class is null then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  perform public.classroom_own_class(v_class);
  if p_status not in ('published', 'closed') then
    raise exception 'Status tidak valid.' using errcode = '22023';
  end if;
  update public.assignments set status = p_status, updated_at = now() where id = p_id;
end;
$$;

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
  if exists (select 1 from public.submissions where assignment_id = p_id) then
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
        'submitted_count', (select count(distinct s.user_id) from public.submissions s
                             where s.assignment_id = a.id and s.submitted_at is not null)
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
        'submitted', exists (select 1 from public.submissions s
                              where s.assignment_id = a.id and s.user_id = v_uid and s.submitted_at is not null),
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

-- --------------------------------------------------------------------------- RPC: pengerjaan

-- Mulai (atau lanjutkan) pengerjaan. Mengembalikan seed, item, pengaturan, dan batas waktu.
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
            case when v_a.kind <> 'kanji_write' and v_secs > 0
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

-- Kumpulkan dan nilai. p_answers:
--   kuis   : [{position, dir, answer|null, ms}]
--   menulis: [{position, mistakes, completed, ms}]
-- Idempoten: bila sudah dikumpulkan, mengembalikan hasil yang tersimpan.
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

-- --------------------------------------------------------------------------- RPC: laporan guru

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
        'best_score', x.best_score, 'submitted', x.best_score is not null, 'late', x.late))
      from (
        select s.user_id, s.assignment_id, count(*) as attempts,
               max(s.score) filter (where s.submitted_at is not null) as best_score,
               bool_and(s.late) filter (where s.submitted_at is not null) as late
          from public.submissions s join public.assignments a on a.id = s.assignment_id
         where a.class_id = p_class
         group by s.user_id, s.assignment_id
      ) x), '[]'::jsonb)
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
                              when v_a.kind = 'kanji_write' then (res.r->>'score')::numeric
                              when (res.r->>'correct')::boolean then 1 else 0 end), 3)
                             from res where res.pos = i.position),
          'top_wrong', (select coalesce(jsonb_agg(jsonb_build_object('answer', w.answer, 'count', w.n) order by w.n desc), '[]'::jsonb)
                          from (select res.r->>'answer' as answer, count(*) as n from res
                                 where res.pos = i.position and v_a.kind <> 'kanji_write'
                                   and not coalesce((res.r->>'correct')::boolean, false)
                                   and coalesce(res.r->>'answer', '') <> ''
                                 group by 1 order by 2 desc limit 3) w))
          order by i.position)
        from public.assignment_items i where i.assignment_id = p_assignment), '[]'::jsonb)
    )
  );
end;
$$;

-- --------------------------------------------------------------------------- Hak eksekusi RPC

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_class(text, text, text)',
    'public.update_class(uuid, text, text, text)',
    'public.regenerate_join_code(uuid)',
    'public.set_join_open(uuid, boolean)',
    'public.archive_class(uuid, boolean)',
    'public.join_class(text, text, text, boolean)',
    'public.leave_class(uuid)',
    'public.remove_member(uuid, uuid)',
    'public.list_my_classes()',
    'public.save_assignment(uuid, uuid, text, text, text, jsonb, jsonb, timestamptz, timestamptz, int)',
    'public.set_assignment_status(uuid, text)',
    'public.delete_assignment(uuid)',
    'public.list_class_assignments(uuid)',
    'public.start_attempt(uuid)',
    'public.submit_attempt(uuid, jsonb, int)',
    'public.teacher_class_overview(uuid)',
    'public.teacher_assignment_report(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
