#!/usr/bin/env python3
"""Lengkapi & perbaiki src/data/furiganaDictionary.json dari data kamus aplikasi sendiri.

Jalankan dari root repo: python3 -I scripts/furigana/build_dictionary.py  (idempoten)

1. words: kata dari src/data/db/kotoba.json (bacaan terverifikasi). Entri lama yang bacaannya tidak termasuk
   bacaan kotoba diganti (dulu ada 途中→つちゅう, 上手→うわて, 甘い→うまい, 一人→いちにん, dst.).
2. words: relatedWords dari src/data/db/kanji.json (hanya kata baru).
3. kanji: bacaan cadangan per kanji = batang kun berokurigana pertama (お.わる → お), kalau tidak ada bacaan on.
   kanjiKun: semua bacaan kun berokurigana (dipilih menurut okurigana di teks).
   kanjiOn: bacaan on pertama (untuk kanji di dalam kata majemuk yang tidak ada di kamus).
4. scripts/furigana/supplement.json menimpa semuanya (nama orang/tempat, kata majemuk yang belum ada).
"""
import json, re, collections

P = 'src/data/furiganaDictionary.json'
KANA = re.compile(r'[\u3040-\u309f]+')
READING = re.compile(r'[\u3040-\u309fー]+')
WORD = re.compile(r'[\u3040-\u309f\u30a0-\u30ffー\u4e00-\u9fff々]+')
isk = lambda c: '\u4e00' <= c <= '\u9fff' or c == '々'
hira = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)

# Bacaan lama yang dipertahankan / dipilih meski kotoba berbeda atau punya beberapa bacaan.
KEEP = {'分', '良い'}
PREFER = {'頃': 'ころ', '否': 'いな'}
# Kata tunggal yang berdiri sendiri (bukan di dalam kata majemuk).
STANDALONE = {'上': 'うえ', '下': 'した', '中': 'なか', '外': 'そと', '日': 'ひ', '人': 'ひと'}
ON_OVERRIDE = {'率': 'りつ'}

d = json.load(open(P, encoding='utf-8'))
W = d['words']

kotoba = json.load(open('src/data/db/kotoba.json', encoding='utf-8'))
cand = collections.defaultdict(set)
for e in kotoba.values():
    w, r = (e.get('word') or '').strip(), hira((e.get('reading') or '').strip())
    if w and r and any(isk(c) for c in w) and READING.fullmatch(r) and WORD.fullmatch(w):
        cand[w].add(r)
for w, rs in cand.items():
    r = PREFER.get(w) or (next(iter(rs)) if len(rs) == 1 else None)
    if r is None:
        continue
    if w not in W or (W[w] not in rs and w not in KEEP):
        W[w] = r
# Entri lama berisi catatan, bukan bacaan.
for bad in [w for w, r in W.items() if not re.fullmatch(r'[\u3040-\u309f\u30a0-\u30ffー]+', r)]:
    del W[bad]

kanji = json.load(open('src/data/db/kanji.json', encoding='utf-8'))
on, kun = {}, {}
for e in kanji.values():
    c = e['character']
    for rw in e.get('relatedWords') or []:
        w, r = rw.get('word', ''), hira(rw.get('reading', ''))
        if w and w not in W and any(isk(x) for x in w) and READING.fullmatch(r) and WORD.fullmatch(w):
            W[w] = r
    ons = [hira(o) for o in e.get('onyomi') or [] if KANA.fullmatch(hira(o))]
    if ons:
        on[c] = ons[0]
    lst = []
    for r in e.get('kunyomi') or []:
        r = hira(r).strip('-')
        if '.' in r:
            a, b = r.split('.', 1)
            if KANA.fullmatch(a) and KANA.fullmatch(b) and r not in lst:
                lst.append(r)
    if lst:
        kun[c] = lst
    fallback = lst[0].split('.')[0] if lst else (ons[0] if ons else None)
    if fallback:
        d['kanji'][c] = fallback
on.update(ON_OVERRIDE)
d['kanjiOn'], d['kanjiKun'] = on, kun

W.update(STANDALONE)
W.update(json.load(open('scripts/furigana/supplement.json', encoding='utf-8'))['words'])

open(P, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
print('words', len(W), 'kanji', len(d['kanji']), 'kanjiOn', len(on), 'kanjiKun', len(kun))
