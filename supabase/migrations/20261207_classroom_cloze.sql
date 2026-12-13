-- ============================================================================
-- classroom_cloze: tugas "Isi Rumpang Dokkai" (jenis 'cloze').
-- Guru memilih kalimat / bacaan dokkai; app membuat rumpangnya (kalimat: 4 kata berurutan di tengah;
-- bacaan: 4-8 kata isi + pengecoh) dan menyimpannya sebagai snapshot di assignment_items.payload:
--   { kind:'sentence'|'dokkai', level, title, parts:[t0..tn], answers:[a1..an], decoys:[..] }
--   teks utuh = t0 a1 t1 a2 ... an tn  (parts selalu satu lebih banyak dari answers)
-- Siswa menyeret kata ke rumpang; klien mengirim jawaban per item:
--   [{ position, words:[kata|null, ...], ms }]  (words sejajar dengan answers)
-- Server menilai: tiap rumpang benar bila kata sama persis dengan answers[i]; nilai = 100 x rumpang benar / total rumpang.
-- item_results per item: { position, hits, total, score(0..1), words[], blanks[bool] } (tanpa kunci 'correct':
-- laporan guru memakai 'score' untuk item yang bukan benar/salah tunggal).
-- settings: { kind:'cloze', showResultToStudent }.
-- start_attempt tidak diubah (tanpa secondsPerQuestion -> batas 3 jam). Idempoten.
-- ============================================================================

alter table public.assignments drop constraint if exists assignments_kind_check;
alter table public.assignments add constraint assignments_kind_check
  check (kind in ('kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom', 'checklist', 'cloze'));

-- Snapshot rumpang valid? (cermin validateClozePayload di src/lib/classroomCloze.ts)
create or replace function public.classroom_valid_cloze_payload(p jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare
  v_n int;
  v_len int := 0;
  v_e jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object'
     or coalesce(p->>'kind', '') not in ('sentence', 'dokkai')
     or jsonb_typeof(p->'parts') is distinct from 'array'
     or jsonb_typeof(p->'answers') is distinct from 'array' then
    return false;
  end if;
  v_n := jsonb_array_length(p->'answers');
  if v_n not between 1 and 8 or jsonb_array_length(p->'parts') <> v_n + 1 then
    return false;
  end if;
  for v_e in select value from jsonb_array_elements(p->'parts') loop
    if jsonb_typeof(v_e) <> 'string' or char_length(v_e #>> '{}') > 700 then return false; end if;
    v_len := v_len + char_length(v_e #>> '{}');
  end loop;
  for v_e in select value from jsonb_array_elements(p->'answers') loop
    if jsonb_typeof(v_e) <> 'string' or char_length(v_e #>> '{}') not between 1 and 30 then return false; end if;
    v_len := v_len + char_length(v_e #>> '{}');
  end loop;
  if v_len > 800 then return false; end if;
  if p ? 'decoys' then
    if jsonb_typeof(p->'decoys') <> 'array' or jsonb_array_length(p->'decoys') > 4 then return false; end if;
    for v_e in select value from jsonb_array_elements(p->'decoys') loop
      if jsonb_typeof(v_e) <> 'string' or char_length(v_e #>> '{}') not between 1 and 30 then return false; end if;
    end loop;
  end if;
  return true;
end;
$$;

-- Penilaian rumpang. p_items: [{position,payload}]; p_answers: [{position,words[],ms}] (jawaban pertama per posisi dipakai).
create or replace function public.classroom_grade_cloze(p_items jsonb, p_answers jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_item    jsonb;
  v_ans     jsonb;
  v_n       int;
  v_i       int;
  v_word    text;
  v_hit     boolean;
  v_hits    int;
  v_words   jsonb;
  v_blanks  jsonb;
  v_sum_h   int := 0;
  v_sum_n   int := 0;
  v_ms      bigint := 0;
  v_results jsonb := '[]'::jsonb;
begin
  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_ans := null;
    select a.value into v_ans
      from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) with ordinality a(value, ord)
     where jsonb_typeof(a.value->'position') = 'number'
       and (a.value->>'position')::numeric = (v_item->>'position')::numeric
     order by a.ord limit 1;
    v_n := jsonb_array_length(v_item->'payload'->'answers');
    v_hits := 0; v_words := '[]'::jsonb; v_blanks := '[]'::jsonb;
    for v_i in 0 .. v_n - 1 loop
      v_word := null;
      if jsonb_typeof(v_ans->'words') = 'array' and jsonb_typeof(v_ans->'words'->v_i) = 'string' then
        v_word := left(v_ans->'words'->>v_i, 60);
      end if;
      v_hit := v_word is not null and v_word = (v_item->'payload'->'answers'->>v_i);
      if v_hit then v_hits := v_hits + 1; end if;
      v_words := v_words || jsonb_build_array(to_jsonb(v_word));
      v_blanks := v_blanks || jsonb_build_array(v_hit);
    end loop;
    v_ms := v_ms + least(greatest(coalesce((v_ans->>'ms')::numeric, 0), 0), 3600000)::bigint;
    v_sum_h := v_sum_h + v_hits;
    v_sum_n := v_sum_n + v_n;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'position', (v_item->>'position')::int, 'hits', v_hits, 'total', v_n,
      'score', round(case when v_n > 0 then v_hits::numeric / v_n else 0 end, 3),
      'words', v_words, 'blanks', v_blanks));
  end loop;
  return jsonb_build_object(
    'score', case when v_sum_n > 0 then round(v_sum_h::numeric / v_sum_n * 100, 2) else 0 end,
    'item_results', v_results,
    'total_ms', least(v_ms, 2147483647));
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
  elsif p_kind = 'cloze' then
    return jsonb_build_object('kind', 'cloze', 'showResultToStudent', v_show);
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
  v_max_bytes int := case when p_kind = 'cloze' then 4096 else 2048 end;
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

  if p_kind is null or p_kind not in ('kotoba_quiz', 'kanji_quiz', 'kanji_write', 'custom', 'checklist', 'cloze') then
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
       or octet_length((v_item->'payload')::text) > v_max_bytes then
      raise exception 'Item ke-% tidak valid.', v_pos + 1 using errcode = '22023';
    end if;
    if p_kind = 'cloze' and not public.classroom_valid_cloze_payload(v_item->'payload') then
      raise exception 'Item rumpang ke-% tidak valid.', v_pos + 1 using errcode = '22023';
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

    if v_a.kind = 'cloze' then
      v_custom := public.classroom_grade_cloze(
        coalesce((select jsonb_agg(jsonb_build_object('position', i.position, 'payload', i.payload) order by i.position)
                    from public.assignment_items i where i.assignment_id = v_a.id), '[]'::jsonb),
        coalesce(p_answers, '[]'::jsonb));
      v_results := v_custom->'item_results';
      v_score := (v_custom->>'score')::numeric / 100;
      v_ms := (v_custom->>'total_ms')::int;
    elsif v_a.kind in ('custom', 'checklist') then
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


-- Statistik per rumpang (untuk laporan guru): tingkat benar + jawaban salah terbanyak, dari pengerjaan terbaik tiap siswa.
create or replace function public.teacher_cloze_blank_stats(p_assignment uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_a public.assignments;
begin
  perform public.classroom_require_uid();
  select * into v_a from public.assignments where id = p_assignment;
  if not found or not public.is_class_teacher(v_a.class_id) or v_a.kind <> 'cloze' then
    raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002';
  end if;
  return coalesce((
    with best as (
      select distinct on (s.user_id) s.*
        from public.submissions s
       where s.assignment_id = p_assignment and s.submitted_at is not null
       order by s.user_id, s.score desc, s.submitted_at desc
    ),
    cells as (
      select (r->>'position')::int as pos, (b.ord - 1)::int as idx,
             (b.value)::boolean as hit,
             r->'words'->>((b.ord - 1)::int) as word
        from best s,
             jsonb_array_elements(coalesce(s.item_results, '[]'::jsonb)) r,
             jsonb_array_elements(coalesce(r->'blanks', '[]'::jsonb)) with ordinality b(value, ord)
    )
    select jsonb_agg(jsonb_build_object(
        'position', i.position,
        'blanks', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'index', g.idx,
              'answer', i.payload->'answers'->>g.idx,
              'answered', g.n,
              'rate', round(g.hits::numeric / nullif(g.n, 0), 3),
              'top_wrong', (select coalesce(jsonb_agg(jsonb_build_object('answer', w.word, 'count', w.c) order by w.c desc), '[]'::jsonb)
                              from (select c2.word, count(*) as c from cells c2
                                     where c2.pos = i.position and c2.idx = g.idx and not c2.hit and c2.word is not null
                                     group by 1 order by 2 desc limit 3) w))
              order by g.idx), '[]'::jsonb)
            from (select c.idx, count(*) as n, count(*) filter (where c.hit) as hits
                    from cells c where c.pos = i.position group by c.idx) g))
      order by i.position)
      from public.assignment_items i where i.assignment_id = p_assignment), '[]'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.save_assignment(uuid, uuid, text, text, text, jsonb, jsonb, timestamptz, timestamptz, int)',
    'public.submit_attempt(uuid, jsonb, int)',
    'public.teacher_cloze_blank_stats(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.classroom_normalize_settings(text, jsonb) from public, anon, authenticated;
revoke all on function public.classroom_valid_cloze_payload(jsonb)      from public, anon, authenticated;
revoke all on function public.classroom_grade_cloze(jsonb, jsonb)       from public, anon, authenticated;
