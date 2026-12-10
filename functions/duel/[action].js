import { handleDuel } from '../../server/duel.mjs';

export async function onRequest({ request, env }) {
  try {
    return await handleDuel(request, env.DUEL_DB);
  } catch {
    return Response.json({ error: 'SERVICE_UNAVAILABLE' }, {
      status: 503,
      headers: { 'cache-control': 'no-store' },
    });
  }
}
