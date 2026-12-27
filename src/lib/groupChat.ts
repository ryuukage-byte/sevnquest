// Akses server Grup Chat (RPC di supabase/migrations/20261227_group_chat.sql). Server memeriksa akses Premium di tiap panggilan.
import { supabase } from './supabase';
import { chatErrorText, parseChatOverview, parseChatPage, type ChatPage } from './groupChatCore';

async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  let res: { data: unknown; error: { code?: string; message?: string } | null };
  try {
    res = await supabase.rpc(fn, args);
  } catch (e) {
    throw new Error(chatErrorText(e as Error));
  }
  if (res.error) throw new Error(chatErrorText(res.error));
  return res.data;
}

export const fetchChat = async (before: number | null = null): Promise<ChatPage> => parseChatPage(await rpc('chat_fetch', { p_before: before }));
export const sendChat = (body: string, name: string, replyTo: number | null) =>
  rpc('chat_send', { p_body: body, p_name: name, p_reply_to: replyTo });
/** Kirim kartu ajakan untuk permainan Scrabble yang masih menunggu lawan. */
export const inviteToChat = (gameId: string, name: string) => rpc('chat_invite', { p_game: gameId, p_name: name });
/** Kirim kartu ajakan untuk ruang Cerdas Cermat Kotoba yang masih menunggu pemain. */
export const inviteQuizToChat = (roomId: string, name: string) => rpc('chat_invite_quiz', { p_room: roomId, p_name: name });
export const deleteChat = (id: number) => rpc('chat_delete', { p_id: id });
export const reportChat = (id: number) => rpc('chat_report', { p_id: id });
export const blockChatAuthor = (id: number) => rpc('chat_block', { p_id: id });
export const unblockAllChat = () => rpc('chat_unblock_all');

export const fetchChatOverview = async () => parseChatOverview(await rpc('chat_admin_overview'));
export const resolveChatReport = (messageId: number) => rpc('chat_admin_resolve', { p_message: messageId });
/** hours 0 = buka bisuan. */
export const muteChatUser = (userId: string, name: string, hours: number) =>
  rpc('chat_admin_mute', { p_user: userId, p_name: name, p_hours: hours });

/** Angka lencana ubin; 0 bila gagal (offline / migrasi belum diterapkan). */
export async function fetchChatBadge(): Promise<number> {
  try {
    const r = (await rpc('chat_status')) as { unread?: number; reports?: number } | null;
    return (Number(r?.unread) || 0) + (Number(r?.reports) || 0);
  } catch {
    return 0;
  }
}

/** Denyut Realtime (tanpa isi pesan). Bisa tidak tersedia, jadi pemanggil juga polling. */
export function subscribeChat(onChange: () => void): () => void {
  try {
    const channel = supabase
      .channel('group-chat')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_pulse' }, () => onChange())
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch { /* abaikan */ } };
  } catch {
    return () => {};
  }
}
