import { env } from 'cloudflare:workers';
import { hostedAuth } from './avalon-auth.mjs';
import { avalonApi } from './avalon-api.mjs';
export async function handle(request) {
  try {
    return await avalonApi(
      { db: env.DB, auth: hostedAuth(env), bucket: env.BUCKET },
      request,
    );
  } catch {
    return Response.json(
      { error: 'A conta Avalon ainda não foi configurada neste servidor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
