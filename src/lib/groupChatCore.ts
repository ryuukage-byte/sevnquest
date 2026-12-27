// Logika murni Grup Chat (tanpa React/Supabase) supaya bisa diuji. Server: supabase/migrations/20261227_group_chat.sql.

export const CHAT_MAX_LENGTH = 500;

export interface ChatInvite {
  kind: 'scrabble' | 'quiz';
  /** 'gone' = permainan dibatalkan. */
  status: 'waiting' | 'active' | 'finished' | 'gone';
  /** Kode gabung, hanya selama menunggu lawan. */
  code: string | null;
  /** Scrabble: nama lawan. */
  opponent: string | null;
  /** Cerdas Cermat: jumlah pemain di ruang. */
  players: number;
  /** Hanya terisi bila pemanggil ikut bermain. */
  gameId: string | null;
}

export interface ChatMessage {
  id: number;
  name: string;
  body: string;
  createdAt: string;
  mine: boolean;
  isAdmin: boolean;
  /** Hanya terisi untuk admin (dipakai untuk membisukan). */
  authorId: string | null;
  reply: { name: string; body: string } | null;
  invite: ChatInvite | null;
}

export interface ChatPage {
  messages: ChatMessage[];
  hasMore: boolean;
  isAdmin: boolean;
  mutedUntil: string | null;
  /** Jumlah pengguna yang disembunyikan pemanggil. */
  blocked: number;
}

export interface ChatReport {
  messageId: number;
  authorId: string;
  authorName: string;
  body: string;
  count: number;
  messageExists: boolean;
}

export interface ChatMute { userId: string; name: string; until: string }

type Row = Record<string, unknown>;
const obj = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {});
const arr = (v: unknown): Row[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function parseInvite(raw: unknown): ChatInvite | null {
  const r = obj(raw);
  if (r.kind !== 'scrabble' && r.kind !== 'quiz') return null;
  const status = r.status === 'waiting' || r.status === 'active' || r.status === 'finished' ? r.status : 'gone';
  return { kind: r.kind, status, code: str(r.code) || null, opponent: str(r.opponent) || null, players: Number(r.players) || 0, gameId: str(r.game_id) || null };
}

function parseMessage(r: Row): ChatMessage | null {
  const id = Number(r.id);
  if (!Number.isFinite(id) || id <= 0 || typeof r.body !== 'string') return null;
  const reply = obj(r.reply);
  return {
    id,
    name: str(r.name) || 'Pelajar',
    body: r.body,
    createdAt: str(r.created_at),
    mine: r.mine === true,
    isAdmin: r.is_admin === true,
    authorId: str(r.author_id) || null,
    reply: typeof reply.body === 'string' ? { name: str(reply.name) || 'Pelajar', body: reply.body } : null,
    invite: parseInvite(r.invite),
  };
}

export function parseChatPage(raw: unknown): ChatPage {
  const r = obj(raw);
  return {
    messages: arr(r.messages).map(parseMessage).filter((m): m is ChatMessage => m !== null),
    hasMore: r.has_more === true,
    isAdmin: r.is_admin === true,
    mutedUntil: str(r.muted_until) || null,
    blocked: Math.max(0, Number(r.blocked) || 0),
  };
}

export function parseChatOverview(raw: unknown): { reports: ChatReport[]; mutes: ChatMute[] } {
  const r = obj(raw);
  return {
    reports: arr(r.reports).map(x => ({
      messageId: Number(x.message_id), authorId: str(x.author_id), authorName: str(x.author_name) || 'Pelajar',
      body: str(x.body), count: Number(x.count) || 1, messageExists: x.message_exists === true,
    })),
    mutes: arr(r.mutes).map(x => ({ userId: str(x.user_id), name: str(x.name) || 'Pelajar', until: str(x.until) })),
  };
}

export interface ChatFeed { messages: ChatMessage[]; hasMore: boolean }

/**
 * Gabungkan jendela terbaru dari server ke daftar yang sudah tampil. Dalam rentang jendela, server yang benar
 * (pesan yang dihapus ikut hilang); pesan lebih lama yang sudah dimuat dipertahankan. Bila tidak ada pesan yang
 * sama (tertinggal lebih dari satu halaman), daftar lama dibuang supaya tidak ada celah tersembunyi.
 */
export function mergeLatest(prev: ChatFeed, page: Pick<ChatPage, 'messages' | 'hasMore'>): ChatFeed {
  const first = page.messages[0];
  if (!first || !page.hasMore) return { messages: page.messages, hasMore: page.hasMore };
  const older = prev.messages.filter(m => m.id < first.id);
  const overlaps = prev.messages.some(m => m.id >= first.id && page.messages.some(n => n.id === m.id));
  if (!older.length || !overlaps) return { messages: page.messages, hasMore: page.hasMore };
  return { messages: [...older, ...page.messages], hasMore: prev.hasMore };
}

/** Tambahkan halaman lama di depan. */
export function prependOlder(prev: ChatFeed, page: Pick<ChatPage, 'messages' | 'hasMore'>): ChatFeed {
  const first = prev.messages[0]?.id ?? Infinity;
  return { messages: [...page.messages.filter(m => m.id < first), ...prev.messages], hasMore: page.hasMore };
}

const ERROR_TEXT: Record<string, string> = {
  not_authenticated: 'Masuk dulu untuk memakai Grup Chat.',
  premium_required: 'Grup Chat khusus akun Premium (akses Full).',
  empty: 'Tulis pesan dulu.',
  too_long: `Pesan maksimal ${CHAT_MAX_LENGTH} karakter.`,
  too_fast: 'Terlalu cepat. Tunggu sebentar lalu coba lagi.',
  muted: 'Kamu sedang dibisukan admin, jadi belum bisa mengirim pesan.',
  not_found: 'Pesan itu sudah tidak ada.',
  is_admin: 'Tindakan ini tidak berlaku untuk admin.',
  forbidden: 'Khusus admin.',
  invite_closed: 'Permainan itu sudah tidak menunggu lawan.',
  invite_recent: 'Ajakan untuk permainan ini baru saja dikirim. Tunggu 2 menit untuk mengajak lagi.',
};

export function chatErrorText(err: { code?: string; message?: string } | null | undefined): string {
  const msg = err?.message || '';
  const code = /premium_required/.test(msg) ? 'premium_required' : /chat:([a-z_]+)/.exec(msg)?.[1];
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  if (err?.code === 'PGRST202' || /schema cache|does not exist/i.test(msg)) return 'Grup Chat belum aktif di server. Coba lagi nanti.';
  if (/failed to fetch|network|timeout|abort/i.test(msg)) return 'Koneksi bermasalah. Coba lagi sebentar.';
  return 'Terjadi kesalahan. Coba lagi.';
}

/** Kunci hari lokal, untuk pemisah tanggal. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function dayLabel(iso: string, now = new Date()): string {
  const key = dayKey(iso);
  if (!key) return '';
  if (key === dayKey(now.toISOString())) return 'Hari ini';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key === dayKey(y.toISOString())) return 'Kemarin';
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function timeLabel(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}
