export const DUELIST_KINGDOM_ORIGIN = 'https://duelist-kingdom-back.onrender.com';
export const DUELIST_KINGDOM_PREFIX = '/api/duelist-kingdom';

// Recursos existentes no backend. O convite administrativo não é exposto pelo site.
const resource = '[^/]+';
const routes = [
  ['GET', '/health'], ['GET', '/me'], ['PATCH', '/me/profile'],
  ['GET', '/me/tournament'], ['GET', '/me/matches'],
  ['POST', '/auth/login'], ['POST', '/auth/google'],
  ['POST', '/auth/register/organizer'], ['POST', '/auth/organizer-invites/validate'],
  ['GET', '/games'], ['GET', `/games/${resource}/rulesets`],
  ...['stores', 'tournament-types', 'players', 'tournaments'].flatMap(name =>
    [['GET', `/${name}`], ['POST', `/${name}`]]),
  ['GET', `/tournaments/${resource}`],
  ['POST', `/tournaments/${resource}/(?:close-registration|reopen-registration|start|top-cut|finish|cancel)`],
  ['GET', `/tournaments/${resource}/players`], ['POST', `/tournaments/${resource}/players`],
  ['POST', `/tournaments/${resource}/players/me`],
  ['DELETE', `/tournaments/${resource}/players/${resource}`],
  ['POST', `/tournaments/${resource}/players/${resource}/(?:check-in|drop|reentry)`],
  ['GET', `/tournaments/${resource}/rounds`], ['POST', `/tournaments/${resource}/rounds`],
  ['GET', `/tournaments/${resource}/rounds/${resource}`],
  ['DELETE', `/tournaments/${resource}/rounds/${resource}`],
  ['POST', `/tournaments/${resource}/rounds/${resource}/(?:publish|unpublish|start|finish)`],
  ['PUT', `/tournaments/${resource}/rounds/${resource}/tables`],
  ['PUT', `/tournaments/${resource}/rounds/${resource}/tables/${resource}/result`],
  ['POST', `/tournaments/${resource}/rounds/${resource}/tables/${resource}/(?:report|contest|clear-contest)`],
  ['GET', `/tournaments/${resource}/standings`],
  ['GET', '/rankings'], ['GET', `/rankings/games/${resource}`],
].map(([method, pattern]) => [method, new RegExp(`^${pattern}$`)]);

const jsonError = (message, code, status) => Response.json({ message, code }, {
  status, headers: { 'Cache-Control': 'no-store' },
});

export async function forwardDuelistKingdom(request, { fetchImpl = fetch, timeoutMs = 75_000 } = {}) {
  if (!request.headers.get('oai-authenticated-user-id')) {
    return jsonError('Entre no Avalon para acessar a conexão.', 'UNAUTHORIZED', 401);
  }
  const incoming = new URL(request.url);
  const route = incoming.pathname.slice(DUELIST_KINGDOM_PREFIX.length);
  // Destino fixo e caminho simples: sem URLs externas, barras codificadas ou dot-segments.
  if (!incoming.pathname.startsWith(`${DUELIST_KINGDOM_PREFIX}/`) ||
      /[%\\]/.test(route) || route.split('/').some(part => part === '.' || part === '..') ||
      !routes.some(([method, pattern]) => method === request.method && pattern.test(route))) {
    return jsonError('Rota do backend não disponível.', 'NOT_FOUND', 404);
  }
  const isRead = request.method === 'GET';
  const origin = request.headers.get('origin');
  if (!isRead && origin && origin !== incoming.origin) {
    return jsonError('Origem da solicitação não permitida.', 'FORBIDDEN_RESOURCE', 403);
  }
  const headers = new Headers({ Accept: 'application/json' });
  const authorization = request.headers.get('authorization');
  if (authorization) headers.set('Authorization', authorization);
  let body;
  if (!isRead) {
    const type = request.headers.get('content-type');
    if (type && type.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return jsonError('Envie os dados em JSON.', 'VALIDATION_ERROR', 415);
    }
    if (Number(request.headers.get('content-length')) > 1_000_000) {
      return jsonError('Solicitação muito grande.', 'VALIDATION_ERROR', 413);
    }
    body = await request.text();
    if (new TextEncoder().encode(body).byteLength > 1_000_000) {
      return jsonError('Solicitação muito grande.', 'VALIDATION_ERROR', 413);
    }
    if (body) headers.set('Content-Type', 'application/json');
  }
  const controller = new AbortController();
  const abort = () => controller.abort(request.signal.reason);
  request.signal.addEventListener('abort', abort, { once: true });
  if (request.signal.aborted) abort();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const upstream = await fetchImpl(`${DUELIST_KINGDOM_ORIGIN}${route}${incoming.search}`, {
      method: request.method, headers, body: body || undefined,
      // Workers anteriores a fetch_redirect_error suportam follow/manual.
      // Manual + rejeição explícita evita seguir 3xx com o JWT da conta.
      signal: controller.signal, redirect: 'manual', cache: 'no-store',
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      return jsonError('O servidor tentou redirecionar a solicitação.', 'EXTERNAL_ERROR', 502);
    }
    const text = await upstream.text();
    let data;
    try { data = JSON.parse(text); } catch {
      return jsonError('O servidor retornou uma resposta inválida.', 'EXTERNAL_ERROR', 502);
    }
    const result = Response.json(data, {
      status: upstream.status, headers: { 'Cache-Control': 'no-store' },
    });
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) result.headers.set('Retry-After', retryAfter);
    return result;
  } catch {
    return jsonError(
      timedOut ? 'O servidor demorou a responder. Consulte o estado antes de repetir uma operação.' : 'Não foi possível conectar ao servidor.',
      timedOut ? 'TIMEOUT' : 'EXTERNAL_ERROR', timedOut ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', abort);
  }
}
