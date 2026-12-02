-- Uji akses (RLS/RPC) dan penilaian migrasi 20261201_classroom.sql.
-- Dijalankan oleh scripts/test_classroom_db.sh di PostgreSQL lokal dengan supabase_shim.sql.
\set ON_ERROR_STOP on

-- ----------------------------------------------------------------- Pembantu uji (superuser)
create schema if not exists t;
create or replace function t.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'GAGAL: %', p_msg; end if;
end $$;
create or replace function t.err(p_sql text, p_pattern text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_pattern then
      raise exception 'GAGAL: % (error tak terduga: %)', p_msg, sqlerrm;
    end if;
    return;
  end;
  raise exception 'GAGAL: % (seharusnya error)', p_msg;
end $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),  -- guru T
  ('00000000-0000-0000-0000-0000000000a2'),  -- guru T2
  ('00000000-0000-0000-0000-0000000000b1'),  -- siswa S1
  ('00000000-0000-0000-0000-0000000000b2'),  -- siswa S2
  ('00000000-0000-0000-0000-0000000000c1')   -- orang luar O
on conflict do nothing;

-- ----------------------------------------------------------------- 1. Tamu (anon)
set role anon;
select t.err('select public.create_class(''X'')', 'permission denied', 'anon tidak boleh create_class');
select t.err('select count(*) from public.classes', 'permission denied', 'anon tidak boleh membaca classes');
reset role;

-- ----------------------------------------------------------------- 2. Guru membuat kelas
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select (r->>'id') as class_id, (r->>'join_code') as code
  from (select public.create_class('Kelas 11 IPS 2', 'N5', 'Bu Sari') r) x \gset
select t.ok(:'code' ~ '^[A-HJ-NP-Z2-9]{6}$', 'format kode gabung');
select t.err('select public.join_class(''' || :'code' || ''', ''Guru'', null, true)', 'guru kelas ini', 'guru tidak bisa bergabung ke kelasnya sendiri');
select t.err('update public.classes set name = ''x''', 'permission denied', 'tidak ada UPDATE langsung');
reset role;

-- ----------------------------------------------------------------- 3. Siswa bergabung
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false) \g /dev/null
set role authenticated;
select t.ok((public.join_class('ZZZZZZ', 'Andi', null, true))->>'error' = 'invalid_code', 'kode salah -> invalid_code');
select t.err('select public.join_class(''' || :'code' || ''', ''Andi'', null, false)', 'Persetujuan', 'tanpa persetujuan ditolak');
select t.err('select public.join_class(''' || :'code' || ''', ''  '', null, true)', 'Nama tampilan', 'nama kosong ditolak');
select t.ok((public.join_class(lower(substr(:'code', 1, 3)) || ' ' || lower(substr(:'code', 4)), 'Andi', '01', true))->>'ok' = 'true',
            'kode huruf kecil + spasi tetap diterima');
select t.ok((select count(*) from public.classes) = 1, 'S1 melihat kelasnya');
select t.ok((select count(*) from public.class_members) = 1, 'S1 hanya melihat barisnya sendiri');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false) \g /dev/null
set role authenticated;
select t.ok((public.join_class(:'code', 'Budi', '02', true))->>'ok' = 'true', 'S2 bergabung');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false) \g /dev/null
set role authenticated;
select t.ok((select count(*) from public.classes) = 0, 'orang luar tidak melihat kelas');
select t.ok((select count(*) from public.class_members) = 0, 'orang luar tidak melihat anggota');
reset role;

-- ----------------------------------------------------------------- 4. Tugas kuis kosakata
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select t.ok((select count(*) from public.class_members) = 2, 'guru melihat 2 siswa');
select t.err($$select public.save_assignment('$$ || :'class_id' || $$', null, 'kotoba_quiz', 'Kosong', null, '{}', '[]')$$,
             '1 sampai 50', 'tugas tanpa item ditolak');
select t.err($$select public.save_assignment('$$ || :'class_id' || $$', null, 'kanji_write', 'X', null, '{}',
             '[{"ref_id":"k1","payload":{"character":"食","meaningId":"makan"}}]')$$,
             'strokeCount', 'kanji tanpa strokeCount ditolak');
select public.save_assignment(:'class_id', null, 'kotoba_quiz', 'Kosakata Bab 1', 'Kerjakan jujur ya',
  '{"directions":["jp_id","id_jp","ngawur"],"secondsPerQuestion":20}',
  '[{"ref_id":"w1","payload":{"word":"食べる","reading":"たべる","meaningId":"makan; santap"}},
    {"ref_id":"w2","payload":{"word":"食べ物","reading":"たべもの","meaningId":"makanan"}},
    {"ref_id":"w3","payload":{"word":"水","reading":"みず","meaningId":"air (minum)"}}]') as quiz_id \gset
select t.ok((select settings->'directions' from public.assignments where id = :'quiz_id') = '["id_jp","jp_id"]'::jsonb,
            'arah soal tak dikenal dibuang');
select t.ok((select count(*) from public.assignment_items where assignment_id = :'quiz_id') = 3, 'guru membaca item');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false) \g /dev/null
set role authenticated;
select t.ok((select count(*) from public.assignments) = 0, 'siswa tidak melihat draf');
select t.err($$select public.start_attempt('$$ || :'quiz_id' || $$')$$, 'tidak ditemukan', 'draf tidak bisa dikerjakan');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.set_assignment_status(:'quiz_id', 'published');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false) \g /dev/null
set role authenticated;
select t.err($$select public.start_attempt('$$ || :'quiz_id' || $$')$$, 'tidak ditemukan', 'orang luar tidak bisa mengerjakan');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false) \g /dev/null
set role authenticated;
select t.ok((select count(*) from public.assignments) = 1, 'siswa melihat tugas terbit');
select t.ok((select count(*) from public.assignment_items) = 0, 'siswa TIDAK membaca assignment_items');
select (public.start_attempt(:'quiz_id'))->>'submission_id' as sub1 \gset
select t.ok((public.start_attempt(:'quiz_id'))->>'submission_id' = :'sub1', 'Mulai dua kali = pengerjaan yang sama');
select t.ok(jsonb_array_length((public.start_attempt(:'quiz_id'))->'items') = 3, 'start_attempt mengirim 3 item');
select t.err($$update public.submissions set score = 100$$, 'permission denied', 'siswa tidak bisa menulis nilai langsung');
select public.submit_attempt(:'sub1',
  '[{"position":0,"dir":"jp_id","answer":"Makan","ms":3000},
    {"position":0,"dir":"jp_id","answer":"salah","ms":1},
    {"position":1,"dir":"id_jp","answer":"タベモノ","ms":4000},
    {"position":2,"dir":"kanji_reading","answer":"みず","ms":2000}]', 2) as res1 \gset
select t.ok((:'res1'::jsonb->>'score')::numeric = 66.67, 'nilai 2/3 (arah di luar pengaturan = salah): ' || (:'res1'::jsonb->>'score'));
select t.ok((:'res1'::jsonb->>'first_completion')::boolean, 'pengerjaan pertama');
select t.ok((public.submit_attempt(:'sub1', '[]', 0)->>'score')::numeric = 66.67, 'kirim ulang idempoten');
select t.ok((public.submit_attempt(:'sub1', '[]', 0)->>'first_completion')::boolean, 'first_completion stabil');
select t.ok((select focus_lost from public.submissions where id = :'sub1') = 2, 'focus_lost tersimpan');
select t.err($$select public.start_attempt('$$ || :'quiz_id' || $$')$$, 'habis', 'kesempatan habis (max_attempts=1)');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false) \g /dev/null
set role authenticated;
select t.ok((select count(*) from public.submissions) = 0, 'S2 tidak melihat pengerjaan S1');
select t.err($$select public.submit_attempt('$$ || :'sub1' || $$', '[]', 0)$$, 'tidak ditemukan', 'S2 tidak bisa mengumpulkan milik S1');
-- S2 mengerjakan dengan jawaban makna bagian kedua + tanpa isi kurung
select (public.start_attempt(:'quiz_id'))->>'submission_id' as sub2 \gset
select t.ok((public.submit_attempt(:'sub2',
  '[{"position":0,"dir":"jp_id","answer":"santap"},{"position":1,"dir":"jp_id","answer":"minuman"},
    {"position":2,"dir":"jp_id","answer":"Air"}]', 0)->>'score')::numeric = 66.67, 'makna: bagian kunci & tanpa kurung');
reset role;

-- ----------------------------------------------------------------- 5. Tugas menulis + kuis kanji
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.save_assignment(:'class_id', null, 'kanji_write', 'Tulis kanji', null, '{"repetitions":1}',
  '[{"ref_id":"k1","payload":{"character":"口","meaningId":"mulut","strokeCount":3}},
    {"ref_id":"k2","payload":{"character":"日","meaningId":"hari","strokeCount":4}},
    {"ref_id":"k3","payload":{"character":"木","meaningId":"pohon","strokeCount":4}}]',
  null, now() + interval '1 day', 2) as write_id \gset
select public.set_assignment_status(:'write_id', 'published');
select public.save_assignment(:'class_id', null, 'kanji_quiz', 'Bacaan kanji', null,
  '{"directions":["kanji_reading","id_jp"],"answerMode":"typed","secondsPerQuestion":0}',
  '[{"ref_id":"k10","payload":{"character":"食","meaningId":"makan","strokeCount":9,"onyomi":["ショク"],"kunyomi":["た.べる","く.う"]}},
    {"ref_id":"k11","payload":{"character":"食","meaningId":"makan","strokeCount":9,"onyomi":["ショク"],"kunyomi":["た.べる"]}},
    {"ref_id":"k12","payload":{"character":"食","meaningId":"makan","strokeCount":9,"onyomi":["ショク"],"kunyomi":["た.べる"]}},
    {"ref_id":"k13","payload":{"character":"水","meaningId":"air","strokeCount":4,"onyomi":["スイ"],"kunyomi":["みず"]}},
    {"ref_id":"k14","payload":{"character":"水","meaningId":"air","strokeCount":4,"onyomi":["スイ"],"kunyomi":["みず"]}}]') as kq_id \gset
select public.set_assignment_status(:'kq_id', 'published');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false) \g /dev/null
set role authenticated;
select (public.start_attempt(:'write_id'))->>'submission_id' as wsub \gset
-- 口: 3 goresan, 3 salah -> 1 - 3/6 = 0.5 ; 日: tidak selesai -> 0 ; 木: 9999 salah (clamp) -> 0
select public.submit_attempt(:'wsub',
  '[{"position":0,"mistakes":3,"completed":true},{"position":1,"mistakes":0,"completed":false},
    {"position":2,"mistakes":9999,"completed":true}]', 0) as wres \gset
select t.ok((:'wres'::jsonb->>'score')::numeric = 16.67, 'nilai menulis: ' || (:'wres'::jsonb->>'score'));
select (public.start_attempt(:'write_id'))->>'submission_id' as wsub2 \gset
select t.ok(:'wsub2' <> :'wsub', 'percobaan ke-2 diizinkan (max 2)');
select t.ok((public.submit_attempt(:'wsub2',
  '[{"position":0,"mistakes":0,"completed":true},{"position":1,"mistakes":0,"completed":true},
    {"position":2,"mistakes":2,"completed":true}]', 0)->>'first_completion')::boolean = false, 'percobaan ke-2 bukan first_completion');

select (public.start_attempt(:'kq_id'))->>'submission_id' as ksub \gset
select t.ok((public.submit_attempt(:'ksub',
  '[{"position":0,"dir":"kanji_reading","answer":"た"},
    {"position":1,"dir":"kanji_reading","answer":"たべる"},
    {"position":2,"dir":"kanji_reading","answer":"しょく"},
    {"position":3,"dir":"id_jp","answer":"水"},
    {"position":4,"dir":"kanji_reading","answer":"すい "}]', 0)->>'score')::numeric = 100, 'bacaan kanji: batang kunyomi, okurigana, onyomi katakana->hiragana');
select t.err($$select public.teacher_assignment_report('$$ || :'quiz_id' || $$')$$, 'tidak ditemukan', 'siswa tidak bisa membaca laporan guru');
select t.err($$select public.teacher_class_overview('$$ || :'class_id' || $$')$$, 'bukan gurunya', 'siswa tidak bisa membaca ringkasan kelas');
select t.ok(jsonb_array_length(public.list_class_assignments(:'class_id')) = 3, 'siswa: 3 tugas di daftar');
select t.ok(((public.list_my_classes())->'studying'->0->>'pending_count')::int = 0, 'siswa: tidak ada tugas tertunda');
reset role;

-- ----------------------------------------------------------------- 6. Laporan guru & aturan ubah/hapus
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.teacher_class_overview(:'class_id') as ov \gset
select t.ok(jsonb_array_length(:'ov'::jsonb->'members') = 2, 'ringkasan: 2 siswa');
select t.ok(jsonb_array_length(:'ov'::jsonb->'cells') = 4, 'ringkasan: 4 sel terisi');
select public.teacher_assignment_report(:'quiz_id') as rep \gset
select t.ok((:'rep'::jsonb->'items'->1->>'correct_rate')::numeric = 0.5, 'laporan: item 2 benar 50%');
select t.ok(:'rep'::jsonb->'items'->1->'top_wrong'->0->>'answer' = 'minuman', 'laporan: jawaban salah terbanyak');
select t.ok(((public.list_my_classes())->'teaching'->0->>'member_count')::int = 2, 'guru: jumlah siswa');
select t.err($$select public.delete_assignment('$$ || :'quiz_id' || $$')$$, 'tidak bisa dihapus', 'tugas berisi pengerjaan tidak bisa dihapus');
select public.save_assignment(:'class_id', :'quiz_id', 'kanji_write', 'Judul baru', null, '{}',
  '[{"ref_id":"x","payload":{"character":"口","meaningId":"m","strokeCount":3}}]');
select t.ok((select kind = 'kotoba_quiz' and item_count = 3 and title = 'Judul baru' from public.assignments where id = :'quiz_id'),
            'setelah ada pengerjaan, hanya meta yang berubah');
select t.err($$select public.save_assignment('$$ || :'class_id' || $$', '$$ || :'write_id' || $$', null, 'X', null, null, null, null, null, 1)$$,
             'tidak bisa dikurangi', 'max_attempts tidak bisa turun');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false) \g /dev/null
set role authenticated;
select t.err($$select public.teacher_assignment_report('$$ || :'quiz_id' || $$')$$, 'tidak ditemukan', 'guru lain tidak bisa membaca laporan');
select t.err($$select public.remove_member('$$ || :'class_id' || $$', '00000000-0000-0000-0000-0000000000b2')$$, 'bukan gurunya', 'guru lain tidak bisa mengeluarkan siswa');
select t.ok((select count(*) from public.submissions) = 0, 'guru lain tidak melihat pengerjaan');
-- Batas 10 kelas aktif
select public.create_class('K' || g) from generate_series(1, 10) g \g /dev/null
select t.err($$select public.create_class('K11')$$, 'Maksimal 10', 'batas 10 kelas aktif');
reset role;

-- ----------------------------------------------------------------- 7. Batas waktu, tutup, arsip, keluar
-- Kedaluwarsa (disimulasikan superuser)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.save_assignment(:'class_id', null, 'kotoba_quiz', 'Berwaktu', null, '{"secondsPerQuestion":10}',
  '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}}]', null, null, 3) as timed_id \gset
select public.set_assignment_status(:'timed_id', 'published');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false) \g /dev/null
set role authenticated;
select (public.start_attempt(:'timed_id'))->>'submission_id' as tsub \gset
reset role;
update public.submissions set expires_at = now() - interval '31 minutes' where id = :'tsub';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false) \g /dev/null
set role authenticated;
select t.err($$select public.submit_attempt('$$ || :'tsub' || $$', '[]', 0)$$, 'habis', 'lewat batas waktu ditolak');
select t.ok((public.start_attempt(:'timed_id'))->>'submission_id' <> :'tsub', 'percobaan baru setelah yang lama kedaluwarsa');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.set_assignment_status(:'timed_id', 'closed');
reset role;
-- Percobaan S2 yang sedang berjalan tetap boleh dikumpulkan, tapi percobaan baru ditolak.
update public.submissions set submitted_at = now(), score = 0 where assignment_id = :'timed_id' and submitted_at is null;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false) \g /dev/null
set role authenticated;
select t.err($$select public.start_attempt('$$ || :'timed_id' || $$')$$, 'ditutup', 'tugas ditutup');
reset role;

-- Kode baru: kode lama tidak berlaku
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.regenerate_join_code(:'class_id') as code2 \gset
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false) \g /dev/null
set role authenticated;
select t.ok((:'code' = :'code2') or (public.join_class(:'code', 'O', null, true))->>'error' = 'invalid_code', 'kode lama tidak berlaku');
-- Batas tebak kode: 10 gagal per jam
select public.join_class('AAAAA' || g, 'O', null, true) from generate_series(2, 10) g \g /dev/null
select t.ok((public.join_class(:'code2', 'O', null, true))->>'error' = 'too_many_attempts', 'batas tebak kode');
reset role;

-- S1 keluar: keanggotaan & semua pengerjaannya terhapus
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false) \g /dev/null
set role authenticated;
select public.leave_class(:'class_id');
select t.ok((select count(*) from public.submissions) = 0, 'pengerjaan S1 terhapus saat keluar');
select t.ok((select count(*) from public.classes) = 0, 'S1 tidak lagi melihat kelas');
reset role;

-- Guru mengeluarkan S2; lalu arsip
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \g /dev/null
set role authenticated;
select public.remove_member(:'class_id', '00000000-0000-0000-0000-0000000000b2');
select t.ok((select count(*) from public.class_members) = 0, 'S2 dikeluarkan');
select t.ok((select count(*) from public.submissions) = 0, 'pengerjaan S2 ikut terhapus');
select public.archive_class(:'class_id', true);
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false) \g /dev/null
set role authenticated;
select t.ok((public.join_class(:'code2', 'Budi', null, true))->>'error' = 'invalid_code', 'kelas diarsip tidak bisa dimasuki');
reset role;

-- ----------------------------------------------------------------- 8. Kasus penilaian bersama (klien = server)
\set cases `cat supabase/tests/classroom_grading_cases.json`
select t.ok(jsonb_array_length((:'cases')::jsonb->'quiz') >= 20 and jsonb_array_length((:'cases')::jsonb->'write') >= 5, 'file kasus terbaca');
select t.ok(public.classroom_grade_quiz_item(c->>'kind', c->'payload', c->>'dir', c->>'answer') = (c->>'expected')::boolean,
            'kasus kuis: ' || c::text)
  from jsonb_array_elements((:'cases')::jsonb->'quiz') c;
select t.ok(abs(public.classroom_grade_write_item((c->>'strokeCount')::int, (c->>'reps')::int,
                                                  (c->>'mistakes')::numeric::int, (c->>'completed')::boolean)
                - (c->>'expected')::numeric) < 0.000001,
            'kasus menulis: ' || c::text)
  from jsonb_array_elements((:'cases')::jsonb->'write') c;

-- ----------------------------------------------------------------- 9. Tugas kustom (20261202_classroom_custom.sql)
select t.ok(public.classroom_grade_custom(public.classroom_normalize_custom(c->'settings'), c->'items', c->'answers')->>'score'
            = (c->>'expected')::numeric::text or (public.classroom_grade_custom(public.classroom_normalize_custom(c->'settings'), c->'items', c->'answers')->>'score')::numeric = (c->>'expected')::numeric,
            'kasus kustom: ' || (c->>'_name'))
  from jsonb_array_elements((:'cases')::jsonb->'custom') c;
select t.ok(jsonb_array_length((:'cases')::jsonb->'custom') >= 3, 'kasus kustom terbaca');
select t.err($$select public.classroom_normalize_custom('{"steps":[{"type":"study"}]}')$$, 'minimal satu langkah', 'hanya hafalan ditolak');
select t.err($$select public.classroom_normalize_custom('{"steps":[]}')$$, '1 sampai 6', 'tanpa langkah ditolak');
select t.err($$select public.classroom_normalize_custom('{"steps":[{"type":"lompat"}]}')$$, 'tidak dikenal', 'langkah asing ditolak');
select t.ok((public.classroom_normalize_custom('{"steps":[{"type":"write","repetitions":99}]}'))->'steps'->0->>'repetitions' = '10', 'pengulangan maks 10');

-- alur penuh: guru membuat tugas kustom, siswa mengerjakan, laporan per langkah
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000d1'), ('00000000-0000-0000-0000-0000000000d2') on conflict do nothing;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false) \g /dev/null
set role authenticated;
select (r->>'id') as cid, (r->>'join_code') as ccode from (select public.create_class('Kustom', 'N5', 'G') r) x \gset
select t.err($$select public.save_assignment('$$ || :'cid' || $$', null, 'custom', 'X', null, '{"content":"kotoba","steps":[{"type":"write","repetitions":7}]}',
  '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air"}}]')$$, 'writeStrokes', 'kosakata + menulis butuh writeStrokes');
select public.save_assignment(:'cid', null, 'custom', 'Menghafal 2 kotoba', null,
  '{"content":"kotoba","steps":[{"type":"study"},{"type":"write","repetitions":2},{"type":"quiz","directions":["jp_id"],"secondsPerQuestion":15}]}',
  '[{"ref_id":"w1","payload":{"word":"水","reading":"みず","meaningId":"air","writeStrokes":4}},
    {"ref_id":"w2","payload":{"word":"山","reading":"やま","meaningId":"gunung","writeStrokes":3}}]') as caid \gset
select public.set_assignment_status(:'caid', 'published');
select t.ok((select kind from public.assignments where id = :'caid') = 'custom', 'jenis custom tersimpan');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false) \g /dev/null
set role authenticated;
select t.ok((public.join_class(:'ccode', 'Murid', null, true))->>'ok' = 'true', 'murid bergabung');
select (public.start_attempt(:'caid'))->>'submission_id' as csub \gset
select t.ok((select expires_at > now() + interval '2 hours' from public.submissions where id = :'csub'), 'tugas kustom: batas waktu 3 jam');
select public.submit_attempt(:'csub',
  '[{"step":0,"position":0,"completed":true},
    {"step":1,"position":0,"mistakes":4,"completed":true},{"step":1,"position":1,"mistakes":0,"completed":true},
    {"step":2,"position":0,"dir":"jp_id","answer":"Air"},{"step":2,"position":1,"dir":"jp_id","answer":"sungai"}]', 0) as cres \gset
select t.ok((:'cres'::jsonb->>'score')::numeric = 68.75, 'nilai kustom: ' || (:'cres'::jsonb->>'score'));
select t.ok(jsonb_array_length(:'cres'::jsonb->'item_results') = 4, 'item_results per langkah dinilai');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false) \g /dev/null
set role authenticated;
select public.teacher_assignment_report(:'caid') as crep \gset
select t.ok(jsonb_array_length(:'crep'::jsonb->'steps') = 3, 'laporan: 3 langkah');
select t.ok((:'crep'::jsonb->'steps'->1->>'average')::numeric = 87.5, 'laporan: rata-rata menulis 87.5');
select t.ok((:'crep'::jsonb->'steps'->2->>'average')::numeric = 50, 'laporan: rata-rata kuis 50');
select t.ok(:'crep'::jsonb->'steps'->0->>'average' is null, 'laporan: hafalan tidak dinilai');
select t.ok((:'crep'::jsonb->'items'->1->>'correct_rate')::numeric = 0.5, 'laporan item: gabungan menulis (1) + kuis salah (0)');
select t.ok(:'crep'::jsonb->'items'->1->'top_wrong'->0->>'answer' = 'sungai', 'laporan: jawaban salah kuis');
reset role;

select 'semua uji lulus' as hasil;
