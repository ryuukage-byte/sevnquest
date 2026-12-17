// Membangun kamus Scrabble Kana dari bacaan kata di src/data/db/kotoba.json.
// Keluaran: src/data/db/scrabble_words.json (dipakai klien untuk pratinjau skor)
//           supabase/migrations/20261208b_scrabble_words.sql (kamus resmi di database)
// Jalankan: npx tsx scripts/scrabble/buildWords.ts
import fs from 'node:fs';
import path from 'node:path';
import { buildWordList } from '../../src/engine/scrabble/dictionary';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const kotoba = JSON.parse(fs.readFileSync(path.join(root, 'src/data/db/kotoba.json'), 'utf8')) as Record<
  string,
  { reading?: string; word?: string }
>;

const readings: string[] = [];
for (const e of Object.values(kotoba)) {
  if (e.reading) readings.push(e.reading);
  // Kata yang sudah ditulis murni kana (mis. ありがとう) ikut dihitung.
  if (e.word) readings.push(e.word);
}
const words = buildWordList(readings);

fs.writeFileSync(path.join(root, 'src/data/db/scrabble_words.json'), JSON.stringify(words));

const rows: string[] = [];
for (let i = 0; i < words.length; i += 500) {
  const chunk = words.slice(i, i + 500).map((w) => `('${w}')`).join(',');
  rows.push(`insert into public.scrabble_words (word) values ${chunk} on conflict do nothing;`);
}
const sql = `-- Dibuat oleh scripts/scrabble/buildWords.ts dari src/data/db/kotoba.json. Jangan disunting manual.
-- ${words.length} kata. Idempoten.
${rows.join('\n')}
`;
fs.writeFileSync(path.join(root, 'supabase/migrations/20261208b_scrabble_words.sql'), sql);
console.log(`${words.length} kata`);
