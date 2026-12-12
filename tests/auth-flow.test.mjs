import test from 'node:test';
import assert from 'node:assert/strict';
import { OrganizerRegistration, FormError, registrationPayload, retryDelay } from '../public/auth-flow.js';
import { DuelistKingdomProvider } from '../public/duelist-kingdom-provider.js';
import { publicAuthConfig } from '../lib/auth-config.mjs';

const valid = () => ({ data: { valid: true, expiresAt: new Date(Date.now() + 86_400_000).toISOString() } });
const form = { name: ' Ana Silva ', storeName: ' Loja Avalon ', email: ' ANA@EXAMPLE.COM ', password: 'SenhaForte!23', passwordConfirmation: 'SenhaForte!23' };

test('cadastro exige convite validado antes de enviar dados', async () => {
  let called = false;
  const flow = new OrganizerRegistration({ registerOrganizer: () => { called = true; } });
  await assert.rejects(flow.register(form), error => error instanceof FormError && Boolean(error.fields.inviteToken));
  assert.equal(called, false);
});
test('convite válido permite cadastro, normaliza campos e é descartado após sucesso', async () => {
  let received;
  const flow = new OrganizerRegistration({
    validateInvite: async token => { assert.equal(token, 'invite'); return valid(); },
    registerOrganizer: async body => { received = body; return { data: { accessToken: 'jwt' } }; },
  });
  await flow.validateInvite(' invite ');
  const result = await flow.register(form);
  assert.equal(result.data.accessToken, 'jwt');
  assert.deepEqual(received, { ...form, name: 'Ana Silva', storeName: 'Loja Avalon', email: 'ana@example.com', inviteToken: 'invite' });
  assert.equal(flow.invite, null);
});
test('trocar código enquanto valida invalida a resposta atrasada', async () => {
  let resolve;
  const flow = new OrganizerRegistration({ validateInvite: () => new Promise(done => { resolve = done; }) });
  const pending = flow.validateInvite('old');
  flow.clearInvite();
  resolve(valid());
  assert.equal(await pending, null);
  assert.equal(flow.invite, null);
});
test('uma segunda validação mantém somente o convite mais recente', async () => {
  let resolveOld;
  const flow = new OrganizerRegistration({ validateInvite: token => token === 'old'
    ? new Promise(done => { resolveOld = done; }) : Promise.resolve(valid()) });
  const pending = flow.validateInvite('old');
  await flow.validateInvite('new');
  resolveOld(valid());
  await pending;
  assert.equal(flow.invite.token, 'new');
});
test('convites expirados ou incompatíveis não liberam cadastro', async () => {
  for (const data of [{ valid: false }, { valid: true, expiresAt: 'invalid' }, { valid: true, expiresAt: '2000-01-01T00:00:00Z' }]) {
    const flow = new OrganizerRegistration({ validateInvite: async () => ({ data }) });
    await assert.rejects(flow.validateInvite('invite'), FormError);
    assert.equal(flow.invite, null);
  }
});
test('convite que expira entre validação e cadastro não é enviado', async () => {
  const now = Date.now;
  const start = now();
  const flow = new OrganizerRegistration({ validateInvite: async () => ({ data: { valid: true, expiresAt: new Date(start + 1000).toISOString() } }) });
  await flow.validateInvite('invite');
  try {
    Date.now = () => start + 2000;
    await assert.rejects(flow.register(form), FormError);
    assert.equal(flow.invite, null);
  } finally { Date.now = now; }
});
test('INVITE_USED limpa convite; conflito de e-mail conserva convite para correção', async () => {
  for (const code of ['INVITE_USED', 'INVITE_INVALID', 'CONFLICT']) {
    const flow = new OrganizerRegistration({ validateInvite: async () => valid(), registerOrganizer: async () => { throw Object.assign(Error(code), { code }); } });
    await flow.validateInvite('invite');
    await assert.rejects(flow.register(form), { code });
    assert.equal(flow.invite !== null, code === 'CONFLICT');
  }
});
test('senhas fracas, confirmação diferente e nomes vazios são recusados antes da API', () => {
  for (const password of ['short', 'semmaiuscula!23', 'SEM_MINUSCULA!23', 'SemNumero!xx', 'SemSimbolo123']) {
    assert.throws(() => registrationPayload({ ...form, password, passwordConfirmation: password }, 'invite'), error => Boolean(error.fields.password));
  }
  assert.throws(() => registrationPayload({ ...form, passwordConfirmation: 'outra' }, 'invite'), error => Boolean(error.fields.passwordConfirmation));
  assert.throws(() => registrationPayload({ ...form, name: '  ', storeName: ' ' }, 'invite'), error => Boolean(error.fields.name && error.fields.storeName));
  assert.throws(() => registrationPayload({ ...form, email: 'invalid' }, 'invite'), error => Boolean(error.fields.email));
});
test('Retry-After aceita segundos, data HTTP e fallback sem repetição automática', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  assert.equal(retryDelay('40', now), 40);
  assert.equal(retryDelay('Tue, 08 Dec 2026 12:01:30 GMT', now), 90);
  assert.equal(retryDelay(null, now), 60);
  assert.equal(retryDelay('9999', now), 300);
});
test('configuração pública permite apenas client ID e exige acesso ao Avalon', async () => {
  const guest = publicAuthConfig(new Request('https://avalon.example/api/auth-config'), { GOOGLE_CLIENT_ID: 'client.apps.googleusercontent.com' });
  assert.equal(guest.status, 401);
  const request = new Request('https://avalon.example/api/auth-config', { headers: { 'oai-authenticated-user-id': 'owner' } });
  const response = publicAuthConfig(request, { GOOGLE_CLIENT_ID: '123-client.apps.googleusercontent.com', JWT_SECRET: 'secret' });
  assert.deepEqual(await response.json(), { data: { googleClientId: '123-client.apps.googleusercontent.com' } });
  assert.deepEqual(await publicAuthConfig(request, {}).json(), { data: { googleClientId: null } });
});
test('cadastro pelo provider recebe sessão; login posterior restaura a mesma conta', async () => {
  const values = new Map();
  const calls = [];
  const account = { id: 'user', name: 'Ana Silva', email: 'ana@example.com', role: 'ORGANIZER', playerId: null, storeId: 'store', storeName: 'Loja Avalon' };
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const fetchImpl = async (url, options) => {
    calls.push({ url, ...options });
    if (url.endsWith('/organizer-invites/validate')) return Response.json(valid());
    if (url.endsWith('/me')) return Response.json({ data: { ...account, store: { id: 'store', name: 'Loja Avalon' }, player: null } });
    return Response.json({ data: { accessToken: 'jwt', user: account } });
  };
  const api = new DuelistKingdomProvider({ storage, fetchImpl });
  const registration = new OrganizerRegistration(api);
  await registration.validateInvite('invite');
  await registration.register(form);
  assert.equal(api.authenticated, true);
  assert.equal(api.user.storeName, 'Loja Avalon');
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.equal(JSON.parse(calls[1].body).passwordConfirmation, form.passwordConfirmation);
  const restored = new DuelistKingdomProvider({ storage, fetchImpl });
  await restored.restoreSession();
  assert.equal(restored.user.id, 'user');
  restored.logout();
  assert.equal(values.size, 0);
  await restored.login('ana@example.com', 'SenhaForte!23');
  assert.equal(restored.user.id, 'user');
});
test('restaurar histórico após logout não mantém token em memória de página antiga', async () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const api = new DuelistKingdomProvider({ storage, fetchImpl: async () => Response.json({ data: { accessToken: 'jwt', user: { id: 'id', name: 'Ana' } } }) });
  await api.login('a', 'b');
  values.clear();
  await api.restoreSession();
  assert.equal(api.authenticated, false);
  assert.equal(api.user, null);
});
