import test from 'node:test';
import assert from 'node:assert/strict';
import { DuelistKingdomProvider, BackendError } from '../public/duelist-kingdom-provider.js';
import { forwardDuelistKingdom, DUELIST_KINGDOM_ORIGIN } from '../lib/duelist-kingdom-proxy.mjs';

const ok = data => Response.json({ data });
const user = { id: 'user-1', name: 'Ana', role: 'ORGANIZER', storeId: 'store-1' };
const auth = token => ok({ accessToken: token, user });
const request = (path, { method = 'GET', body, headers = {} } = {}) => new Request(`https://avalon.example/api/duelist-kingdom${path}`, {
  method, headers: { 'oai-authenticated-user-id': 'site-owner', ...headers }, body,
});

test('proxy preserva paginação e campos do ranking, com destino fixo e headers mínimos', async () => {
  const payload = { data: [], meta: { page: 2, pageSize: 20, total: 30 }, month: '2026-12', me: null };
  const response = await forwardDuelistKingdom(request('/rankings/games/id?page=2', {
    headers: { Authorization: 'Bearer jwt', Cookie: 'site=private', 'x-admin-key': 'not-forwarded' },
  }), { fetchImpl: async (url, options) => {
    assert.equal(url, `${DUELIST_KINGDOM_ORIGIN}/rankings/games/id?page=2`);
    assert.equal(options.headers.get('authorization'), 'Bearer jwt');
    assert.equal(options.headers.get('cookie'), null);
    assert.equal(options.headers.get('x-admin-key'), null);
    assert.equal(options.headers.get('oai-authenticated-user-id'), null);
    assert.equal(options.redirect, 'manual');
    return Response.json(payload);
  } });
  assert.deepEqual(await response.json(), payload);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
test('proxy exige identidade do Avalon antes de acessar o servidor', async () => {
  const result = await forwardDuelistKingdom(new Request('https://avalon.example/api/duelist-kingdom/health'), {
    fetchImpl: () => { throw Error('não deveria chamar'); },
  });
  assert.equal(result.status, 401);
});
test('proxy recusa rotas inexistentes, convite administrativo e caminhos codificados', async () => {
  for (const [path, method] of [['/api/sync', 'GET'], ['/auth/organizer-invites', 'POST'], ['/tournaments/a%2Fb', 'GET'], ['/health', 'DELETE']]) {
    const result = await forwardDuelistKingdom(request(path, { method }), {
      fetchImpl: () => { throw Error('não deveria chamar'); },
    });
    assert.equal(result.status, 404, path);
  }
});
test('proxy não executa escrita de outra origem', async () => {
  const result = await forwardDuelistKingdom(request('/auth/login', { method: 'POST', headers: { Origin: 'https://outro.example' } }), {
    fetchImpl: () => { throw Error('não deveria chamar'); },
  });
  assert.equal(result.status, 403);
});
test('proxy preserva erros 422 e Retry-After de 429', async () => {
  for (const status of [422, 429]) {
    const payload = { message: 'Regra recusada', code: status === 422 ? 'PROFILE_INCOMPLETE' : 'RATE_LIMITED' };
    const result = await forwardDuelistKingdom(request('/me'), {
      fetchImpl: async () => Response.json(payload, { status, headers: { 'Retry-After': '60' } }),
    });
    assert.equal(result.status, status);
    assert.deepEqual(await result.json(), payload);
    assert.equal(result.headers.get('retry-after'), '60');
  }
});
test('proxy preserva DELETE 200 com data null sem repetir chamada', async () => {
  let calls = 0;
  const result = await forwardDuelistKingdom(request('/tournaments/id/players/me', { method: 'DELETE' }), {
    fetchImpl: async () => { calls++; return ok(null); },
  });
  assert.equal(calls, 1);
  assert.deepEqual(await result.json(), { data: null });
});
test('proxy transforma resposta não JSON e falha de rede em 502', async () => {
  for (const fetchImpl of [async () => new Response('<html>erro</html>'), async () => { throw Error('network'); }]) {
    const result = await forwardDuelistKingdom(request('/health'), { fetchImpl });
    assert.equal(result.status, 502);
    assert.equal((await result.json()).code, 'EXTERNAL_ERROR');
  }
});
test('proxy recusa redirecionamento sem seguir nem enviar credenciais a outro destino', async () => {
  let calls = 0;
  const result = await forwardDuelistKingdom(request('/me', { headers: { Authorization: 'Bearer jwt' } }), {
    fetchImpl: async (_url, options) => {
      calls++;
      assert.equal(options.redirect, 'manual');
      return new Response(null, { status: 302, headers: { Location: 'https://other.example' } });
    },
  });
  assert.equal(result.status, 502);
  assert.equal(calls, 1);
});
test('proxy timeout não repete a operação', async () => {
  let calls = 0;
  const result = await forwardDuelistKingdom(request('/health'), {
    timeoutMs: 5,
    fetchImpl: async (_url, { signal }) => {
      calls++;
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('abort')), { once: true }));
    },
  });
  assert.equal(result.status, 504);
  assert.equal((await result.json()).code, 'TIMEOUT');
  assert.equal(calls, 1);
});
test('provider preserva todos os campos de ranking e codifica query sem valores ausentes', async () => {
  const payload = { data: [], meta: { page: 1 }, me: { position: 99 }, month: '2026-12' };
  const api = new DuelistKingdomProvider({ fetchImpl: async (url, options) => {
    assert.equal(url, '/api/duelist-kingdom/players?search=Ana+%26+Bia&active=false');
    assert.equal(options.cache, 'no-store');
    return Response.json(payload);
  } });
  assert.deepEqual(await api.listPlayers({ search: 'Ana & Bia', active: false, page: undefined }), payload);
});
test('provider anexa JWT somente nas chamadas autenticadas', async () => {
  const calls = [];
  const api = new DuelistKingdomProvider({ fetchImpl: async (url, options) => {
    calls.push({ url, ...options });
    return url.endsWith('/auth/login') ? auth('jwt') : ok(null);
  } });
  await api.login('ana@example.com', 'password');
  await api.getMe();
  await api.health();
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(calls[1].headers.Authorization, 'Bearer jwt');
  assert.equal(calls[2].headers.Authorization, undefined);
  assert.equal(api.user.name, 'Ana');
});
test('provider 403 com code UNAUTHORIZED mantém sessão; 401 autenticado limpa', async () => {
  let status = 403;
  const api = new DuelistKingdomProvider({ fetchImpl: async url => url.endsWith('/auth/login')
    ? auth('jwt') : Response.json({ message: 'Recusado', code: 'UNAUTHORIZED' }, { status }) });
  await api.login('a', 'b');
  await assert.rejects(api.getMe(), error => error instanceof BackendError && error.status === 403);
  assert.equal(api.authenticated, true);
  status = 401;
  await assert.rejects(api.getMe(), { status: 401 });
  assert.equal(api.authenticated, false);
});
test('401 de login anônimo não apaga uma sessão conectada', async () => {
  let denied = false;
  const api = new DuelistKingdomProvider({ fetchImpl: async () => denied
    ? Response.json({ message: 'Senha inválida', code: 'INVALID_CREDENTIALS' }, { status: 401 }) : auth('jwt') });
  await api.login('a', 'b');
  denied = true;
  await assert.rejects(api.login('a', 'c'), { status: 401 });
  assert.equal(api.authenticated, true);
});
test('401 de requisição antiga não encerra nova sessão', async () => {
  let finish;
  let token = 'old';
  const api = new DuelistKingdomProvider({ fetchImpl: async url => url.endsWith('/auth/login')
    ? auth(token) : new Promise(resolve => { finish = resolve; }) });
  await api.login('a', 'b');
  const pending = api.getMe();
  token = 'new';
  await api.login('a', 'c');
  finish(Response.json({ message: 'Expirado', code: 'TOKEN_INVALID' }, { status: 401 }));
  await assert.rejects(pending, { status: 401 });
  assert.equal(api.authenticated, true);
});
test('logout durante login pendente não reconecta usuário', async () => {
  let finish;
  const api = new DuelistKingdomProvider({ fetchImpl: () => new Promise(resolve => { finish = resolve; }) });
  const pending = api.login('a', 'b');
  api.logout();
  finish(auth('jwt'));
  await pending;
  assert.equal(api.authenticated, false);
});
test('restaura sessão validando /me e normaliza o perfil para AuthUser', async () => {
  const values = new Map([['avalon.duelist-kingdom.session.v1', 'saved-jwt']]);
  const api = new DuelistKingdomProvider({
    storage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer saved-jwt');
      return ok({ ...user, store: { id: 'store-1', name: 'Loja' }, player: null });
    },
  });
  await api.restoreSession();
  assert.equal(api.user.storeName, 'Loja');
  assert.equal(api.user.playerId, null);
  api.logout();
  assert.equal(values.size, 0);
});
test('troca o token após atualizar perfil', async () => {
  let calls = 0;
  const api = new DuelistKingdomProvider({ fetchImpl: async (_url, options) => {
    calls++;
    if (calls === 1) return auth('old');
    if (calls === 2) return ok({ profile: { id: 'p', name: 'Novo nome' }, accessToken: 'new' });
    assert.equal(options.headers.Authorization, 'Bearer new');
    return ok(null);
  } });
  await api.login('a', 'b');
  await api.updateProfile({ name: 'Novo nome' });
  await api.getMe();
  assert.equal(api.user.name, 'Novo nome');
});
test('provider rejeita URL externa e preserva status/code/retryAfter', async () => {
  const api = new DuelistKingdomProvider({ fetchImpl: async () => Response.json({ message: 'Aguarde', code: 'RATE_LIMITED' }, {
    status: 429, headers: { 'Retry-After': '60' },
  }) });
  await assert.rejects(api.request('https://other.example'), TypeError);
  await assert.rejects(api.getMe(), { status: 429, code: 'RATE_LIMITED', retryAfter: '60' });
});
