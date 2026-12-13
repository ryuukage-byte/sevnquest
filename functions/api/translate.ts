// Cloudflare Pages Function: POST /api/translate (logika sama dengan api/translate.ts di Vercel).
import { handleTranslate, rateLimited } from '../../api/translate';
import { checkAccess, type GateEnv } from '../../api/_entitlement';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export const onRequest = async ({ request, env }: { request: Request; env: GateEnv }) => {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (rateLimited(request.headers.get('CF-Connecting-IP') || 'unknown')) return json(429, { error: 'rate_limited' });
  const gate = await checkAccess(request.headers.get('Authorization'), 'immersion', env || {});
  if (!gate.ok) return json(gate.status, { error: gate.error });
  const body = await request.json().catch(() => null);
  const out = await handleTranslate(body);
  return json(out.status, out.body);
};
