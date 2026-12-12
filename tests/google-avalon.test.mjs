import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createAvalonAuth } from '../lib/avalon-auth.mjs';
import { avalonApi } from '../lib/avalon-api.mjs';
import { localD1 } from '../scripts/local-d1.mjs';
const origin = 'http://127.0.0.1:5173',
  clientId = '123-test.apps.googleusercontent.com';
function setup(google = false) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of fs
    .readdirSync(new URL('../drizzle/', import.meta.url))
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sqlite.exec(
      fs
        .readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8')
        .replaceAll('--> statement-breakpoint', ''),
    );
  const auth = createAvalonAuth(sqlite, {
    secret: 'TEST_ONLY_0123456789012345678901234567890',
    baseURL: origin,
    local: true,
    ...(google
      ? { googleClientId: clientId, googleClientSecret: 'TEST_ONLY_fake_google_secret' }
      : {}),
  });
  const context = { db: localD1(sqlite), auth };
  const call = (path, body, jar = new Map(), extra = {}) =>
    avalonApi(
      context,
      new Request(origin + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          'cf-connecting-ip': '192.0.2.77',
          cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '),
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  return { sqlite, auth, call };
}
function cookies(response, jar) {
  for (const value of response.headers.getSetCookie()) {
    const [name, ...rest] = value.split(';')[0].split('=');
    if (/max-age=0/i.test(value)) jar.delete(name);
    else jar.set(name, rest.join('='));
  }
}
test('Google sem credenciais permanece indisponível; nenhuma configuração secreta é pública', async () => {
  const { sqlite, call } = setup();
  let r = await call('/api/avalon-auth/providers');
  assert.deepEqual(await r.json(), { googleEnabled: false });
  r = await call('/api/avalon-auth/sign-in/social', { provider: 'google' });
  assert.equal(r.status, 503);
  r = await call('/api/avalon-auth/sign-in/social', { provider: 'github' });
  assert.equal(r.status, 400);
  r = await call('/api/avalon-auth/sign-in/social', {
    provider: 'google',
    callbackURL: 'https://evil.test',
  });
  assert.equal(r.status, 400);
  sqlite.close();
});
test('OAuth Google: código/PKCE e state, vínculo explícito mantém ID e saldo, não une contas pelo e-mail, login posterior e novo jogador sem privilégios', async () => {
  const { sqlite, call } = setup(true),
    jar = new Map();
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = {
    ...publicKey.export({ format: 'jwk' }),
    kid: 'TEST_ONLY_GOOGLE_KEY',
    alg: 'RS256',
    use: 'sig',
  };
  let profile = {
      sub: 'google-ana',
      email: 'ana@avalon.test',
      email_verified: true,
      name: 'Ana Google',
    },
    exchanges = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url || String(input);
    if (url === 'https://www.googleapis.com/oauth2/v3/certs')
      return Response.json({ keys: [jwk] });
    if (url === 'https://oauth2.googleapis.com/token') {
      exchanges++;
      const form = new URLSearchParams(init?.body || (await input.text()));
      assert.ok(form.get('code_verifier')?.length >= 43);
      assert.equal(form.get('redirect_uri'), origin + '/api/avalon-auth/callback/google');
      const encode = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'),
        now = Math.floor(Date.now() / 1000);
      const unsigned =
        encode({ alg: 'RS256', kid: jwk.kid }) +
        '.' +
        encode({
          iss: 'https://accounts.google.com',
          aud: clientId,
          iat: now,
          exp: now + 600,
          ...profile,
        });
      const jwt =
        unsigned +
        '.' +
        sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url');
      return Response.json({
        access_token: 'TEST_ONLY_ACCESS',
        token_type: 'Bearer',
        expires_in: 600,
        scope: 'openid email profile',
        id_token: jwt,
      });
    }
    throw Error('Unexpected network request in isolated OAuth test: ' + url);
  };
  try {
    let r = await call(
      '/api/avalon-auth/sign-up/email',
      { name: 'Ana Avalon', email: profile.email, password: 'AnaTesteGoogle!2026' },
      jar,
    );
    assert.equal(r.status, 200);
    cookies(r, jar);
    const id = (await r.json()).user.id;
    sqlite
      .prepare('INSERT INTO stores VALUES (?,?,?,?)')
      .run('loja-a', 'owner-local', '{"name":"Loja de teste","published":1}', 1);
    sqlite
      .prepare('INSERT INTO store_members VALUES (?,?,?)')
      .run('loja-a', id, 'player');
    sqlite
      .prepare('INSERT INTO shop_wallets VALUES (?,?,?,?,?,?,?,?)')
      .run('loja-a', 'wallet', 'Ana', id, 'brl', 2500, 1, '2026-12-11');
    const begin = async (link, targetJar) => {
      const r = await call(
        '/api/avalon-auth/' + (link ? 'link-social' : 'sign-in/social'),
        { provider: 'google' },
        targetJar,
      );
      assert.equal(r.status, 200, await r.clone().text());
      cookies(r, targetJar);
      const d = await r.json(),
        url = new URL(d.url);
      assert.equal(url.origin, 'https://accounts.google.com');
      assert.equal(url.searchParams.get('client_id'), clientId);
      assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
      assert.ok(url.searchParams.get('state'));
      assert.equal(url.searchParams.get('access_type'), 'online');
      assert.deepEqual(
        new Set(url.searchParams.get('scope').split(' ')),
        new Set(['openid', 'email', 'profile']),
      );
      return (
        '/api/avalon-auth/callback/google?' +
        new URLSearchParams({
          state: url.searchParams.get('state'),
          code: 'TEST_ONLY_AUTH_CODE',
        })
      );
    };
    // Matching email alone must not take over the existing password account.
    const stranger = new Map(),
      notLinked = await begin(false, stranger);
    r = await call(notLinked, undefined, stranger);
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /error=/);
    assert.equal(
      sqlite
        .prepare("SELECT count(*) n FROM avalon_account WHERE providerId='google'")
        .get().n,
      0,
    );
    r = await call('/api/avalon-auth/link-social', { provider: 'google' });
    assert.equal(r.status, 401);
    r = await call('/api/avalon-auth/link-social', { provider: 'google' },jar,{'x-avalon-account':'outra-conta'});
    assert.equal(r.status,409);
    r = await call('/api/avalon-auth/link-social', { provider: 'google' }, jar, {
      origin: 'https://evil.test',
    });
    assert.equal(r.status, 403);
    // Explicit linking requires the signed-in account and the same verified Google email.
    const callback = await begin(true, jar);
    r = await call(callback, undefined, jar);
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), origin + '/conta?google=vinculado');
    cookies(r, jar);
    const linked = sqlite
      .prepare("SELECT * FROM avalon_account WHERE providerId='google'")
      .get();
    assert.equal(linked.userId, id);
    assert.notEqual(linked.accessToken, 'TEST_ONLY_ACCESS');
    assert.equal(sqlite.prepare('SELECT count(*) n FROM avalon_user').get().n, 1);
    assert.equal(sqlite.prepare('SELECT balance FROM shop_wallets').get().balance, 2500);
    r = await call('/api/avalon-me', undefined, jar);
    assert.deepEqual((await r.json()).authMethods, { google: true, password: true });
    r = await call(callback, undefined, jar);
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /error=/);
    // Returning with Google resolves the original immutable Avalon identifier.
    const login = new Map();
    const loginCallback = await begin(false, login);
    r = await call(loginCallback, undefined, login);
    assert.equal(r.status, 302);
    cookies(r, login);
    r = await call('/api/avalon-me', undefined, login);
    assert.equal((await r.json()).user.id, id);
    const another = new Map();
    r = await call(
      '/api/avalon-auth/sign-up/email',
      { name: 'Bruno', email: 'bruno@avalon.test', password: 'BrunoTesteGoogle!2026' },
      another,
    );
    assert.equal(r.status, 200);
    cookies(r, another);
    const wrong = await begin(true, another);
    r = await call(wrong, undefined, another);
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /error=/);
    assert.equal(
      sqlite
        .prepare("SELECT count(*) n FROM avalon_account WHERE providerId='google'")
        .get().n,
      1,
    );
    // A new Google identity is a new player and receives no store role.
    profile = {
      sub: 'google-new',
      email: 'novo@avalon.test',
      email_verified: true,
      name: 'Novo jogador',
    };
    const newJar = new Map(),
      newCallback = await begin(false, newJar);
    r = await call(newCallback, undefined, newJar);
    assert.equal(r.status, 302);
    cookies(r, newJar);
    r = await call('/api/avalon-me', undefined, newJar);
    const me = await r.json();
    assert.notEqual(me.user.id, id);
    assert.deepEqual(me.stores, []);
    assert.deepEqual(me.authMethods, { password: false, google: true });
    const before = exchanges;
    r = await call('/api/avalon-auth/callback/google?code=forged&state=forged');
    assert.equal(r.status, 302);
    assert.equal(exchanges, before);
  } finally {
    globalThis.fetch = originalFetch;
    sqlite.close();
  }
});
