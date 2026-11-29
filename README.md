# Nihongo Quest RPG

A gamified Japanese learning RPG featuring JLPT preparation, kanji stroke practice, grammar drills, audio listening, and cloud sync.

## Atribusi data

Sebagian kosakata (ID `kotoba_jm_*`) berasal dari [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)
© Electronic Dictionary Research and Development Group, dipakai sesuai
[lisensi EDRDG](https://www.edrdg.org/edrdg/licence.html) (CC BY-SA 4.0). Lihat `scripts/jmdict/README.md`.

## Kotak Pos (web standalone)

Web terpisah dari SevnQuest untuk menulis surat dan membagikannya lewat tautan (tanpa akun/server; isi surat
dikompres di dalam fragment `#s=`). Kode ada di `apps/kotakpos/`, build sendiri:

```
npm run kotakpos:dev     # http://localhost:3100
npm run kotakpos:build   # hasil di dist-kotakpos/ (statis, deploy ke host mana pun)
```
