// ==============================================================================
// MINNA NO NIHONGO — DATA PER BAB (第1課〜第50課)
// ==============================================================================
//
// Satu entri = satu bab. Dipakai untuk:
//  1. Deck Buku Kurikulum Resmi (satu deck per bab: pola + kotoba + kanji bab itu).
//  2. Bank kalimat "Susun Kalimat Bab": kalimat yang hanya memakai pola & kotoba bab itu.
//
// Format token kalimat (dipisah spasi; satu token = satu balok kata):
//   teks                 → balok biasa (mis. は, です)
//   teks(baca)           → balok berfurigana (mis. 学生(がくせい))
//   teks(baca)、         → tanda baca di belakang ikut balok (mis. 降ったら(ふったら)、)
//   …@kata:baca          → kunci kamus kotoba (bentuk kamus), mis. 食べます(たべます)@食べる:たべる
//   {slot}               → diisi salah satu pilihan di `s.slot`
// Pilihan slot: token-token dipisah `_`, lalu `=arti` (arti Indonesia untuk {slot} di `id`).
// Token berkanji/katakana otomatis dicari di kamus; token hiragana hanya bila diberi `@`.

export interface MinnaSentence {
  /** Kalimat Jepang dalam token (lihat format di atas). */
  jp: string;
  /** Arti Indonesia; {slot} diganti arti pilihan. */
  id: string;
  /** ID pola di kamus bunpou (BUNPOU_DATABASE). */
  g?: string;
  /** Label pola bila tidak ada di kamus bunpou (mis. 〜ために). */
  p?: string;
  /** Pilihan isian slot. */
  s?: Record<string, string[]>;
}

export interface MinnaLesson {
  bab: number;
  /** Judul singkat bab (Indonesia). */
  title: string;
  /** Judul Jepang singkat. */
  titleJp: string;
  coverIcon: string;
  /** Ringkasan pola bab. */
  summary: string;
  /** ID pola kamus bunpou yang diajarkan, urut kemunculan. */
  grammar: string[];
  /** Kotoba inti bab (bentuk kamus: `kata` atau `kata:baca`). */
  vocab: string[];
  sentences: MinnaSentence[];
}

// Pilihan nama orang yang sering dipakai di seluruh bab.
const NAMES = ['ミラー=Miller', 'サントス=Santos', '田中(たなか)=Tanaka', 'ワン=Wang', '山田(やまだ)=Yamada'];

// ------------------------------------------------------------------
// MINNA NO NIHONGO I — BAB 1〜25
// ------------------------------------------------------------------
export const MINNA_LESSONS_I: MinnaLesson[] = [
  {
    bab: 1, title: 'Perkenalan Diri', titleJp: '自己紹介', coverIcon: '私',
    summary: 'N1 は N2 です · じゃありません · 〜ですか · も · の (milik/afiliasi)',
    grammar: ['bp_n5_096', 'bp_n5_036', 'bp_n5_030', 'bp_n5_008', 'bp_n5_110', 'bp_n5_087'],
    vocab: ['私:わたし', 'あなた', '先生:せんせい', '教師:きょうし', '学生:がくせい', '会社員:かいしゃいん', '銀行員:ぎんこういん', '医者:いしゃ', '研究者:けんきゅうしゃ', 'エンジニア', '大学:だいがく', '病院:びょういん', '誰:だれ'],
    sentences: [
      { jp: 'わたし は {job} です', id: 'Saya {job}.', g: 'bp_n5_036',
        s: { job: ['学生(がくせい)=mahasiswa', '会社員(かいしゃいん)=pegawai perusahaan', '医者(いしゃ)=dokter', '教師(きょうし)=guru', 'エンジニア=insinyur', '銀行員(ぎんこういん)=pegawai bank'] } },
      { jp: '{name} さん は {job} じゃありません', id: '{name} bukan {job}.', g: 'bp_n5_030',
        s: { name: NAMES, job: ['学生(がくせい)=mahasiswa', '医者(いしゃ)=dokter', '教師(きょうし)=guru', 'エンジニア=insinyur'] } },
      { jp: '{name} さん は {job} です か', id: 'Apakah {name} {job}?', g: 'bp_n5_008',
        s: { name: NAMES, job: ['会社員(かいしゃいん)=pegawai perusahaan', '学生(がくせい)=mahasiswa', '研究者(けんきゅうしゃ)=peneliti', '銀行員(ぎんこういん)=pegawai bank'] } },
      { jp: '{name} さん も {job} です', id: '{name} juga {job}.', g: 'bp_n5_110',
        s: { name: NAMES, job: ['学生(がくせい)=mahasiswa', '会社員(かいしゃいん)=pegawai perusahaan', '医者(いしゃ)=dokter'] } },
      { jp: 'わたし は さくら大学(さくらだいがく) の 学生(がくせい) です', id: 'Saya mahasiswa Universitas Sakura.', g: 'bp_n5_087' },
      { jp: 'あの 人(ひと) は だれ です か', id: 'Orang itu siapa?', g: 'bp_n5_008' },
    ],
  },
  {
    bab: 2, title: 'Benda di Sekitar', titleJp: 'これ・それ・あれ', coverIcon: '物',
    summary: 'これ/それ/あれ · この/その/あの N · そうです · N の N (isi/kepemilikan)',
    grammar: ['bp_n5_036', 'bp_n5_008', 'bp_n5_087'],
    vocab: ['本:ほん', '辞書:じしょ', '雑誌:ざっし', '新聞:しんぶん', 'ノート', '手帳:てちょう', '名刺:めいし', '鉛筆:えんぴつ', '鍵:かぎ', '時計:とけい', '傘:かさ', '鞄:かばん', 'テレビ', 'カメラ', '車:くるま', '机:つくえ', '椅子:いす'],
    sentences: [
      { jp: 'これ は {thing} です', id: 'Ini {thing}.', g: 'bp_n5_036',
        s: { thing: ['本(ほん)=buku', '辞書(じしょ)=kamus', '雑誌(ざっし)=majalah', '新聞(しんぶん)=koran', '傘(かさ)=payung', '時計(とけい)=jam', '鍵(かぎ)=kunci'] } },
      { jp: 'それ は {thing} です か', id: 'Apakah itu {thing}?', g: 'bp_n5_008',
        s: { thing: ['辞書(じしょ)=kamus', 'ノート=buku catatan', '鉛筆(えんぴつ)=pensil', 'カメラ=kamera', '手帳(てちょう)=buku agenda'] } },
      { jp: 'あれ は だれ の {thing} です か', id: 'Itu {thing} milik siapa?', g: 'bp_n5_087',
        s: { thing: ['傘(かさ)=payung', '車(くるま)=mobil', '鞄(かばん)=tas', '時計(とけい)=jam'] } },
      { jp: 'これ は {topic} の 本(ほん) です', id: 'Ini buku tentang {topic}.', g: 'bp_n5_087',
        s: { topic: ['日本語(にほんご)=bahasa Jepang', '英語(えいご)=bahasa Inggris', '車(くるま)=mobil', 'コンピューター=komputer'] } },
      { jp: 'この {thing} は わたし の です', id: '{thing} ini milik saya.', g: 'bp_n5_087',
        s: { thing: ['鞄(かばん)=tas', '傘(かさ)=payung', '鍵(かぎ)=kunci', '名刺(めいし)=kartu nama'] } },
    ],
  },
  {
    bab: 3, title: 'Tempat & Harga', titleJp: 'ここ・そこ・あそこ', coverIcon: '所',
    summary: 'ここ/そこ/あそこ · N は 場所 です · どこ/どちら · いくらですか',
    grammar: ['bp_n5_036', 'bp_n5_008', 'bp_n5_087'],
    vocab: ['教室:きょうしつ', '食堂:しょくどう', '事務所:じむしょ', '会議室:かいぎしつ', '受付:うけつけ', 'ロビー', '部屋:へや', 'トイレ', '階段:かいだん', 'エレベーター', '国:くに', '会社:かいしゃ', '靴:くつ', 'ネクタイ', 'ワイン', '売り場:うりば'],
    sentences: [
      { jp: 'ここ は {place} です', id: 'Ini {place}.', g: 'bp_n5_036',
        s: { place: ['教室(きょうしつ)=ruang kelas', '食堂(しょくどう)=kantin', '事務所(じむしょ)=kantor', '会議室(かいぎしつ)=ruang rapat', '受付(うけつけ)=resepsionis'] } },
      { jp: '{place} は どこ です か', id: '{place} di mana?', g: 'bp_n5_008',
        s: { place: ['トイレ=Toilet', '食堂(しょくどう)=Kantin', 'エレベーター=Lift', '階段(かいだん)=Tangga', '事務所(じむしょ)=Kantor'] } },
      { jp: '{place} は あそこ です', id: '{place} ada di sana.', g: 'bp_n5_036',
        s: { place: ['ロビー=Lobi', '受付(うけつけ)=Resepsionis', '会議室(かいぎしつ)=Ruang rapat', 'トイレ=Toilet'] } },
      { jp: 'この {thing} は いくら です か', id: '{thing} ini harganya berapa?', g: 'bp_n5_008',
        s: { thing: ['靴(くつ)=sepatu', 'ネクタイ=dasi', 'ワイン=anggur', '時計(とけい)=jam'] } },
      { jp: 'これ は {country} の ワイン です', id: 'Ini anggur dari {country}.', g: 'bp_n5_087',
        s: { country: ['日本(にほん)=Jepang', 'イタリア=Italia', 'フランス=Prancis'] } },
    ],
  },
  {
    bab: 4, title: 'Waktu & Kegiatan Harian', titleJp: '時間と動詞', coverIcon: '時',
    summary: '今 〜時〜分です · Vます/ません/ました · 時間 に V · 〜から〜まで · N と N · 〜ね',
    grammar: ['bp_n5_105', 'bp_n5_082', 'bp_n5_109', 'bp_n5_058', 'bp_n5_086'],
    vocab: ['起きる:おきる', '寝る:ねる', '働く:はたらく', '休む:やすむ', '勉強する:べんきょうする', '終わる:おわる', 'デパート', '銀行:ぎんこう', '郵便局:ゆうびんきょく', '図書館:としょかん', '美術館:びじゅつかん', '今:いま', '午前:ごぜん', '午後:ごご', '朝:あさ', '昼:ひる', '晩:ばん', '昨日:きのう', '今日:きょう', '明日:あした', '毎朝:まいあさ', '毎晩:まいばん', '毎日:まいにち', '休み:やすみ'],
    sentences: [
      { jp: 'わたし は 毎朝(まいあさ) {t} に 起きます(おきます)@起きる:おきる', id: 'Setiap pagi saya bangun {t}.', g: 'bp_n5_082',
        s: { t: ['6時(ろくじ)=jam 6', '7時(しちじ)=jam 7', '5時半(ごじはん)=jam setengah 6'] } },
      { jp: 'わたし は 昨日(きのう) {v}', id: 'Kemarin saya {v}.', g: 'bp_n5_105',
        s: { v: ['勉強しました(べんきょうしました)@勉強する:べんきょうする=belajar', '働きました(はたらきました)@働く:はたらく=bekerja', '休みました(やすみました)@休む:やすむ=beristirahat'] } },
      { jp: '{place} は 9時(くじ) から 5時(ごじ) まで です', id: '{place} buka dari jam 9 sampai jam 5.', g: 'bp_n5_109',
        s: { place: ['銀行(ぎんこう)=Bank', '郵便局(ゆうびんきょく)=Kantor pos', '図書館(としょかん)=Perpustakaan', '美術館(びじゅつかん)=Museum seni'] } },
      { jp: '休み(やすみ) は 土曜日(どようび) と 日曜日(にちようび) です', id: 'Hari libur adalah hari Sabtu dan Minggu.', g: 'bp_n5_058' },
      { jp: '毎晩(まいばん) 10時(じゅうじ) まで 働きます(はたらきます)@働く:はたらく か', id: 'Apakah setiap malam bekerja sampai jam 10?', g: 'bp_n5_109' },
      { jp: '大変(たいへん) です ね', id: 'Berat, ya.', g: 'bp_n5_086' },
    ],
  },
  {
    bab: 5, title: 'Pergi, Datang, Pulang', titleJp: '行きます・来ます', coverIcon: '行',
    summary: '場所 へ 行きます/来ます/帰ります · 乗り物 で · 人 と · いつ · 〜よ',
    grammar: ['bp_n5_099', 'bp_n5_100', 'bp_n5_049', 'bp_n5_059', 'bp_n5_114'],
    vocab: ['行く:いく', '来る:くる', '帰る:かえる', '学校:がっこう', 'スーパー', '駅:えき', '飛行機:ひこうき', '船:ふね', '電車:でんしゃ', '地下鉄:ちかてつ', '新幹線:しんかんせん', 'バス', 'タクシー', '自転車:じてんしゃ', '友達:ともだち', '家族:かぞく', '先週:せんしゅう', '来週:らいしゅう', '誕生日:たんじょうび'],
    sentences: [
      { jp: 'わたし は 明日(あした) {place} へ 行きます(いきます)@行く:いく', id: 'Besok saya pergi ke {place}.', g: 'bp_n5_099',
        s: { place: ['学校(がっこう)=sekolah', 'スーパー=supermarket', '駅(えき)=stasiun', '銀行(ぎんこう)=bank', 'デパート=toserba'] } },
      { jp: '{veh} で 会社(かいしゃ) へ 来ます(きます)@来る:くる', id: 'Saya datang ke kantor naik {veh}.', g: 'bp_n5_049',
        s: { veh: ['電車(でんしゃ)=kereta', 'バス=bus', '自転車(じてんしゃ)=sepeda', '地下鉄(ちかてつ)=kereta bawah tanah', 'タクシー=taksi'] } },
      { jp: 'わたし は {who} と 日本(にほん) へ 来ました(きました)@来る:くる', id: 'Saya datang ke Jepang bersama {who}.', g: 'bp_n5_059',
        s: { who: ['家族(かぞく)=keluarga', '友達(ともだち)=teman', '先生(せんせい)=guru'] } },
      { jp: '昨日(きのう) 一人(ひとり) で うち へ 帰りました(かえりました)@帰る:かえる', id: 'Kemarin saya pulang ke rumah sendirian.', g: 'bp_n5_099' },
      { jp: '誕生日(たんじょうび) は いつ です か', id: 'Kapan ulang tahunmu?', g: 'bp_n5_008' },
      { jp: 'この 電車(でんしゃ) は 駅(えき) へ 行きます(いきます)@行く:いく よ', id: 'Kereta ini pergi ke stasiun, lho.', g: 'bp_n5_114' },
    ],
  },
  {
    bab: 6, title: 'Makan, Minum, Melakukan', titleJp: '〜を します', coverIcon: '食',
    summary: 'N を V · 場所 で V · 何をしますか · Vませんか · Vましょう',
    grammar: ['bp_n5_117', 'bp_n5_049', 'bp_n5_106', 'bp_n5_103'],
    vocab: ['食べる:たべる', '飲む:のむ', '吸う:すう', '見る:みる', '聞く:きく', '読む:よむ', '書く:かく', '買う:かう', '撮る:とる', '会う:あう', 'ご飯:ごはん', 'パン', '卵:たまご', '肉:にく', '魚:さかな', '野菜:やさい', '果物:くだもの', '水:みず', 'お茶:おちゃ', '牛乳:ぎゅうにゅう', '手紙:てがみ', '写真:しゃしん', '店:みせ', '庭:にわ', '宿題:しゅくだい', 'テニス', 'サッカー'],
    sentences: [
      { jp: 'わたし は 毎朝(まいあさ) {food} を 食べます(たべます)@食べる:たべる', id: 'Setiap pagi saya makan {food}.', g: 'bp_n5_117',
        s: { food: ['パン=roti', '卵(たまご)=telur', '果物(くだもの)=buah', '野菜(やさい)=sayur', 'ご飯(ごはん)=nasi'] } },
      { jp: '毎晩(まいばん) {drink} を 飲みます(のみます)@飲む:のむ', id: 'Setiap malam saya minum {drink}.', g: 'bp_n5_117',
        s: { drink: ['水(みず)=air', 'お茶(おちゃ)=teh', '牛乳(ぎゅうにゅう)=susu', 'ジュース=jus', 'コーヒー=kopi'] } },
      { jp: '駅(えき) で 新聞(しんぶん) を 買います(かいます)@買う:かう', id: 'Saya membeli koran di stasiun.', g: 'bp_n5_049' },
      { jp: '{place} で 写真(しゃしん) を 撮ります(とります)@撮る:とる', id: 'Saya memotret di {place}.', g: 'bp_n5_049',
        s: { place: ['庭(にわ)=halaman', '学校(がっこう)=sekolah', '駅(えき)=stasiun'] } },
      { jp: 'いっしょに {sport} を しません か', id: 'Maukah bermain {sport} bersama?', g: 'bp_n5_106',
        s: { sport: ['テニス=tenis', 'サッカー=sepak bola'] } },
      { jp: 'ちょっと 休みましょう(やすみましょう)@休む:やすむ', id: 'Mari istirahat sebentar.', g: 'bp_n5_103' },
    ],
  },
  {
    bab: 7, title: 'Alat, Memberi & Menerima', titleJp: 'あげます・もらいます', coverIcon: '贈',
    summary: '道具 で V · 「…」は 〜語 で 何ですか · 人 に あげます/もらいます · もう Vました',
    grammar: ['bp_n5_049', 'bp_n5_001', 'bp_n5_112', 'bp_n5_111'],
    vocab: ['切る:きる', '送る:おくる', 'あげる', 'もらう', '貸す:かす', '借りる:かりる', '教える:おしえる', '習う:ならう', '手:て', '箸:はし', 'スプーン', 'ナイフ', 'フォーク', 'はさみ', 'パソコン', '紙:かみ', '花:はな', 'シャツ', 'プレゼント', '荷物:にもつ', 'お金:おかね', '切符:きっぷ', '父:ちち', '母:はは'],
    sentences: [
      { jp: '{tool} で ご飯(ごはん) を 食べます(たべます)@食べる:たべる', id: 'Saya makan nasi dengan {tool}.', g: 'bp_n5_049',
        s: { tool: ['箸(はし)=sumpit', 'スプーン=sendok', 'フォーク=garpu', '手(て)=tangan'] } },
      { jp: 'わたし は {who} に {gift} を あげました@あげる', id: 'Saya memberi {gift} kepada {who}.', g: 'bp_n5_001',
        s: { who: ['父(ちち)=ayah', '母(はは)=ibu', '友達(ともだち)=teman'], gift: ['花(はな)=bunga', 'シャツ=kemeja', 'ネクタイ=dasi', 'チョコレート=cokelat'] } },
      { jp: 'わたし は {who} に {gift} を もらいました@もらう', id: 'Saya menerima {gift} dari {who}.', g: 'bp_n5_112',
        s: { who: ['先生(せんせい)=guru', '友達(ともだち)=teman', '母(はは)=ibu'], gift: ['本(ほん)=buku', '花(はな)=bunga', 'プレゼント=hadiah'] } },
      { jp: 'もう 昼ご飯(ひるごはん) を 食べました(たべました)@食べる:たべる か', id: 'Sudah makan siang?', g: 'bp_n5_111' },
      { jp: '「ありがとう」 は {lang} で 何(なん) です か', id: '"Arigatou" dalam {lang} apa?', g: 'bp_n5_049',
        s: { lang: ['英語(えいご)=bahasa Inggris', 'インドネシア語(インドネシアご)=bahasa Indonesia'] } },
      { jp: 'パソコン で メール を 送ります(おくります)@送る:おくる', id: 'Saya mengirim email dengan komputer.', g: 'bp_n5_049' },
    ],
  },
  {
    bab: 8, title: 'Kata Sifat', titleJp: '形容詞', coverIcon: '形',
    summary: 'い形容詞 · な形容詞 · とても/あまり · どうですか · どんな N · 〜が、〜',
    grammar: ['bp_n5_002', 'bp_n5_078', 'bp_n5_077', 'bp_n5_065', 'bp_n5_066', 'bp_n5_097', 'bp_n5_020', 'bp_n5_027'],
    vocab: ['ハンサム', '綺麗:きれい', '静か:しずか', '賑やか:にぎやか', '有名:ゆうめい', '親切:しんせつ', '元気:げんき', '暇:ひま', '便利:べんり', '大きい:おおきい', '小さい:ちいさい', '新しい:あたらしい', '古い:ふるい', '暑い:あつい', '寒い:さむい', '難しい:むずかしい', '易しい:やさしい', '高い:たかい', '安い:やすい', '面白い:おもしろい', '美味しい:おいしい', '忙しい:いそがしい', '楽しい:たのしい', '山:やま', '町:まち', '食べ物:たべもの', '生活:せいかつ', '仕事:しごと'],
    sentences: [
      { jp: 'この {thing} は とても {adj} です', id: '{thing} ini sangat {adj}.', g: 'bp_n5_065',
        s: { thing: ['鞄(かばん)=tas', '時計(とけい)=jam', '車(くるま)=mobil', '傘(かさ)=payung'], adj: ['新しい(あたらしい)=baru', '古い(ふるい)=tua', '高い(たかい)=mahal', '安い(やすい)=murah', '大きい(おおきい)=besar', '小さい(ちいさい)=kecil'] } },
      { jp: '{city} は {na} な 町(まち) です', id: '{city} adalah kota yang {na}.', g: 'bp_n5_078',
        s: { city: ['東京(とうきょう)=Tokyo', '奈良(なら)=Nara', 'ジャカルタ=Jakarta'], na: ['静か(しずか)=tenang', '賑やか(にぎやか)=ramai', '有名(ゆうめい)=terkenal', 'きれい@綺麗:きれい=indah'] } },
      { jp: '富士山(ふじさん) は 高い(たかい) 山(やま) です', id: 'Gunung Fuji adalah gunung yang tinggi.', g: 'bp_n5_002' },
      { jp: '日本(にほん) の 生活(せいかつ) は どう です か', id: 'Bagaimana kehidupan di Jepang?', g: 'bp_n5_097' },
      { jp: '{name} さん は どんな 人(ひと) です か', id: '{name} orang yang seperti apa?', g: 'bp_n5_066', s: { name: NAMES } },
      { jp: 'この 本(ほん) は あまり おもしろくない@面白い:おもしろい です', id: 'Buku ini tidak begitu menarik.', g: 'bp_n5_020' },
      { jp: '日本(にほん) の 食べ物(たべもの) は おいしい@美味しい:おいしい です が、 高い(たかい) です', id: 'Makanan Jepang enak, tetapi mahal.', g: 'bp_n5_027' },
    ],
  },
  {
    bab: 9, title: 'Suka, Pandai, Mengerti', titleJp: '好き・上手・分かる', coverIcon: '好',
    summary: 'N が 好き/上手/分かります · よく/少し/全然 · 〜から (alasan) · どうして',
    grammar: ['bp_n5_009', 'bp_n5_018', 'bp_n5_060'],
    vocab: ['分かる:わかる', 'ある', '好き:すき', '嫌い:きらい', '上手:じょうず', '下手:へた', '飲み物:のみもの', '料理:りょうり', 'スポーツ', '野球:やきゅう', 'ダンス', '旅行:りょこう', '音楽:おんがく', '歌:うた', '絵:え', '漢字:かんじ', 'ひらがな', 'カタカナ', '時間:じかん', '用事:ようじ', '約束:やくそく', 'アルバイト', '子供:こども'],
    sentences: [
      { jp: 'わたし は {food} が 好き(すき) です', id: 'Saya suka {food}.', g: 'bp_n5_009',
        s: { food: ['果物(くだもの)=buah', '魚(さかな)=ikan', '肉(にく)=daging', '野菜(やさい)=sayur', '音楽(おんがく)=musik'] } },
      { jp: '{name} さん は {skill} が 上手(じょうず) です', id: '{name} pandai {skill}.', g: 'bp_n5_009',
        s: { name: NAMES, skill: ['料理(りょうり)=memasak', '歌(うた)=bernyanyi', 'ダンス=menari', '絵(え)=menggambar'] } },
      { jp: 'わたし は {lang} が 少し(すこし) わかります@分かる:わかる', id: 'Saya sedikit mengerti {lang}.', g: 'bp_n5_009',
        s: { lang: ['日本語(にほんご)=bahasa Jepang', '英語(えいご)=bahasa Inggris', '漢字(かんじ)=kanji', 'カタカナ=katakana'] } },
      { jp: '時間(じかん) が ありません から、 行きません(いきません)@行く:いく', id: 'Karena tidak ada waktu, saya tidak pergi.', g: 'bp_n5_018' },
      { jp: 'どうして 早く(はやく) 帰ります(かえります)@帰る:かえる か', id: 'Kenapa pulang cepat?', g: 'bp_n5_060' },
      { jp: '用事(ようじ) が あります から', id: 'Karena ada urusan.', g: 'bp_n5_018' },
    ],
  },
  {
    bab: 10, title: 'Ada (Benda & Makhluk)', titleJp: 'あります・います', coverIcon: '在',
    summary: '場所 に N が あります/います · N は 場所 に あります · 上/下/前/後ろ · N や N',
    grammar: ['bp_n5_010', 'bp_n5_012', 'bp_n5_082', 'bp_n5_113'],
    vocab: ['ある', 'いる', '男の人:おとこのひと', '女の人:おんなのひと', '男の子:おとこのこ', '女の子:おんなのこ', '犬:いぬ', '猫:ねこ', '木:き', '物:もの', '電池:でんち', '箱:はこ', '冷蔵庫:れいぞうこ', 'テーブル', 'ベッド', '棚:たな', 'ドア', '窓:まど', '公園:こうえん', '喫茶店:きっさてん', '上:うえ', '下:した', '前:まえ', '後ろ:うしろ', '右:みぎ', '左:ひだり', '中:なか', '外:そと', '隣:となり', '近く:ちかく'],
    sentences: [
      { jp: '机(つくえ) の 上(うえ) に {thing} が あります', id: 'Di atas meja ada {thing}.', g: 'bp_n5_010',
        s: { thing: ['本(ほん)=buku', '鍵(かぎ)=kunci', '写真(しゃしん)=foto', '箱(はこ)=kotak', '電池(でんち)=baterai'] } },
      { jp: '庭(にわ) に {ani} が います', id: 'Di halaman ada {ani}.', g: 'bp_n5_012',
        s: { ani: ['犬(いぬ)=anjing', '猫(ねこ)=kucing', '男の子(おとこのこ)=anak laki-laki', '女の子(おんなのこ)=anak perempuan'] } },
      { jp: '郵便局(ゆうびんきょく) は 銀行(ぎんこう) の {pos} に あります', id: 'Kantor pos ada di {pos} bank.', g: 'bp_n5_010',
        s: { pos: ['隣(となり)=sebelah', '前(まえ)=depan', '後ろ(うしろ)=belakang', '近く(ちかく)=dekat'] } },
      { jp: '箱(はこ) の 中(なか) に 手紙(てがみ) や 写真(しゃしん) が あります', id: 'Di dalam kotak ada surat, foto, dan lain-lain.', g: 'bp_n5_113' },
      { jp: '{name} さん は どこ に います か', id: '{name} ada di mana?', g: 'bp_n5_012', s: { name: NAMES } },
    ],
  },
  {
    bab: 11, title: 'Bilangan & Lama Waktu', titleJp: '数え方', coverIcon: '数',
    summary: 'ひとつ・〜人・〜枚・〜台 · 期間 に 〜回 · 〜ぐらい · 〜だけ · かかります',
    grammar: ['bp_n5_117', 'bp_n5_022', 'bp_n4_143', 'bp_n5_039'],
    vocab: ['かかる', '林檎:りんご', '蜜柑:みかん', 'サンドイッチ', 'カレー', 'アイスクリーム', '切手:きって', '葉書:はがき', '封筒:ふうとう', '両親:りょうしん', '兄弟:きょうだい', '兄:あに', '姉:あね', '弟:おとうと', '妹:いもうと', '外国:がいこく', '留学生:りゅうがくせい', 'クラス'],
    sentences: [
      { jp: 'りんご@林檎:りんご を {n} 買いました(かいました)@買う:かう', id: 'Saya membeli {n} apel.', g: 'bp_n5_117',
        s: { n: ['一つ(ひとつ)=satu', '二つ(ふたつ)=dua', '三つ(みっつ)=tiga', '四つ(よっつ)=empat', '五つ(いつつ)=lima'] } },
      { jp: 'この クラス に 留学生(りゅうがくせい) が {pn} います', id: 'Di kelas ini ada {pn} mahasiswa asing.', g: 'bp_n5_012',
        s: { pn: ['一人(ひとり)=satu orang', '二人(ふたり)=dua orang', '三人(さんにん)=tiga orang'] } },
      { jp: 'うち から 駅(えき) まで {t} ぐらい かかります', id: 'Dari rumah ke stasiun kira-kira {t}.', g: 'bp_n5_022',
        s: { t: ['10分(じゅっぷん)=10 menit', '30分(さんじゅっぷん)=30 menit', '1時間(いちじかん)=1 jam'] } },
      { jp: '1週間(いっしゅうかん) に 2回(にかい) 映画(えいが) を 見ます(みます)@見る:みる', id: 'Seminggu dua kali saya menonton film.', g: 'bp_n4_143' },
      { jp: '休み(やすみ) は 日曜日(にちようび) だけ です', id: 'Libur hanya hari Minggu.', g: 'bp_n5_039' },
      { jp: '{fam} が 二人(ふたり) います', id: 'Saya punya dua {fam}.', g: 'bp_n5_012',
        s: { fam: ['兄(あに)=kakak laki-laki', '姉(あね)=kakak perempuan', '弟(おとうと)=adik laki-laki', '妹(いもうと)=adik perempuan'] } },
    ],
  },
  {
    bab: 12, title: 'Lampau & Perbandingan', titleJp: '過去形・比較', coverIcon: '比',
    summary: 'でした/〜かったです · N1 は N2 より adj · どちらが · 〜のほうが · 〜の中で〜が一番',
    grammar: ['bp_n5_041', 'bp_n5_015', 'bp_n5_021', 'bp_n5_098', 'bp_n5_115', 'bp_n5_095', 'bp_n5_003'],
    vocab: ['簡単:かんたん', '近い:ちかい', '遠い:とおい', '速い:はやい', '遅い:おそい', '多い:おおい', '少ない:すくない', '暖かい:あたたかい', '涼しい:すずしい', '甘い:あまい', '辛い:からい', '重い:おもい', '軽い:かるい', '季節:きせつ', '春:はる', '夏:なつ', '秋:あき', '冬:ふゆ', '天気:てんき', '雨:あめ', '雪:ゆき', 'ホテル', '空港:くうこう', '海:うみ', '世界:せかい', 'パーティー', '一番:いちばん'],
    sentences: [
      { jp: '昨日(きのう) は {w} でした', id: 'Kemarin {w}.', g: 'bp_n5_041',
        s: { w: ['雨(あめ)=hujan', '雪(ゆき)=turun salju', '休み(やすみ)=libur'] } },
      { jp: '旅行(りょこう) は とても {adj} です', id: 'Perjalanannya sangat {adj}.', g: 'bp_n5_015',
        s: { adj: ['楽しかった(たのしかった)@楽しい:たのしい=menyenangkan', '面白かった(おもしろかった)@面白い:おもしろい=seru', '寒かった(さむかった)@寒い:さむい=dingin'] } },
      { jp: '昨日(きのう) は あまり 寒くなかった(さむくなかった)@寒い:さむい です', id: 'Kemarin tidak begitu dingin.', g: 'bp_n5_021' },
      { jp: 'この 車(くるま) は あの 車(くるま) より {adj} です', id: 'Mobil ini lebih {adj} daripada mobil itu.', g: 'bp_n5_098',
        s: { adj: ['高い(たかい)=mahal', '安い(やすい)=murah', '新しい(あたらしい)=baru', '大きい(おおきい)=besar', '速い(はやい)=cepat'] } },
      { jp: '肉(にく) より 魚(さかな) の ほう が 好き(すき) です', id: 'Saya lebih suka ikan daripada daging.', g: 'bp_n5_115' },
      { jp: '季節(きせつ) の 中(なか) で {s} が 一番(いちばん) 好き(すき) です', id: 'Di antara semua musim, saya paling suka {s}.', g: 'bp_n5_095',
        s: { s: ['春(はる)=musim semi', '夏(なつ)=musim panas', '秋(あき)=musim gugur', '冬(ふゆ)=musim dingin'] } },
    ],
  },
  {
    bab: 13, title: 'Keinginan & Tujuan Pergi', titleJp: 'ほしい・〜たい', coverIcon: '欲',
    summary: 'N が ほしいです · Vたいです · 場所 へ Vます/N に 行きます · 何か/どこか',
    grammar: ['bp_n5_017', 'bp_n5_037', 'bp_n5_083', 'bp_n5_080'],
    vocab: ['遊ぶ:あそぶ', '泳ぐ:およぐ', '迎える:むかえる', '疲れる:つかれる', '結婚する:けっこんする', '買い物:かいもの', '食事:しょくじ', '散歩:さんぽ', '大変:たいへん', '欲しい:ほしい', '広い:ひろい', '狭い:せまい', 'プール', '川:かわ', '釣り:つり', 'スキー', '週末:しゅうまつ', '何か:なにか', 'どこか'],
    sentences: [
      { jp: 'わたし は 新しい(あたらしい) {thing} が ほしい@欲しい:ほしい です', id: 'Saya ingin {thing} baru.', g: 'bp_n5_017',
        s: { thing: ['車(くるま)=mobil', 'パソコン=komputer', '時計(とけい)=jam', 'カメラ=kamera'] } },
      { jp: 'わたし は {food} を 食べたい(たべたい)@食べる:たべる です', id: 'Saya ingin makan {food}.', g: 'bp_n5_037',
        s: { food: ['すし@寿司:すし=sushi', '天ぷら(てんぷら)=tempura', 'ラーメン=ramen', 'すき焼き(すきやき)=sukiyaki'] } },
      { jp: '週末(しゅうまつ) {p} に 行きます(いきます)@行く:いく', id: 'Akhir pekan saya pergi {p}.', g: 'bp_n5_083',
        s: { p: ['買い物(かいもの)=berbelanja', '散歩(さんぽ)=jalan-jalan', '釣り(つり)=memancing', '泳ぎ(およぎ)@泳ぐ:およぐ=berenang', 'スキー=bermain ski'] } },
      { jp: 'デパート へ 靴(くつ) を 買い(かい)@買う:かう に 行きます(いきます)@行く:いく', id: 'Saya pergi ke toserba untuk membeli sepatu.', g: 'bp_n5_083' },
      { jp: '何か(なにか) 食べます(たべます)@食べる:たべる か', id: 'Mau makan sesuatu?', g: 'bp_n5_080' },
      { jp: '今日(きょう) は 疲れました(つかれました)@疲れる:つかれる から、 何(なに) も 食べたくない(たべたくない)@食べる:たべる です', id: 'Hari ini saya capek, jadi tidak ingin makan apa pun.', g: 'bp_n5_037' },
    ],
  },
  {
    bab: 14, title: 'Bentuk -Te & Permintaan', titleJp: 'て形', coverIcon: '手',
    summary: 'Golongan kata kerja · Vて ください · Vて います (sedang) · Vましょうか',
    grammar: ['bp_n5_048', 'bp_n5_053', 'bp_n5_051', 'bp_n5_104'],
    vocab: ['つける', '消す:けす', '開ける:あける', '閉める:しめる', '急ぐ:いそぐ', '待つ:まつ', '持つ:もつ', '取る:とる', '手伝う:てつだう', '呼ぶ:よぶ', '話す:はなす', '使う:つかう', '止める:とめる', '見せる:みせる', '座る:すわる', '立つ:たつ', '入る:はいる', '出る:でる', '降る:ふる', '名前:なまえ', '住所:じゅうしょ', '地図:ちず', '塩:しお', '砂糖:さとう'],
    sentences: [
      { jp: 'すみません が、 {act} ください', id: 'Maaf, tolong {act}.', g: 'bp_n5_053',
        s: { act: ['窓(まど)_を_開けて(あけて)@開ける:あける=buka jendela', 'ドア_を_閉めて(しめて)@閉める:しめる=tutup pintu', '塩(しお)_を_取って(とって)@取る:とる=ambilkan garam', 'ここ_に_名前(なまえ)_を_書いて(かいて)@書く:かく=tulis nama di sini', 'もう少し(もうすこし)_ゆっくり_話して(はなして)@話す:はなす=bicara sedikit lebih pelan'] } },
      { jp: '{name} さん は 今(いま) {act} います', id: '{name} sekarang sedang {act}.', g: 'bp_n5_051',
        s: { name: NAMES, act: ['電話(でんわ)_を_かけて@掛ける:かける=menelepon', '本(ほん)_を_読んで(よんで)@読む:よむ=membaca buku', 'ご飯(ごはん)_を_食べて(たべて)@食べる:たべる=makan', 'テレビ_を_見て(みて)@見る:みる=menonton TV'] } },
      { jp: '雨(あめ) が 降って(ふって)@降る:ふる います', id: 'Sedang turun hujan.', g: 'bp_n5_051' },
      { jp: '荷物(にもつ) を 持ちましょう(もちましょう)@持つ:もつ か', id: 'Mau saya bawakan barangnya?', g: 'bp_n5_104' },
      { jp: 'ちょっと 待って(まって)@待つ:まつ ください', id: 'Tolong tunggu sebentar.', g: 'bp_n5_053' },
    ],
  },
  {
    bab: 15, title: 'Izin, Larangan, Keadaan', titleJp: 'てもいい・てはいけない', coverIcon: '許',
    summary: 'Vて も いいですか · Vて は いけません · Vて います (tinggal/tahu/keadaan)',
    grammar: ['bp_n5_057', 'bp_n5_055', 'bp_n5_051'],
    vocab: ['置く:おく', '作る:つくる', '売る:うる', '知る:しる', '住む:すむ', '研究する:けんきゅうする', '資料:しりょう', 'カタログ', '時刻表:じこくひょう', '服:ふく', '製品:せいひん', 'ソフト', '経済:けいざい', '市役所:しやくしょ', '高校:こうこう', '歯医者:はいしゃ', '独身:どくしん'],
    sentences: [
      { jp: '{act} も いい です か', id: 'Bolehkah saya {act}?', g: 'bp_n5_057',
        s: { act: ['写真(しゃしん)_を_撮って(とって)@撮る:とる=memotret', 'ここ_に_座って(すわって)@座る:すわる=duduk di sini', 'この_本(ほん)_を_借りて(かりて)@借りる:かりる=meminjam buku ini', '窓(まど)_を_開けて(あけて)@開ける:あける=membuka jendela'] } },
      { jp: 'ここ で {act} は いけません', id: 'Di sini tidak boleh {act}.', g: 'bp_n5_055',
        s: { act: ['たばこ_を_吸って(すって)@吸う:すう=merokok', '写真(しゃしん)_を_撮って(とって)@撮る:とる=memotret', '車(くるま)_を_止めて(とめて)@止める:とめる=memarkir mobil'] } },
      { jp: 'わたし は {city} に 住んで(すんで)@住む:すむ います', id: 'Saya tinggal di {city}.', g: 'bp_n5_051',
        s: { city: ['東京(とうきょう)=Tokyo', '大阪(おおさか)=Osaka', 'ジャカルタ=Jakarta'] } },
      { jp: '{name} さん の 住所(じゅうしょ) を 知って(しって)@知る:しる います か', id: 'Apakah kamu tahu alamat {name}?', g: 'bp_n5_051', s: { name: NAMES } },
      { jp: '姉(あね) は 銀行(ぎんこう) で 働いて(はたらいて)@働く:はたらく います', id: 'Kakak perempuan saya bekerja di bank.', g: 'bp_n5_051' },
    ],
  },
  {
    bab: 16, title: 'Merangkai Kegiatan & Sifat', titleJp: 'Vて、Vて · 〜くて', coverIcon: '連',
    summary: 'Vて、Vて、Vます · い-adj くて / な-adj・N で · Vて から · N は N が adj · どうやって',
    grammar: ['bp_n5_048', 'bp_n5_019', 'bp_n5_052', 'bp_n5_009', 'bp_n5_063'],
    vocab: ['乗る:のる', '降りる:おりる', '乗り換える:のりかえる', '浴びる:あびる', '入れる:いれる', '出す:だす', '押す:おす', '始める:はじめる', '若い:わかい', '長い:ながい', '短い:みじかい', '明るい:あかるい', '暗い:くらい', '体:からだ', '頭:あたま', '髪:かみ', '顔:かお', '目:め', '耳:みみ', '口:くち', '足:あし', 'シャワー', 'ジョギング'],
    sentences: [
      { jp: '朝(あさ) ジョギング を して、 シャワー を 浴びて(あびて)@浴びる:あびる、 会社(かいしゃ) へ 行きます(いきます)@行く:いく', id: 'Pagi hari saya jogging, mandi, lalu pergi ke kantor.', g: 'bp_n5_048' },
      { jp: 'この 部屋(へや) は 広くて(ひろくて)@広い:ひろい 明るい(あかるい) です', id: 'Kamar ini luas dan terang.', g: 'bp_n5_019' },
      { jp: '{name} さん は 若くて(わかくて)@若い:わかい 元気(げんき) です', id: '{name} muda dan bersemangat.', g: 'bp_n5_019', s: { name: NAMES } },
      { jp: '仕事(しごと) が 終わって(おわって)@終わる:おわる から、 泳ぎ(およぎ)@泳ぐ:およぐ に 行きます(いきます)@行く:いく', id: 'Setelah pekerjaan selesai, saya pergi berenang.', g: 'bp_n5_052' },
      { jp: '{name} さん は 髪(かみ) が 長い(ながい) です', id: 'Rambut {name} panjang.', g: 'bp_n5_009', s: { name: NAMES } },
      { jp: 'どうやって 大学(だいがく) へ 行きます(いきます)@行く:いく か', id: 'Bagaimana cara pergi ke universitas?', g: 'bp_n5_063' },
    ],
  },
  {
    bab: 17, title: 'Bentuk -Nai & Kewajiban', titleJp: 'ない形', coverIcon: '否',
    summary: 'Vない で ください · Vなければ なりません · Vなくても いいです · 〜までに',
    grammar: ['bp_n5_070', 'bp_n4_136', 'bp_n5_076', 'bp_n4_166'],
    vocab: ['覚える:おぼえる', '忘れる:わすれる', '無くす:なくす', '払う:はらう', '返す:かえす', '出かける:でかける', '脱ぐ:ぬぐ', '心配する:しんぱいする', '残業する:ざんぎょうする', '出張する:しゅっちょうする', '大切:たいせつ', '大丈夫:だいじょうぶ', '危ない:あぶない', '熱:ねつ', '病気:びょうき', '薬:くすり', 'お風呂:おふろ', '上着:うわぎ', 'パスポート'],
    sentences: [
      { jp: '{act} ください', id: 'Tolong jangan {act}.', g: 'bp_n5_070',
        s: { act: ['ここ_で_写真(しゃしん)_を_撮らないで(とらないで)@撮る:とる=memotret di sini', 'ここ_で_たばこ_を_吸わないで(すわないで)@吸う:すう=merokok di sini', 'ここ_に_車(くるま)_を_止めないで(とめないで)@止める:とめる=memarkir mobil di sini', '心配(しんぱい)_しないで@心配する:しんぱいする=khawatir'] } },
      { jp: '薬(くすり) を 飲まなければ(のまなければ)@飲む:のむ なりません', id: 'Saya harus minum obat.', g: 'bp_n4_136' },
      { jp: 'パスポート を 見せなければ(みせなければ)@見せる:みせる なりません', id: 'Harus menunjukkan paspor.', g: 'bp_n4_136' },
      { jp: '靴(くつ) を 脱がなくても(ぬがなくても)@脱ぐ:ぬぐ いい です', id: 'Tidak perlu melepas sepatu.', g: 'bp_n5_076' },
      { jp: '明日(あした) 来なくても(こなくても)@来る:くる いい です', id: 'Besok tidak perlu datang.', g: 'bp_n5_076' },
      { jp: '金曜日(きんようび) まで に レポート を 出さなければ(ださなければ)@出す:だす なりません', id: 'Laporan harus diserahkan paling lambat hari Jumat.', g: 'bp_n4_166' },
    ],
  },
  {
    bab: 18, title: 'Bentuk Kamus & Kemampuan', titleJp: '辞書形', coverIcon: '辞',
    summary: 'V辞書形 こと が できます · 趣味 は V こと です · V辞書形/N の 前に',
    grammar: ['bp_n4_053', 'bp_n4_051', 'bp_n5_102'],
    vocab: ['できる', '洗う:あらう', '弾く:ひく', '歌う:うたう', '集める:あつめる', '捨てる:すてる', '換える:かえる', '運転する:うんてんする', '予約する:よやくする', 'ピアノ', '現金:げんきん', '趣味:しゅみ', '日記:にっき', '課長:かちょう', '部長:ぶちょう', '社長:しゃちょう', '動物:どうぶつ', '馬:うま'],
    sentences: [
      { jp: 'わたし は {skill} こと が できます', id: 'Saya bisa {skill}.', g: 'bp_n4_053',
        s: { skill: ['ピアノ_を_弾く(ひく)@弾く:ひく=bermain piano', '漢字(かんじ)_を_読む(よむ)@読む:よむ=membaca kanji', '車(くるま)_を_運転する(うんてんする)@運転する:うんてんする=menyetir mobil', '日本(にほん)_の_歌(うた)_を_歌う(うたう)@歌う:うたう=menyanyikan lagu Jepang'] } },
      { jp: 'ここ で カード で 払う(はらう)@払う:はらう こと が できます か', id: 'Apakah di sini bisa membayar dengan kartu?', g: 'bp_n4_053' },
      { jp: 'わたし の 趣味(しゅみ) は {hobby} こと です', id: 'Hobi saya adalah {hobby}.', g: 'bp_n4_051',
        s: { hobby: ['写真(しゃしん)_を_撮る(とる)@撮る:とる=memotret', '本(ほん)_を_読む(よむ)@読む:よむ=membaca buku', '映画(えいが)_を_見る(みる)@見る:みる=menonton film', '切手(きって)_を_集める(あつめる)@集める:あつめる=mengumpulkan perangko'] } },
      { jp: '寝る(ねる)@寝る:ねる 前(まえ) に、 日記(にっき) を 書きます(かきます)@書く:かく', id: 'Sebelum tidur, saya menulis buku harian.', g: 'bp_n5_102' },
      { jp: '食事(しょくじ) の 前(まえ) に、 手(て) を 洗います(あらいます)@洗う:あらう', id: 'Sebelum makan, saya mencuci tangan.', g: 'bp_n5_102' },
    ],
  },
  {
    bab: 19, title: 'Bentuk -Ta & Pengalaman', titleJp: 'た形', coverIcon: '経',
    summary: 'Vた こと が あります · Vたり、Vたり します · い-adj く / な-adj・N に なります',
    grammar: ['bp_n5_040', 'bp_n5_042', 'bp_n5_085'],
    vocab: ['登る:のぼる', '泊まる:とまる', '掃除する:そうじする', '洗濯する:せんたくする', 'なる', '眠い:ねむい', '強い:つよい', '弱い:よわい', '練習:れんしゅう', 'ゴルフ', '相撲:すもう', '調子:ちょうし', '一度:いちど', 'だんだん'],
    sentences: [
      { jp: 'わたし は {exp} こと が あります', id: 'Saya pernah {exp}.', g: 'bp_n5_040',
        s: { exp: ['富士山(ふじさん)_に_登った(のぼった)@登る:のぼる=mendaki Gunung Fuji', '相撲(すもう)_を_見た(みた)@見る:みる=menonton sumo', '馬(うま)_に_乗った(のった)@乗る:のる=menunggang kuda', '日本(にほん)_の_ホテル_に_泊まった(とまった)@泊まる:とまる=menginap di hotel Jepang'] } },
      { jp: '日曜日(にちようび) は テニス を したり、 映画(えいが) を 見たり(みたり)@見る:みる します', id: 'Hari Minggu saya bermain tenis, menonton film, dan sebagainya.', g: 'bp_n5_042' },
      { jp: '毎晩(まいばん) 掃除(そうじ) したり、 洗濯(せんたく) したり します', id: 'Setiap malam saya bersih-bersih, mencuci baju, dan sebagainya.', g: 'bp_n5_042' },
      { jp: 'だんだん {st} なりました', id: 'Lama-kelamaan menjadi {st}.', g: 'bp_n5_085',
        s: { st: ['寒く(さむく)@寒い:さむい=dingin', '暑く(あつく)@暑い:あつい=panas', '上手(じょうず)_に=mahir', '元気(げんき)_に=sehat'] } },
      { jp: '弟(おとうと) は 医者(いしゃ) に なりました@なる', id: 'Adik laki-laki saya menjadi dokter.', g: 'bp_n5_085' },
    ],
  },
  {
    bab: 20, title: 'Ragam Biasa (Futsukei)', titleJp: '普通形', coverIcon: '普',
    summary: 'Bentuk biasa kata kerja, kata sifat, dan kata benda (だ) untuk percakapan akrab',
    grammar: ['bp_n5_061', 'bp_n5_036', 'bp_n5_015', 'bp_n5_020'],
    vocab: ['要る:いる', '調べる:しらべる', '修理する:しゅうりする', '僕:ぼく', '君:きみ', '言葉:ことば', '着物:きもの', 'ビザ', '初め:はじめ', '終わり:おわり'],
    sentences: [
      { jp: '明日(あした) 東京(とうきょう) へ 行く(いく)@行く:いく', id: 'Besok aku pergi ke Tokyo.', g: 'bp_n5_061' },
      { jp: '今日(きょう) は 暇(ひま) だ', id: 'Hari ini aku senggang.', g: 'bp_n5_036' },
      { jp: '昨日(きのう) は 忙しかった(いそがしかった)@忙しい:いそがしい', id: 'Kemarin aku sibuk.', g: 'bp_n5_015' },
      { jp: 'この 本(ほん) は おもしろくない@面白い:おもしろい', id: 'Buku ini tidak menarik.', g: 'bp_n5_020' },
      { jp: '日曜日(にちようび) は 何(なに) も しなかった', id: 'Hari Minggu aku tidak melakukan apa-apa.', g: 'bp_n5_061' },
      { jp: 'ビザ が 要る(いる)@要る:いる', id: 'Perlu visa.', g: 'bp_n5_061' },
    ],
  },
  {
    bab: 21, title: 'Pendapat & Kutipan', titleJp: 'と思います・と言います', coverIcon: '思',
    summary: 'Bentuk biasa と 思います · 「…」/bentuk biasa と 言います · 〜でしょう? · N について',
    grammar: ['bp_n4_124', 'bp_n4_116', 'bp_n5_054'],
    vocab: ['思う:おもう', '言う:いう', '勝つ:かつ', '負ける:まける', '役に立つ:やくにたつ', '動く:うごく', '辞める:やめる', '気をつける:きをつける', '留学する:りゅうがくする', '無駄:むだ', '不便:ふべん', '凄い:すごい', '本当:ほんとう', '嘘:うそ', '自動車:じどうしゃ', '交通:こうつう', '物価:ぶっか', 'ニュース', 'アニメ', '夢:ゆめ', '試合:しあい', '意見:いけん', '話:はなし', '地球:ちきゅう', '月:つき'],
    sentences: [
      { jp: '明日(あした) は 雨(あめ) が 降る(ふる)@降る:ふる と 思います(おもいます)@思う:おもう', id: 'Menurut saya besok akan hujan.', g: 'bp_n4_124' },
      { jp: '日本(にほん) は 物価(ぶっか) が 高い(たかい) と 思います(おもいます)@思う:おもう', id: 'Menurut saya harga barang di Jepang mahal.', g: 'bp_n4_124' },
      { jp: '{name} さん は もう 帰った(かえった)@帰る:かえる と 思います(おもいます)@思う:おもう', id: 'Saya kira {name} sudah pulang.', g: 'bp_n4_124', s: { name: NAMES } },
      { jp: '先生(せんせい) は 明日(あした) テスト が ある と 言いました(いいました)@言う:いう', id: 'Guru berkata besok ada tes.', g: 'bp_n4_116' },
      { jp: '明日(あした) の パーティー に 行く(いく)@行く:いく でしょう？', id: 'Kamu pergi ke pesta besok, kan?', g: 'bp_n5_054' },
    ],
  },
  {
    bab: 22, title: 'Kalimat Penjelas Kata Benda', titleJp: '名詞修飾', coverIcon: '飾',
    summary: 'Bentuk biasa + N (anak kalimat penjelas) · V辞書形 時間/約束/用事',
    grammar: ['bp_n5_062', 'bp_n5_016'],
    vocab: ['着る:きる', '履く:はく', '被る:かぶる', '掛ける:かける', '生まれる:うまれる', 'コート', 'セーター', 'スーツ', '帽子:ぼうし', '眼鏡:めがね', 'ケーキ', 'お弁当:おべんとう', 'ロボット', '都合:つごう'],
    sentences: [
      { jp: 'これ は {name} さん が 撮った(とった)@撮る:とる 写真(しゃしん) です', id: 'Ini foto yang diambil oleh {name}.', g: 'bp_n5_016', s: { name: NAMES } },
      { jp: 'あそこ で {act} 人(ひと) は だれ です か', id: 'Orang yang sedang {act} di sana siapa?', g: 'bp_n5_062',
        s: { act: ['コーヒー_を_飲んで(のんで)@飲む:のむ_いる=minum kopi', '本(ほん)_を_読んで(よんで)@読む:よむ_いる=membaca buku', '帽子(ぼうし)_を_被って(かぶって)@被る:かぶる_いる=memakai topi'] } },
      { jp: '今日(きょう) は 映画(えいが) を 見る(みる)@見る:みる 時間(じかん) が ありません', id: 'Hari ini tidak ada waktu untuk menonton film.', g: 'bp_n5_062' },
      { jp: 'これ は 母(はは) が 作った(つくった)@作る:つくる ケーキ です', id: 'Ini kue yang dibuat oleh ibu.', g: 'bp_n5_016' },
      { jp: 'わたし が 生まれた(うまれた)@生まれる:うまれる 町(まち) は 小さい(ちいさい) です', id: 'Kota tempat saya lahir kecil.', g: 'bp_n5_062' },
    ],
  },
  {
    bab: 23, title: 'Ketika & Akibat Otomatis', titleJp: 'とき・〜と', coverIcon: '時',
    summary: 'V/adj/N の とき、〜 · V辞書形 と、〜 (akibat pasti) · 場所 を V (gerak)',
    grammar: ['bp_n5_064', 'bp_n4_117', 'bp_n5_117'],
    vocab: ['聞く:きく', '回す:まわす', '引く:ひく', '触る:さわる', '歩く:あるく', '渡る:わたる', '曲がる:まがる', '寂しい:さびしい', 'お湯:おゆ', '音:おと', 'サイズ', '道:みち', '交差点:こうさてん', '信号:しんごう', '角:かど', '橋:はし', '駐車場:ちゅうしゃじょう', '建物:たてもの'],
    sentences: [
      { jp: '図書館(としょかん) で 本(ほん) を 借りる(かりる)@借りる:かりる とき、 カード が 要ります(いります)@要る:いる', id: 'Ketika meminjam buku di perpustakaan, perlu kartu.', g: 'bp_n5_064' },
      { jp: '暇(ひま) な とき、 何(なに) を します か', id: 'Ketika senggang, kamu melakukan apa?', g: 'bp_n5_064' },
      { jp: '子供(こども) の とき、 よく 川(かわ) で 泳ぎました(およぎました)@泳ぐ:およぐ', id: 'Waktu kecil, saya sering berenang di sungai.', g: 'bp_n5_064' },
      { jp: 'この ボタン を 押す(おす)@押す:おす と、 お釣り(おつり) が 出ます(でます)@出る:でる', id: 'Kalau tombol ini ditekan, uang kembalian keluar.', g: 'bp_n4_117' },
      { jp: 'あの 角(かど) を 右(みぎ) へ 曲がる(まがる)@曲がる:まがる と、 郵便局(ゆうびんきょく) が あります', id: 'Kalau belok kanan di sudut itu, ada kantor pos.', g: 'bp_n4_117' },
      { jp: '橋(はし) を 渡ります(わたります)@渡る:わたる', id: 'Menyeberangi jembatan.', g: 'bp_n5_117' },
    ],
  },
  {
    bab: 24, title: 'Memberi & Menerima Bantuan', titleJp: 'くれます・〜てあげます', coverIcon: '恩',
    summary: 'くれます · Vて あげます / もらいます / くれます',
    grammar: ['bp_n5_024', 'bp_n4_094', 'bp_n4_113', 'bp_n4_103'],
    vocab: ['くれる', '直す:なおす', '連れて行く:つれていく', '連れて来る:つれてくる', '紹介する:しょうかいする', '案内する:あんないする', '説明する:せつめいする', 'お爺さん:おじいさん', 'お婆さん:おばあさん', '準備:じゅんび', '引っ越し:ひっこし', 'お菓子:おかし', 'ホームステイ', '全部:ぜんぶ', '自分:じぶん'],
    sentences: [
      { jp: '{name} さん は わたし に 本(ほん) を くれました@くれる', id: '{name} memberi saya buku.', g: 'bp_n5_024', s: { name: NAMES } },
      { jp: 'わたし は {name} さん に 傘(かさ) を 貸して(かして)@貸す:かす あげました', id: 'Saya meminjamkan payung kepada {name}.', g: 'bp_n4_094', s: { name: NAMES } },
      { jp: 'わたし は {name} さん に 町(まち) を 案内して(あんないして)@案内する:あんないする もらいました', id: 'Saya diantar keliling kota oleh {name}.', g: 'bp_n4_113', s: { name: NAMES } },
      { jp: '母(はは) が セーター を 送って(おくって)@送る:おくる くれました', id: 'Ibu mengirimi saya sweter.', g: 'bp_n4_103' },
      { jp: 'だれ が 引っ越し(ひっこし) を 手伝って(てつだって)@手伝う:てつだう くれました か', id: 'Siapa yang membantumu pindahan?', g: 'bp_n4_103' },
    ],
  },
  {
    bab: 25, title: 'Pengandaian -Tara & -Temo', titleJp: 'たら・ても', coverIcon: '仮',
    summary: 'Vたら、〜 (kalau/setelah) · Vて/い-adj くて/N でも、〜 · もし · いくら',
    grammar: ['bp_n4_088', 'bp_n4_111', 'bp_n4_172'],
    vocab: ['考える:かんがえる', '着く:つく', '足りる:たりる', '田舎:いなか', '大使館:たいしかん', 'グループ', 'チャンス', '億:おく'],
    sentences: [
      { jp: '雨(あめ) が 降ったら(ふったら)@降る:ふる、 行きません(いきません)@行く:いく', id: 'Kalau hujan, saya tidak pergi.', g: 'bp_n4_088' },
      { jp: '駅(えき) に 着いたら(ついたら)@着く:つく、 電話(でんわ) を ください', id: 'Kalau sudah sampai di stasiun, tolong telepon.', g: 'bp_n4_088' },
      { jp: 'もし 1億円(いちおくえん) あったら、 何(なに) を します か', id: 'Kalau punya 100 juta yen, apa yang akan kamu lakukan?', g: 'bp_n4_172' },
      { jp: '雨(あめ) が 降っても(ふっても)@降る:ふる、 行きます(いきます)@行く:いく', id: 'Walaupun hujan, saya tetap pergi.', g: 'bp_n4_111' },
      { jp: 'いくら 考えても(かんがえても)@考える:かんがえる、 わかりません@分かる:わかる', id: 'Sekeras apa pun dipikirkan, saya tidak mengerti.', g: 'bp_n4_111' },
    ],
  },
];

// ------------------------------------------------------------------
// MINNA NO NIHONGO II — BAB 26〜50
// ------------------------------------------------------------------
export const MINNA_LESSONS_II: MinnaLesson[] = [
  {
    bab: 26, title: 'Menjelaskan & Meminta Saran', titleJp: '〜んです', coverIcon: '訳',
    summary: '〜んです · 〜んですが、Vて いただけませんか · 疑問詞 Vたら いいですか',
    grammar: ['bp_n4_189', 'bp_n4_097', 'bp_n4_089'],
    vocab: ['探す:さがす', '遅れる:おくれる', '間に合う:まにあう', 'やる', '拾う:ひろう', '連絡する:れんらくする', '気分:きぶん', '場所:ばしょ', 'ボランティア', '財布:さいふ', 'ごみ', '平日:へいじつ', '今度:こんど', '随分:ずいぶん', '直接:ちょくせつ'],
    sentences: [
      { jp: 'どう した んです か', id: 'Ada apa?', g: 'bp_n4_189' },
      { jp: '頭(あたま) が 痛い(いたい)@痛い:いたい んです', id: 'Kepala saya sakit.', g: 'bp_n4_189' },
      { jp: '日本語(にほんご) で 手紙(てがみ) を 書いた(かいた)@書く:かく んですが、 ちょっと 見て(みて)@見る:みる いただけません か', id: 'Saya menulis surat dalam bahasa Jepang, bisakah Anda melihatnya sebentar?', g: 'bp_n4_097' },
      { jp: 'ごみ は どこ に 出したら(だしたら)@出す:だす いい です か', id: 'Sampah sebaiknya dibuang di mana?', g: 'bp_n4_089' },
    ],
  },
  {
    bab: 27, title: 'Bentuk Potensial', titleJp: '可能形', coverIcon: '能',
    summary: 'V可能形 (bisa) · 見えます/聞こえます · できます · しか〜ない',
    grammar: ['bp_n4_188', 'bp_n4_168', 'bp_n4_046', 'bp_n4_063'],
    vocab: ['飼う:かう', '建てる:たてる', '走る:はしる', '見える:みえる', '聞こえる:きこえる', '開く:ひらく', 'ペット', '鳥:とり', '声:こえ', '波:なみ', '花火:はなび', '景色:けしき', '昼間:ひるま', '昔:むかし', '道具:どうぐ', 'マンション', '台所:だいどころ'],
    sentences: [
      { jp: 'わたし は {pot}', id: 'Saya {pot}.', g: 'bp_n4_188',
        s: { pot: ['漢字(かんじ)_が_読めます(よめます)@読む:よむ=bisa membaca kanji', '日本語(にほんご)_が_話せます(はなせます)@話す:はなす=bisa berbicara bahasa Jepang', '刺身(さしみ)_が_食べられます(たべられます)@食べる:たべる=bisa makan sashimi', '1キロ(いちキロ)_泳げます(およげます)@泳ぐ:およぐ=bisa berenang 1 kilometer'] } },
      { jp: '窓(まど) から 海(うみ) が 見えます(みえます)@見える:みえる', id: 'Dari jendela terlihat laut.', g: 'bp_n4_168' },
      { jp: '鳥(とり) の 声(こえ) が 聞こえます(きこえます)@聞こえる:きこえる', id: 'Terdengar suara burung.', g: 'bp_n4_046' },
      { jp: 'ひらがな しか 書けません(かけません)@書く:かく', id: 'Saya hanya bisa menulis hiragana.', g: 'bp_n4_063' },
    ],
  },
  {
    bab: 28, title: 'Sambil & Alasan Berderet', titleJp: 'ながら・〜し', coverIcon: '並',
    summary: 'Vます ながら · Vて います (kebiasaan) · 普通形 し、〜 · それで/それに',
    grammar: ['bp_n4_133', 'bp_n4_062', 'bp_n4_078', 'bp_n4_076'],
    vocab: ['売れる:うれる', '踊る:おどる', '噛む:かむ', '選ぶ:えらぶ', '通う:かよう', '真面目:まじめ', '熱心:ねっしん', '習慣:しゅうかん', '経験:けいけん', '力:ちから', '人気:にんき', '形:かたち', '色:いろ', '味:あじ', '品物:しなもの', '値段:ねだん', '給料:きゅうりょう', '番組:ばんぐみ', '小説:しょうせつ', '歌手:かしゅ', '息子:むすこ', '娘:むすめ'],
    sentences: [
      { jp: '音楽(おんがく) を 聞きながら(ききながら)@聞く:きく、 勉強します(べんきょうします)@勉強する:べんきょうする', id: 'Saya belajar sambil mendengarkan musik.', g: 'bp_n4_133' },
      { jp: '働きながら(はたらきながら)@働く:はたらく、 大学(だいがく) に 通って(かよって)@通う:かよう います', id: 'Sambil bekerja, saya kuliah di universitas.', g: 'bp_n4_133' },
      { jp: 'この 店(みせ) は 安い(やすい) し、 おいしい@美味しい:おいしい し、 よく 来ます(きます)@来る:くる', id: 'Toko ini murah, enak pula, jadi saya sering datang.', g: 'bp_n4_062' },
      { jp: '{name} さん は まじめ@真面目:まじめ だ し、 親切(しんせつ) だ し、 人気(にんき) が あります', id: '{name} rajin dan baik hati, jadi disukai banyak orang.', g: 'bp_n4_062', s: { name: NAMES } },
    ],
  },
  {
    bab: 29, title: 'Keadaan Hasil & Tak Sengaja', titleJp: '〜ています・〜てしまいます', coverIcon: '壊',
    summary: 'Vて います (keadaan hasil: 開いています) · Vて しまいました/しまいます',
    grammar: ['bp_n5_051', 'bp_n4_105'],
    vocab: ['開く:あく', '閉まる:しまる', '付く:つく', '消える:きえる', '壊れる:こわれる', '割れる:われる', '折れる:おれる', '切れる:きれる', '汚れる:よごれる', '外れる:はずれる', '止まる:とまる', '間違える:まちがえる', '落とす:おとす', '掛かる:かかる', '片付ける:かたづける', 'お皿:おさら', 'コップ', 'ガラス', '袋:ふくろ', '書類:しょるい', '枝:えだ', '交番:こうばん'],
    sentences: [
      { jp: '{st} います', id: '{st}.', g: 'bp_n5_051',
        s: { st: ['窓(まど)_が_開いて(あいて)@開く:あく=Jendelanya terbuka', '電気(でんき)_が_ついて@付く:つく=Lampunya menyala', 'この_いす_は_壊れて(こわれて)@壊れる:こわれる=Kursi ini rusak', 'お皿(おさら)_が_割れて(われて)@割れる:われる=Piringnya pecah', 'ドア_に_鍵(かぎ)_が_かかって@掛かる:かかる=Pintunya terkunci'] } },
      { jp: '電車(でんしゃ) に 傘(かさ) を 忘れて(わすれて)@忘れる:わすれる しまいました', id: 'Payung saya tertinggal di kereta.', g: 'bp_n4_105' },
      { jp: '宿題(しゅくだい) は もう やって@やる しまいました', id: 'PR-nya sudah saya selesaikan.', g: 'bp_n4_105' },
      { jp: 'パスポート を なくして@無くす:なくす しまいました', id: 'Paspor saya hilang.', g: 'bp_n4_105' },
    ],
  },
  {
    bab: 30, title: 'Persiapan & Hasil Tindakan', titleJp: '〜てあります・〜ておきます', coverIcon: '備',
    summary: 'Vて あります (sengaja ditaruh/dipasang) · Vて おきます (persiapan) · まだ Vて います',
    grammar: ['bp_n5_050', 'bp_n4_099'],
    vocab: ['貼る:はる', '掛ける:かける', '飾る:かざる', '並べる:ならべる', '植える:うえる', '戻す:もどす', '纏める:まとめる', '仕舞う:しまう', '決める:きめる', '予習する:よしゅうする', '復習する:ふくしゅうする', '授業:じゅぎょう', '講義:こうぎ', '予定:よてい', 'お知らせ:おしらせ', 'カレンダー', 'ポスター', 'ごみ箱:ごみばこ', '人形:にんぎょう', '花瓶:かびん', '鏡:かがみ', '引き出し:ひきだし', '玄関:げんかん', '廊下:ろうか', '壁:かべ', '池:いけ'],
    sentences: [
      { jp: '壁(かべ) に カレンダー が 掛けて(かけて)@掛ける:かける あります', id: 'Di dinding tergantung kalender.', g: 'bp_n5_050' },
      { jp: '玄関(げんかん) に 花(はな) が 飾って(かざって)@飾る:かざる あります', id: 'Di pintu masuk dihias bunga.', g: 'bp_n5_050' },
      { jp: '旅行(りょこう) の 前(まえ) に、 切符(きっぷ) を 買って(かって)@買う:かう おきます', id: 'Sebelum bepergian, saya membeli tiket terlebih dahulu.', g: 'bp_n4_099' },
      { jp: '授業(じゅぎょう) の 前(まえ) に、 予習(よしゅう) して おきます', id: 'Sebelum pelajaran, saya belajar lebih dulu.', g: 'bp_n4_099' },
    ],
  },
  {
    bab: 31, title: 'Niat & Rencana', titleJp: '意向形', coverIcon: '意',
    summary: 'V意向形 · V意向形 と 思っています · V辞書形/ない つもりです · 予定です',
    grammar: ['bp_n4_026', 'bp_n4_174', 'bp_n5_047', 'bp_n4_182'],
    vocab: ['続ける:つづける', '見つける:みつける', '受ける:うける', '申し込む:もうしこむ', '休憩する:きゅうけいする', '連休:れんきゅう', '作文:さくぶん', '発表:はっぴょう', '展覧会:てんらんかい', '結婚式:けっこんしき', '本社:ほんしゃ', '支店:してん', '教会:きょうかい', '大学院:だいがくいん', '動物園:どうぶつえん', '温泉:おんせん'],
    sentences: [
      { jp: 'ちょっと 休もう(やすもう)@休む:やすむ', id: 'Ayo istirahat sebentar.', g: 'bp_n4_026' },
      { jp: '週末(しゅうまつ) は {place} へ 行こう(いこう)@行く:いく と 思って(おもって)@思う:おもう います', id: 'Akhir pekan saya berniat pergi ke {place}.', g: 'bp_n4_174',
        s: { place: ['海(うみ)=laut', '温泉(おんせん)=pemandian air panas', '動物園(どうぶつえん)=kebun binatang'] } },
      { jp: '来年(らいねん) 日本(にほん) へ 留学する(りゅうがくする)@留学する:りゅうがくする つもり です', id: 'Tahun depan saya berencana belajar ke Jepang.', g: 'bp_n5_047' },
      { jp: '会議(かいぎ) は 3時(さんじ) に 終わる(おわる)@終わる:おわる 予定(よてい) です', id: 'Rapatnya dijadwalkan selesai jam 3.', g: 'bp_n4_182' },
    ],
  },
  {
    bab: 32, title: 'Saran & Perkiraan', titleJp: 'ほうがいい・でしょう・かもしれない', coverIcon: '予',
    summary: 'Vた/Vない ほうが いいです · 〜でしょう · 〜かもしれません',
    grammar: ['bp_n5_101', 'bp_n5_072', 'bp_n5_054', 'bp_n4_043'],
    vocab: ['運動する:うんどうする', '成功する:せいこうする', '失敗する:しっぱいする', '合格する:ごうかくする', '止む:やむ', '晴れる:はれる', '曇る:くもる', '続く:つづく', '冷やす:ひやす', '込む:こむ', '空く:すく', '無理:むり', '十分:じゅうぶん', '可笑しい:おかしい', '煩い:うるさい', '怪我:けが', '咳:せき', '空:そら', '太陽:たいよう', '星:ほし', '風:かぜ', '東:ひがし', '西:にし', '南:みなみ', '北:きた'],
    sentences: [
      { jp: '毎日(まいにち) 運動した(うんどうした)@運動する:うんどうする ほう が いい です', id: 'Sebaiknya berolahraga setiap hari.', g: 'bp_n5_101' },
      { jp: '熱(ねつ) が ある とき は、 お風呂(おふろ) に 入らない(はいらない)@入る:はいる ほう が いい です', id: 'Saat demam, sebaiknya jangan mandi berendam.', g: 'bp_n5_072' },
      { jp: '明日(あした) は {w} でしょう', id: 'Besok mungkin {w}.', g: 'bp_n5_054',
        s: { w: ['雨(あめ)_が_降る(ふる)@降る:ふる=akan hujan', '晴れる(はれる)@晴れる:はれる=akan cerah', '曇る(くもる)@曇る:くもる=akan berawan'] } },
      { jp: '約束(やくそく) の 時間(じかん) に 間に合わない(まにあわない)@間に合う:まにあう かもしれません', id: 'Mungkin saya tidak akan tepat waktu janjian.', g: 'bp_n4_043' },
    ],
  },
  {
    bab: 33, title: 'Perintah & Makna Kata', titleJp: '命令形・〜という意味', coverIcon: '命',
    summary: 'Bentuk perintah & larangan · X は Y という 意味です · 「…」と 言っていました/伝えて',
    grammar: ['bp_n4_171', 'bp_n4_120', 'bp_n4_116', 'bp_n4_097'],
    vocab: ['逃げる:にげる', '騒ぐ:さわぐ', '諦める:あきらめる', '投げる:なげる', '守る:まもる', '伝える:つたえる', '注意する:ちゅういする', '駄目:だめ', 'ルール', '使用:しよう', '規則:きそく', '意味:いみ'],
    sentences: [
      { jp: '早く(はやく) 逃げろ(にげろ)@逃げる:にげる', id: 'Cepat lari!', g: 'bp_n4_171' },
      { jp: 'この 漢字(かんじ) は 何(なん) と 読みます(よみます)@読む:よむ か', id: 'Kanji ini dibaca apa?', g: 'bp_n4_116' },
      { jp: 'あれ は 「止まれ」(「とまれ」) と いう 意味(いみ) です', id: 'Itu artinya "berhenti".', g: 'bp_n4_120' },
      { jp: '{name} さん に 30分(さんじゅっぷん) 遅れる(おくれる)@遅れる:おくれる と 伝えて(つたえて)@伝える:つたえる いただけません か', id: 'Bisakah Anda sampaikan kepada {name} bahwa saya terlambat 30 menit?', g: 'bp_n4_097', s: { name: NAMES } },
    ],
  },
  {
    bab: 34, title: 'Sesuai & Sesudah', titleJp: 'とおりに・あとで', coverIcon: '後',
    summary: 'Vた/N の とおりに · Vた/N の あとで · Vて/Vないで (cara melakukan)',
    grammar: ['bp_n4_022', 'bp_n4_015'],
    vocab: ['磨く:みがく', '組み立てる:くみたてる', '折る:おる', '気が付く:きがつく', '見つかる:みつかる', '質問する:しつもんする', '差す:さす', '城:しろ', '説明書:せつめいしょ', '図:ず', '線:せん', '矢印:やじるし', '黒:くろ', '白:しろ', '赤:あか', '青:あお', '醤油:しょうゆ', 'ソース', '昨夜:ゆうべ'],
    sentences: [
      { jp: 'わたし が 言った(いった)@言う:いう とおり に、 書いて(かいて)@書く:かく ください', id: 'Tolong tulis seperti yang saya katakan.', p: '〜とおりに' },
      { jp: '仕事(しごと) が 終わった(おわった)@終わる:おわる 後(あと) で、 飲み(のみ)@飲む:のむ に 行きます(いきます)@行く:いく', id: 'Setelah pekerjaan selesai, saya pergi minum.', g: 'bp_n4_022' },
      { jp: '食事(しょくじ) の 後(あと) で、 歯(は) を 磨きます(みがきます)@磨く:みがく', id: 'Setelah makan, saya menggosok gigi.', g: 'bp_n4_022' },
      { jp: '傘(かさ) を 持たないで(もたないで)@持つ:もつ 出かけました(でかけました)@出かける:でかける', id: 'Saya keluar tanpa membawa payung.', g: 'bp_n4_015' },
    ],
  },
  {
    bab: 35, title: 'Bentuk Pengandaian -Ba', titleJp: '条件形', coverIcon: '条',
    summary: 'V/adj 条件形 (〜ば)、〜 · N なら、〜 · 疑問詞 Vば いいですか',
    grammar: ['bp_n4_153', 'bp_n4_140'],
    vocab: ['咲く:さく', '変わる:かわる', '困る:こまる', '楽:らく', '正しい:ただしい', '珍しい:めずらしい', '向こう:むこう', '島:しま', '村:むら', '港:みなと', '近所:きんじょ', '屋上:おくじょう', '海外:かいがい', '山登り:やまのぼり', '歴史:れきし', '機会:きかい', '許可:きょか', '設備:せつび'],
    sentences: [
      { jp: 'ボタン を 押せば(おせば)@押す:おす、 窓(まど) が 開きます(あきます)@開く:あく', id: 'Kalau tombolnya ditekan, jendela terbuka.', g: 'bp_n4_153' },
      { jp: '{cond} 買います(かいます)@買う:かう', id: 'Kalau {cond}, saya beli.', g: 'bp_n4_153',
        s: { cond: ['安ければ(やすければ)、@安い:やすい=murah', 'お金(おかね)_が_あれば、=ada uang'] } },
      { jp: '温泉(おんせん) なら、 北海道(ほっかいどう) が いい です よ', id: 'Kalau soal onsen, Hokkaido bagus lho.', g: 'bp_n4_140' },
      { jp: 'どう すれば いい です か', id: 'Sebaiknya bagaimana?', g: 'bp_n4_153' },
    ],
  },
  {
    bab: 36, title: 'Supaya & Menjadi Bisa', titleJp: '〜ように', coverIcon: '努',
    summary: 'V辞書形/ない ように、〜 · V辞書形 ように なります · V辞書形/ない ように します',
    grammar: ['bp_n4_175', 'bp_n4_181', 'bp_n4_180'],
    vocab: ['貯金する:ちょきんする', '過ぎる:すぎる', '慣れる:なれる', '腐る:くさる', '剣道:けんどう', '柔道:じゅうどう', 'ラッシュ', '宇宙:うちゅう', '曲:きょく', '毎週:まいしゅう', '毎月:まいつき', '毎年:まいとし', 'やっと', 'かなり', '必ず:かならず', '絶対に:ぜったいに', '殆ど:ほとんど'],
    sentences: [
      { jp: '忘れない(わすれない)@忘れる:わすれる ように、 メモ して ください', id: 'Supaya tidak lupa, tolong dicatat.', g: 'bp_n4_175' },
      { jp: '日本語(にほんご) が {cap} ように なりました', id: 'Saya jadi bisa {cap} bahasa Jepang.', g: 'bp_n4_181',
        s: { cap: ['話せる(はなせる)@話す:はなす=berbicara', '読める(よめる)@読む:よむ=membaca', '書ける(かける)@書く:かく=menulis'] } },
      { jp: '毎日(まいにち) 野菜(やさい) を 食べる(たべる)@食べる:たべる ように して います', id: 'Saya berusaha makan sayur setiap hari.', g: 'bp_n4_180' },
      { jp: 'できる だけ 早く(はやく) 来る(くる)@来る:くる ように して ください', id: 'Tolong usahakan datang secepat mungkin.', g: 'bp_n4_180' },
    ],
  },
  {
    bab: 37, title: 'Kalimat Pasif', titleJp: '受身形', coverIcon: '受',
    summary: 'N1 は N2 に V受身形 · N(benda) が V受身形 · N から/で 作られます',
    grammar: ['bp_n4_187', 'bp_n4_044'],
    vocab: ['褒める:ほめる', '叱る:しかる', '誘う:さそう', '招待する:しょうたいする', '頼む:たのむ', '踏む:ふむ', '壊す:こわす', '汚す:よごす', '行う:おこなう', '輸出する:ゆしゅつする', '輸入する:ゆにゅうする', '翻訳する:ほんやくする', '発明する:はつめいする', '発見する:はっけんする', '米:こめ', '麦:むぎ', '石油:せきゆ', '原料:げんりょう', '泥棒:どろぼう', '警官:けいかん'],
    sentences: [
      { jp: 'わたし は {who} に {pv}', id: 'Saya {pv} oleh {who}.', g: 'bp_n4_187',
        s: { who: ['先生(せんせい)=guru', '母(はは)=ibu', '部長(ぶちょう)=manajer'], pv: ['褒められました(ほめられました)@褒める:ほめる=dipuji', '叱られました(しかられました)@叱る:しかる=dimarahi', '呼ばれました(よばれました)@呼ぶ:よぶ=dipanggil', '誘われました(さそわれました)@誘う:さそう=diajak'] } },
      { jp: 'わたし は 電車(でんしゃ) で 足(あし) を 踏まれました(ふまれました)@踏む:ふむ', id: 'Kaki saya diinjak orang di kereta.', g: 'bp_n4_187' },
      { jp: 'この お寺(おてら) は 600年前(ろっぴゃくねんまえ) に 建てられました(たてられました)@建てる:たてる', id: 'Kuil ini dibangun 600 tahun yang lalu.', g: 'bp_n4_187' },
      { jp: 'ビール は 麦(むぎ) から 造られます(つくられます)@作る:つくる', id: 'Bir dibuat dari gandum.', g: 'bp_n4_044' },
    ],
  },
  {
    bab: 38, title: 'Menominalkan Kata Kerja', titleJp: '〜の', coverIcon: '名',
    summary: 'V普通形 の は adj です · V の が 好き/上手 · V の を 忘れました · V の は N です',
    grammar: ['bp_n5_089', 'bp_n5_092', 'bp_n4_151'],
    vocab: ['育てる:そだてる', '運ぶ:はこぶ', '亡くなる:なくなる', '入院する:にゅういんする', '退院する:たいいんする', '付き合う:つきあう', '気持ち:きもち', '赤ちゃん:あかちゃん', '小学校:しょうがっこう', '中学校:ちゅうがっこう', '駅前:えきまえ', '海岸:かいがん', '工場:こうじょう', '指輪:ゆびわ', '電源:でんげん'],
    sentences: [
      { jp: '{act} の は 楽しい(たのしい) です', id: '{act} itu menyenangkan.', g: 'bp_n5_089',
        s: { act: ['絵(え)_を_描く(かく)@描く:かく=Menggambar', '一人(ひとり)_で_旅行する(りょこうする)@旅行する:りょこうする=Bepergian sendirian', '友達(ともだち)_と_話す(はなす)@話す:はなす=Mengobrol dengan teman'] } },
      { jp: 'わたし は 星(ほし) を 見る(みる)@見る:みる の が 好き(すき) です', id: 'Saya suka melihat bintang.', g: 'bp_n5_092' },
      { jp: '電気(でんき) を 消す(けす)@消す:けす の を 忘れました(わすれました)@忘れる:わすれる', id: 'Saya lupa mematikan lampu.', g: 'bp_n5_089' },
      { jp: 'わたし が 生まれた(うまれた)@生まれる:うまれる の は 北海道(ほっかいどう) の 小さな(ちいさな) 町(まち) です', id: 'Tempat saya lahir adalah sebuah kota kecil di Hokkaido.', g: 'bp_n4_151' },
    ],
  },
  {
    bab: 39, title: 'Sebab & Perasaan', titleJp: '〜て (原因)・ので', coverIcon: '因',
    summary: 'Vて/Vなくて/adj くて/N で (sebab perasaan) · N で (sebab) · 〜ので',
    grammar: ['bp_n4_093', 'bp_n5_094'],
    vocab: ['答える:こたえる', '倒れる:たおれる', '焼ける:やける', '通る:とおる', '死ぬ:しぬ', '吃驚する:びっくりする', '安心する:あんしんする', '喧嘩する:けんかする', '太る:ふとる', '痩せる:やせる', '複雑:ふくざつ', '邪魔:じゃま', '硬い:かたい', '柔らかい:やわらかい', '汚い:きたない', '嬉しい:うれしい', '悲しい:かなしい', '恥ずかしい:はずかしい', '地震:じしん', '台風:たいふう', '火事:かじ', '事故:じこ', '汗:あせ', 'タオル'],
    sentences: [
      { jp: 'ニュース を 聞いて(きいて)@聞く:きく、 びっくりしました@吃驚する:びっくりする', id: 'Saya terkejut mendengar berita itu.', g: 'bp_n4_093' },
      { jp: '{cause} で ビル が 倒れました(たおれました)@倒れる:たおれる', id: 'Gedung roboh karena {cause}.', g: 'bp_n4_093',
        s: { cause: ['地震(じしん)=gempa bumi', '台風(たいふう)=topan'] } },
      { jp: '用事(ようじ) が ある ので、 早く(はやく) 帰っても(かえっても)@帰る:かえる いい です か', id: 'Karena ada urusan, bolehkah saya pulang lebih awal?', g: 'bp_n5_094' },
      { jp: '話(はなし) が 複雑(ふくざつ) で、 よく わかりません@分かる:わかる', id: 'Ceritanya rumit, jadi saya kurang mengerti.', g: 'bp_n4_093' },
    ],
  },
  {
    bab: 40, title: 'Apakah & Mencoba', titleJp: '〜か・〜かどうか・〜てみる', coverIcon: '試',
    summary: '疑問詞 普通形 か、〜 · 普通形 か どうか、〜 · Vて みます · い-adj → 〜さ',
    grammar: ['bp_n4_047', 'bp_n4_039', 'bp_n4_110', 'bp_n4_058'],
    vocab: ['数える:かぞえる', '測る:はかる', '確かめる:たしかめる', '出発する:しゅっぱつする', '到着する:とうちゃくする', '酔う:よう', '相談する:そうだんする', '必要:ひつよう', '天気予報:てんきよほう', 'マラソン', 'コンテスト', '表:おもて', '裏:うら', '間違い:まちがい', '傷:きず', 'ズボン', '長さ:ながさ', '重さ:おもさ', '高さ:たかさ', '大きさ:おおきさ'],
    sentences: [
      { jp: '会議(かいぎ) が 何時(なんじ) に 終わる(おわる)@終わる:おわる か わかりません@分かる:わかる', id: 'Saya tidak tahu rapat selesai jam berapa.', g: 'bp_n4_047' },
      { jp: '忘れ物(わすれもの) が ない か どうか、 調べて(しらべて)@調べる:しらべる ください', id: 'Tolong periksa apakah ada barang yang tertinggal atau tidak.', g: 'bp_n4_039' },
      { jp: 'この {item} を {try} みても いい です か', id: 'Bolehkah saya mencoba {try} {item} ini?', g: 'bp_n4_110',
        s: { item: ['服(ふく)=baju', 'ズボン=celana', 'コート=mantel'], try: ['着て(きて)@着る:きる=memakai'] } },
      { jp: '富士山(ふじさん) の 高さ(たかさ) は どの くらい です か', id: 'Seberapa tinggi Gunung Fuji?', g: 'bp_n4_058' },
    ],
  },
  {
    bab: 41, title: 'Memberi-Menerima Sopan', titleJp: 'いただきます・くださいます・やります', coverIcon: '礼',
    summary: 'いただきます/くださいます/やります · Vて いただきます/くださいます/やります',
    grammar: ['bp_n5_112', 'bp_n4_103', 'bp_n4_113', 'bp_n4_114'],
    vocab: ['頂く:いただく', '下さる:くださる', 'やる', '上げる:あげる', '可愛い:かわいい', 'お祝い:おいわい', 'お年玉:おとしだま', '興味:きょうみ', '情報:じょうほう', '文法:ぶんぽう', '発音:はつおん', '猿:さる', '餌:えさ', 'おもちゃ', '絵本:えほん', 'ハンカチ', '靴下:くつした', '手袋:てぶくろ', '祖父:そふ', '祖母:そぼ', '孫:まご'],
    sentences: [
      { jp: 'わたし は 先生(せんせい) に {gift} を いただきました@頂く:いただく', id: 'Saya menerima {gift} dari guru.', g: 'bp_n5_112',
        s: { gift: ['本(ほん)=buku', '絵本(えほん)=buku bergambar', 'ハンカチ=sapu tangan'] } },
      { jp: '先生(せんせい) が 作文(さくぶん) の 間違い(まちがい) を 直して(なおして)@直す:なおす くださいました', id: 'Guru memperbaiki kesalahan karangan saya.', g: 'bp_n4_103' },
      { jp: 'わたし は 部長(ぶちょう) に 駅(えき) まで 送って(おくって)@送る:おくる いただきました', id: 'Saya diantar sampai stasiun oleh manajer.', g: 'bp_n4_113' },
      { jp: 'わたし は 息子(むすこ) に 絵本(えほん) を 読んで(よんで)@読む:よむ やりました', id: 'Saya membacakan buku bergambar untuk anak laki-laki saya.', g: 'bp_n4_114' },
    ],
  },
  {
    bab: 42, title: 'Tujuan & Kegunaan', titleJp: '〜ために・〜のに', coverIcon: '的',
    summary: 'V辞書形/N の ために、〜 · V辞書形 の に 使います/必要です/便利です',
    grammar: ['bp_n4_150'],
    vocab: ['包む:つつむ', '沸かす:わかす', '混ぜる:まぜる', '計算する:けいさんする', '並ぶ:ならぶ', '丈夫:じょうぶ', 'アパート', '弁護士:べんごし', '音楽家:おんがくか', '自然:しぜん', '教育:きょういく', '文化:ぶんか', '社会:しゃかい', '政治:せいじ', '法律:ほうりつ', '戦争:せんそう', '平和:へいわ', '目的:もくてき', '論文:ろんぶん', '楽しみ:たのしみ', 'ミキサー', '薬缶:やかん', '蓋:ふた', '缶詰:かんづめ', '材料:ざいりょう'],
    sentences: [
      { jp: '自分(じぶん) の 店(みせ) を 持つ(もつ)@持つ:もつ ため に、 貯金(ちょきん) して います', id: 'Saya menabung untuk memiliki toko sendiri.', p: '〜ために' },
      { jp: '健康(けんこう) の ため に、 毎朝(まいあさ) 走って(はしって)@走る:はしる います', id: 'Demi kesehatan, saya berlari setiap pagi.', p: '〜ために' },
      { jp: 'この はさみ は 花(はな) を 切る(きる)@切る:きる の に 使います(つかいます)@使う:つかう', id: 'Gunting ini dipakai untuk memotong bunga.', g: 'bp_n4_150' },
      { jp: 'この {tool} は {use} の に 便利(べんり) です', id: '{tool} ini praktis untuk {use}.', g: 'bp_n4_150',
        s: { tool: ['道具(どうぐ)=Alat', '鍋(なべ)=Panci'], use: ['料理(りょうり)_する=memasak', 'お湯(おゆ)_を_沸かす(わかす)@沸かす:わかす=merebus air'] } },
    ],
  },
  {
    bab: 43, title: 'Kelihatannya & Pergi Sebentar', titleJp: '〜そうです (様態)・〜てきます', coverIcon: '様',
    summary: 'Vます/adj そうです (kelihatannya) · Vて きます (pergi lalu kembali)',
    grammar: ['bp_n4_073', 'bp_n4_075', 'bp_n4_100'],
    vocab: ['増える:ふえる', '減る:へる', '上がる:あがる', '下がる:さがる', '落ちる:おちる', '無くなる:なくなる', '変:へん', '幸せ:しあわせ', '上手い:うまい', '不味い:まずい', 'つまらない', 'ガソリン', '火:ひ', 'パンフレット', '今にも:いまにも'],
    sentences: [
      { jp: '今にも(いまにも) 雨(あめ) が 降りそう(ふりそう)@降る:ふる です', id: 'Sepertinya sebentar lagi akan hujan.', g: 'bp_n4_073' },
      { jp: 'この {food} は {look} です', id: '{food} ini kelihatannya {look}.', g: 'bp_n4_073',
        s: { food: ['ケーキ=Kue', '料理(りょうり)=Masakan'], look: ['おいしそう@美味しい:おいしい=enak', '辛そう(からそう)@辛い:からい=pedas', '甘そう(あまそう)@甘い:あまい=manis'] } },
      { jp: 'ちょっと 切符(きっぷ) を 買って(かって)@買う:かう きます', id: 'Saya pergi beli tiket sebentar (lalu kembali).', g: 'bp_n4_100' },
      { jp: '{name} さん は うれしそう@嬉しい:うれしい な 顔(かお) を して います', id: 'Wajah {name} tampak senang.', g: 'bp_n4_075', s: { name: NAMES } },
    ],
  },
  {
    bab: 44, title: 'Terlalu, Mudah, Sulit', titleJp: '〜すぎる・〜やすい・〜にくい', coverIcon: '過',
    summary: 'Vます/adj すぎます · Vます やすい/にくい · adj く/に・N に します',
    grammar: ['bp_n5_032', 'bp_n4_009', 'bp_n4_007', 'bp_n4_145'],
    vocab: ['泣く:なく', '笑う:わらう', '眠る:ねむる', '乾く:かわく', '濡れる:ぬれる', '滑る:すべる', '起きる:おきる', '調節する:ちょうせつする', '安全:あんぜん', '危険:きけん', '濃い:こい', '薄い:うすい', '厚い:あつい', '太い:ふとい', '細い:ほそい', '空気:くうき', '涙:なみだ', '和食:わしょく', '洋食:ようしょく', 'おかず', '量:りょう', '洗濯物:せんたくもの'],
    sentences: [
      { jp: '昨日(きのう) は お酒(おさけ) を 飲みすぎました(のみすぎました)@飲む:のむ', id: 'Kemarin saya terlalu banyak minum sake.', g: 'bp_n5_032' },
      { jp: 'この ズボン は {too}', id: 'Celana ini terlalu {too}.', g: 'bp_n5_032',
        s: { too: ['長すぎます(ながすぎます)@長い:ながい=panjang', '短すぎます(みじかすぎます)@短い:みじかい=pendek', '大きすぎます(おおきすぎます)@大きい:おおきい=besar'] } },
      { jp: 'この ペン は 書きやすい(かきやすい)@書く:かく です', id: 'Pena ini mudah dipakai menulis.', g: 'bp_n4_009' },
      { jp: 'この 薬(くすり) は 飲みにくい(のみにくい)@飲む:のむ です', id: 'Obat ini sulit diminum.', g: 'bp_n4_007' },
      { jp: '音(おと) を 小さく(ちいさく)@小さい:ちいさい して ください', id: 'Tolong kecilkan suaranya.', g: 'bp_n4_145' },
    ],
  },
  {
    bab: 45, title: 'Jika Terjadi & Padahal', titleJp: '場合は・〜のに', coverIcon: '場',
    summary: 'V/adj/N の 場合は、〜 · 普通形 のに、〜 (padahal, kecewa)',
    grammar: ['bp_n4_155', 'bp_n4_149'],
    vocab: ['信じる:しんじる', 'キャンセルする', '知らせる:しらせる', '保証書:ほしょうしょ', '領収書:りょうしゅうしょ', 'キャンプ', '中止:ちゅうし', '点:てん', '梅:うめ', '急に:きゅうに', '無理に:むりに'],
    sentences: [
      { jp: '{case} の 場合(ばあい) は、 119番(ひゃくじゅうきゅうばん) に 電話(でんわ) して ください', id: 'Jika terjadi {case}, teleponlah 119.', g: 'bp_n4_155',
        s: { case: ['火事(かじ)=kebakaran', '事故(じこ)=kecelakaan'] } },
      { jp: '遅れる(おくれる)@遅れる:おくれる 場合(ばあい) は、 連絡(れんらく) して ください', id: 'Jika terlambat, tolong hubungi kami.', g: 'bp_n4_155' },
      { jp: '約束(やくそく) した のに、 彼(かれ) は 来ません(きません)@来る:くる でした', id: 'Padahal sudah berjanji, dia tidak datang.', g: 'bp_n4_149' },
      { jp: '日曜日(にちようび) な のに、 働かなければ(はたらかなければ)@働く:はたらく なりません', id: 'Padahal hari Minggu, saya harus bekerja.', g: 'bp_n4_149' },
    ],
  },
  {
    bab: 46, title: 'Tahap Waktu & Seharusnya', titleJp: 'ところ・ばかり・はず', coverIcon: '刻',
    summary: 'V辞書形/Vて いる/Vた ところです · Vた ばかりです · 〜はずです',
    grammar: ['bp_n4_186', 'bp_n4_098', 'bp_n4_086', 'bp_n4_087', 'bp_n4_158'],
    vocab: ['渡す:わたす', '帰って来る:かえってくる', '届く:とどく', '入学する:にゅうがくする', '卒業する:そつぎょうする', '焼く:やく', '留守:るす', '宅配便:たくはいびん', '原因:げんいん', '半年:はんとし', '丁度:ちょうど', 'たった今:たったいま'],
    sentences: [
      { jp: 'これから 昼ご飯(ひるごはん) を 食べる(たべる)@食べる:たべる ところ です', id: 'Saya baru akan makan siang.', g: 'bp_n4_186' },
      { jp: '今(いま) 原因(げんいん) を 調べて(しらべて)@調べる:しらべる いる ところ です', id: 'Sekarang penyebabnya sedang saya periksa.', g: 'bp_n4_098' },
      { jp: 'たった今(たったいま) 駅(えき) に 着いた(ついた)@着く:つく ところ です', id: 'Saya baru saja tiba di stasiun.', g: 'bp_n4_086' },
      { jp: '{name} さん は 先月(せんげつ) 日本(にほん) へ 来た(きた)@来る:くる ばかり です', id: '{name} baru bulan lalu datang ke Jepang.', g: 'bp_n4_087', s: { name: NAMES } },
      { jp: '荷物(にもつ) は 明日(あした) 届く(とどく)@届く:とどく はず です', id: 'Barangnya seharusnya sampai besok.', g: 'bp_n4_158' },
    ],
  },
  {
    bab: 47, title: 'Katanya & Sepertinya', titleJp: '〜そうです (伝聞)・〜ようです', coverIcon: '聞',
    summary: '普通形 そうです (kabar) · 〜によると · 普通形 ようです (dugaan) · 音/匂い が します',
    grammar: ['bp_n4_074', 'bp_n4_173', 'bp_n4_038'],
    vocab: ['集まる:あつまる', '別れる:わかれる', '長生きする:ながいきする', '酷い:ひどい', '怖い:こわい', '実験:じっけん', '人口:じんこう', '匂い:におい', '科学:かがく', '医学:いがく', '文学:ぶんがく', 'パトカー', '救急車:きゅうきゅうしゃ', '賛成:さんせい', '反対:はんたい', '男性:だんせい', '女性:じょせい'],
    sentences: [
      { jp: '天気予報(てんきよほう) に よる と、 明日(あした) は 寒く(さむく)@寒い:さむい なる そう です', id: 'Menurut prakiraan cuaca, besok katanya akan dingin.', g: 'bp_n4_074' },
      { jp: '{name} さん は 来月(らいげつ) 結婚する(けっこんする)@結婚する:けっこんする そう です', id: 'Katanya {name} akan menikah bulan depan.', g: 'bp_n4_074', s: { name: NAMES } },
      { jp: '隣(となり) の 部屋(へや) に だれ か いる よう です', id: 'Sepertinya ada seseorang di kamar sebelah.', g: 'bp_n4_173' },
      { jp: '変(へん) な {sense} が します ね', id: 'Ada {sense} aneh, ya.', g: 'bp_n4_038',
        s: { sense: ['音(おと)=suara', '匂い(におい)=bau', '味(あじ)=rasa'] } },
    ],
  },
  {
    bab: 48, title: 'Kalimat Kausatif', titleJp: '使役形', coverIcon: '使',
    summary: 'N1 は N2 を/に V使役形 (menyuruh/membiarkan) · V使役形て いただけませんか',
    grammar: ['bp_n4_070', 'bp_n4_060'],
    vocab: ['降ろす:おろす', '届ける:とどける', '世話をする:せわをする', '録音する:ろくおんする', '嫌:いや', '塾:じゅく', '生徒:せいと', 'ファイル', '自由に:じゆうに'],
    sentences: [
      { jp: '部長(ぶちょう) は 部下(ぶか) を 大阪(おおさか) へ 出張させました(しゅっちょうさせました)@出張する:しゅっちょうする', id: 'Manajer menyuruh bawahannya dinas ke Osaka.', g: 'bp_n4_070' },
      { jp: 'わたし は 息子(むすこ) に {chore}', id: 'Saya menyuruh anak laki-laki saya {chore}.', g: 'bp_n4_070',
        s: { chore: ['部屋(へや)_を_掃除させました(そうじさせました)@掃除する:そうじする=membersihkan kamar', '野菜(やさい)_を_食べさせました(たべさせました)@食べる:たべる=makan sayur', '塾(じゅく)_に_通わせました(かよわせました)@通う:かよう=ikut bimbel'] } },
      { jp: '子供(こども) に 好き(すき) な こと を させます', id: 'Saya membiarkan anak melakukan hal yang disukainya.', g: 'bp_n4_070' },
      { jp: 'しばらく ここ に 車(くるま) を 止めさせて(とめさせて)@止める:とめる いただけません か', id: 'Bolehkah saya memarkir mobil di sini sebentar?', g: 'bp_n4_060' },
    ],
  },
  {
    bab: 49, title: 'Bahasa Hormat (Sonkeigo)', titleJp: '尊敬語', coverIcon: '尊',
    summary: 'お Vます に なります · いらっしゃいます/召し上がります/なさいます · V(ら)れます',
    grammar: ['bp_n4_032', 'bp_n4_029', 'bp_n4_138'],
    vocab: ['利用する:りようする', '勤める:つとめる', '過ごす:すごす', 'いらっしゃる', '召し上がる:めしあがる', '仰る:おっしゃる', 'なさる', 'ご覧になる:ごらんになる', 'ご存じ:ごぞんじ', '挨拶:あいさつ', '旅館:りょかん', 'バス停:バスてい', '奥様:おくさま', '偶に:たまに'],
    sentences: [
      { jp: '社長(しゃちょう) は もう {hon} に なりました', id: 'Direktur sudah {hon}.', g: 'bp_n4_032',
        s: { hon: ['お帰り(おかえり)@帰る:かえる=pulang', 'お出かけ(おでかけ)@出かける:でかける=pergi keluar'] } },
      { jp: '先生(せんせい) は 今(いま) 会議室(かいぎしつ) に いらっしゃいます@いらっしゃる', id: 'Guru sekarang ada di ruang rapat.', g: 'bp_n4_029' },
      { jp: '何(なに) を 召し上がります(めしあがります)@召し上がる:めしあがる か', id: 'Anda mau makan apa?', g: 'bp_n4_029' },
      { jp: '部長(ぶちょう) は ゴルフ を なさいます@なさる か', id: 'Apakah Manajer bermain golf?', g: 'bp_n4_138' },
    ],
  },
  {
    bab: 50, title: 'Bahasa Merendah (Kenjougo)', titleJp: '謙譲語', coverIcon: '謙',
    summary: 'お Vます します · 参ります/申します/いたします/伺います · ございます',
    grammar: ['bp_n4_031', 'bp_n4_028', 'bp_n4_050'],
    vocab: ['参る:まいる', '申す:もうす', '致す:いたす', '拝見する:はいけんする', '存じる:ぞんじる', '伺う:うかがう', 'お目にかかる:おめにかかる', '用意する:よういする', '私:わたくし', 'ガイド', 'スケジュール', '再来週:さらいしゅう', '再来月:さらいげつ', '再来年:さらいねん'],
    sentences: [
      { jp: 'わたし が 荷物(にもつ) を お持ち(おもち)@持つ:もつ します', id: 'Biar saya yang membawakan barangnya.', g: 'bp_n4_031' },
      { jp: 'わたし は {name} と 申します(もうします)@申す:もうす', id: 'Nama saya {name}.', g: 'bp_n4_028', s: { name: NAMES } },
      { jp: '明日(あした) 3時(さんじ) に 伺います(うかがいます)@伺う:うかがう', id: 'Besok saya akan berkunjung jam 3.', g: 'bp_n4_028' },
      { jp: 'お手洗い(おてあらい) は あちら に ございます', id: 'Toilet ada di sebelah sana.', g: 'bp_n4_050' },
    ],
  },
];

export const MINNA_LESSONS: MinnaLesson[] = [...MINNA_LESSONS_I, ...MINNA_LESSONS_II];
