-- ============================================================================
-- classroom_student_items: siswa mengambil item tugas untuk disimpan ke Buku Saku (rak buku) sendiri.
-- Hanya setelah siswa mengumpulkan tugas itu, atau bila guru sudah menutup tugasnya, agar daftar kata/kunci
-- tidak bocor sebelum dikerjakan. Hanya anggota kelas (kelas tidak diarsip). Idempoten.
-- Rancangan: docs/architecture/KELAS_GURU_MVP.md bagian 19.
-- STATUS: DITERAPKAN 2026-12-02 ke proyek iokhdhqnpslpwsxspvaj atas persetujuan pemilik, tercatat sebagai
-- 20261202090837_classroom_student_items, bersama supabase/tests/classroom_student_items_smoke.sql (lulus, data uji bersih).
-- ============================================================================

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
  if v_a.status <> 'closed' and not exists (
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

revoke all on function public.student_assignment_items(uuid) from public, anon;
grant execute on function public.student_assignment_items(uuid) to authenticated;
