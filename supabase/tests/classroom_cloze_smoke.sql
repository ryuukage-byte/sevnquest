-- Uji asap tugas Isi Rumpang (20261207_classroom_cloze.sql): validasi snapshot, penilaian server, statistik rumpang.
-- Dijalankan dalam transaksi yang sama dengan migrasinya (gagal = batal). Data uji dibersihkan di akhir.
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c7a1', 'authenticated', 'authenticated', 'kelas-smoke7-guru@invalid.local'),
  ('00000000-0000-4000-8000-00000000c7b1', 'authenticated', 'authenticated', 'kelas-smoke7-s1@invalid.local'),
  ('00000000-0000-4000-8000-00000000c7b2', 'authenticated', 'authenticated', 'kelas-smoke7-s2@invalid.local'),
  ('00000000-0000-4000-8000-00000000c7c1', 'authenticated', 'authenticated', 'kelas-smoke7-luar@invalid.local');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c7a1', true);
set local role authenticated;
do $$ declare r jsonb; a uuid; begin
  r := public.create_class('Smoke rumpang', 'N3', 'Guru');
  perform set_config('kelas.class_id', r->>'id', true);
  perform set_config('kelas.code', r->>'join_code', true);
  -- snapshot rusak ditolak: parts harus satu lebih banyak dari answers
  begin
    perform public.save_assignment((r->>'id')::uuid, null, 'cloze', 'X', null, '{}',
      '[{"ref_id":"sentence:a#0","payload":{"kind":"sentence","parts":["a","b"],"answers":["x","y"],"decoys":[]}}]');
    raise exception 'GAGAL: parts salah diterima';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  -- jenis tidak dikenal / tanpa jawaban / kata terlalu panjang
  begin
    perform public.save_assignment((r->>'id')::uuid, null, 'cloze', 'X', null, '{}',
      '[{"ref_id":"x","payload":{"kind":"lain","parts":["a"],"answers":[]}}]');
    raise exception 'GAGAL: jenis tak dikenal diterima';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  begin
    perform public.save_assignment((r->>'id')::uuid, null, 'cloze', 'X', null, '{}',
      jsonb_build_array(jsonb_build_object('ref_id', 'x', 'payload',
        jsonb_build_object('kind', 'sentence', 'parts', jsonb_build_array('a', 'b'), 'answers', jsonb_build_array(repeat('あ', 31))))));
    raise exception 'GAGAL: jawaban 31 huruf diterima';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
  -- 2 item: kalimat (4 rumpang) + bacaan (2 rumpang)
  a := public.save_assignment((r->>'id')::uuid, null, 'cloze', 'Smoke rumpang', null, '{"showResultToStudent":"score_and_answers"}',
    '[{"ref_id":"sentence:d1#0","payload":{"kind":"sentence","level":"N3","title":"k",
        "parts":["私は","","","","行きます。"],"answers":["毎朝","コーヒーを","飲んでから","学校へ"],"decoys":[]}},
      {"ref_id":"dokkai:d2","payload":{"kind":"dokkai","level":"N3","title":"b",
        "parts":["","の","です。"],"answers":["村","冬"],"decoys":["雪","火"]}}]');
  if (select settings->>'kind' from public.assignments where id = a) <> 'cloze' then raise exception 'GAGAL: settings'; end if;
  perform public.set_assignment_status(a, 'published');
  perform set_config('kelas.assignment_id', a::text, true);
end $$;
reset role;

-- siswa 1: 4/4 + 1/2 = 5 dari 6 rumpang benar -> 83.33
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c7b1', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; s jsonb; res jsonb; begin
  perform public.join_class(current_setting('kelas.code'), 'Siswa Satu', '01', true);
  s := public.start_attempt(a);
  if jsonb_array_length(s->'items') <> 2 then raise exception 'GAGAL: item start %', s; end if;
  if s->'assignment'->>'kind' <> 'cloze' then raise exception 'GAGAL: kind'; end if;
  res := public.submit_attempt((s->>'submission_id')::uuid,
    '[{"position":0,"words":["毎朝","コーヒーを","飲んでから","学校へ"],"ms":4000},
      {"position":0,"words":["salah","salah","salah","salah"]},
      {"position":1,"words":["村","雪"],"ms":3000}]', 0);
  if (res->>'score')::numeric <> 83.33 then raise exception 'GAGAL: nilai %', res; end if;
  if (res->'item_results'->0->>'hits')::int <> 4 or (res->'item_results'->1->>'hits')::int <> 1 then
    raise exception 'GAGAL: hits %', res->'item_results'; end if;
  if (res->'item_results'->1->'blanks') <> '[true,false]'::jsonb then raise exception 'GAGAL: blanks'; end if;
  if jsonb_array_length(res->'correct_answers') <> 2 then raise exception 'GAGAL: kunci tidak dikirim'; end if;
  -- kumpul ulang idempoten
  if (public.submit_attempt((s->>'submission_id')::uuid, '[]', 0)->>'score')::numeric <> 83.33 then raise exception 'GAGAL: idempoten'; end if;
end $$;
reset role;

-- siswa 2: tidak menjawab satu pun + kata null -> 0; jawaban kosong tidak crash
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c7b2', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; s jsonb; res jsonb; begin
  perform public.join_class(current_setting('kelas.code'), 'Siswa Dua', '02', true);
  s := public.start_attempt(a);
  res := public.submit_attempt((s->>'submission_id')::uuid, '[{"position":1,"words":[null,"冬"]}]', 0);
  if (res->>'score')::numeric <> 16.67 then raise exception 'GAGAL: nilai siswa2 %', res; end if;
end $$;
reset role;

-- orang luar kelas tidak bisa memulai
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c7c1', true);
set local role authenticated;
do $$ begin
  begin perform public.start_attempt(current_setting('kelas.assignment_id')::uuid); raise exception 'GAGAL: orang luar mulai';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
end $$;
reset role;

-- guru: laporan + statistik per rumpang; siswa tidak boleh membaca statistik
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c7a1', true);
set local role authenticated;
do $$ declare a uuid := current_setting('kelas.assignment_id')::uuid; rep jsonb; st jsonb; begin
  rep := public.teacher_assignment_report(a);
  if jsonb_array_length(rep->'students') <> 2 then raise exception 'GAGAL: siswa laporan %', rep->'students'; end if;
  if (rep->'items'->1->>'correct_rate')::numeric <> 0.5 then raise exception 'GAGAL: correct_rate item2 %', rep->'items'->1; end if;
  st := public.teacher_cloze_blank_stats(a);
  if jsonb_array_length(st) <> 2 then raise exception 'GAGAL: stats %', st; end if;
  -- item 2, rumpang 1 (冬): siswa1 salah ("雪"), siswa2 benar -> rate 0.5, jawaban salah terbanyak 雪
  if (st->1->'blanks'->1->>'rate')::numeric <> 0.5 or st->1->'blanks'->1->'top_wrong'->0->>'answer' <> '雪' then
    raise exception 'GAGAL: stat rumpang %', st->1; end if;
  -- item 1, rumpang 0 (毎朝): siswa1 benar, siswa2 tidak menjawab -> tidak dihitung oleh yang tak menjawab? (dihitung salah)
  if (st->0->'blanks'->0->>'answered')::int <> 2 then raise exception 'GAGAL: answered %', st->0; end if;
  -- tugas sudah dikerjakan: item terkunci tapi judul boleh diubah
  perform public.save_assignment(current_setting('kelas.class_id')::uuid, a, 'cloze', 'Judul baru', null, '{}', '[]');
  if (select title from public.assignments where id = a) <> 'Judul baru' then raise exception 'GAGAL: judul'; end if;
  if (select item_count from public.assignments where id = a) <> 2 then raise exception 'GAGAL: item terkunci'; end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c7b1', true);
set local role authenticated;
do $$ begin
  begin perform public.teacher_cloze_blank_stats(current_setting('kelas.assignment_id')::uuid); raise exception 'GAGAL: siswa baca statistik';
  exception when others then if sqlerrm like 'GAGAL%' then raise; end if; end;
end $$;
reset role;

delete from auth.users where id in ('00000000-0000-4000-8000-00000000c7a1', '00000000-0000-4000-8000-00000000c7b1',
  '00000000-0000-4000-8000-00000000c7b2', '00000000-0000-4000-8000-00000000c7c1');
do $$ begin
  if exists (select 1 from public.classes where name = 'Smoke rumpang') then raise exception 'GAGAL: data uji tersisa'; end if;
end $$;
select set_config('request.jwt.claim.sub', '', true);
