// Cloudflare Pages Function: GET /api/lyrics (logika sama dengan api/lyrics.ts di Vercel).
import { LyricsError, getLyrics, lyricsErrorStatus } from '../../api/lyrics';
import { checkAccess, type GateEnv } from '../../api/_entitlement';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export const onRequest = async ({ request, env }: { request: Request; env: GateEnv }) => {
  if (request.method !== 'GET') return json(405, { error: 'method_not_allowed' });
  // Imersi YouTube hanya untuk paket Full/Lifetime (PRD 6.4), sama dengan /api/captions.
  const gate = await checkAccess(request.headers.get('Authorization'), 'immersion', env || {});
  if (!gate.ok) return json(gate.status, { error: gate.error });
  try {
    return json(200, await getLyrics(new URL(request.url).searchParams));
  } catch (err) {
    if (err instanceof LyricsError) return json(lyricsErrorStatus(err), { error: err.code, query: err.query });
    return json(500, { error: 'internal' });
  }
};
