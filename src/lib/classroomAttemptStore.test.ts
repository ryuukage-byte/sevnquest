import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type KeyValueStore, clearProgress, enqueueOutbox, loadOutbox, loadProgress, removeFromOutbox, saveProgress } from './classroomAttemptStore';

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: k => void data.delete(k) };
}

test('progres pengerjaan: simpan, muat, hapus', () => {
  const s = memStore();
  assert.equal(loadProgress('s1', s), null);
  saveProgress({ submissionId: 's1', answers: [{ position: 0, dir: 'jp_id', answer: 'air' }], index: 1, questionStartedAt: 5, focusLost: 2 }, s);
  assert.equal(loadProgress('s1', s)!.index, 1);
  assert.equal(loadProgress('s2', s), null);
  clearProgress('s1', s);
  assert.equal(loadProgress('s1', s), null);
  s.setItem('sevnquest_classroom_attempt_s3', '{rusak');
  assert.equal(loadProgress('s3', s), null, 'data rusak diabaikan');
});

test('antrean kirim: satu entri per submission, bisa dihapus', () => {
  const s = memStore();
  const e = { submissionId: 's1', assignmentId: 'a1', title: 'T', itemCount: 3, answers: [], focusLost: 0, savedAt: 'x' };
  enqueueOutbox(e, s);
  enqueueOutbox({ ...e, focusLost: 4 }, s);
  enqueueOutbox({ ...e, submissionId: 's2' }, s);
  assert.equal(loadOutbox(s).length, 2);
  assert.equal(loadOutbox(s).find(x => x.submissionId === 's1')!.focusLost, 4);
  removeFromOutbox('s1', s);
  removeFromOutbox('s2', s);
  assert.deepEqual(loadOutbox(s), []);
  assert.equal(s.data.size, 0);
  assert.deepEqual(loadOutbox(null), [], 'tanpa storage');
});
