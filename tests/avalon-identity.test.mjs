import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { createAvalonAuth } from '../lib/avalon-auth.mjs';
import { avalonApi } from '../lib/avalon-api.mjs';
import { localD1 as d1 } from '../scripts/local-d1.mjs';

const secret = 'LOCAL_TEST_ONLY_avalon_accounts_01234567890123456789';
const origin = 'http://127.0.0.1:5173';
test('Contas Avalon: cadastro, sessão, identidade estável, convites e isolamento entre duas lojas e jogadores', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  for (const name of fs
    .readdirSync(new URL('../drizzle/', import.meta.url))
    .filter((n) => n.endsWith('.sql'))
    .sort())
    sqlite.exec(
      fs
        .readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8')
        .replaceAll('--> statement-breakpoint', ''),
    );
  const auth = createAvalonAuth(sqlite, { secret, baseURL: origin, local: true }),
    db = d1(sqlite),
    context = { db, auth };
  const request = (
    path,
    { method = 'GET', body, cookie = '', headers = {}, ip = '192.0.2.1' } = {},
  ) =>
    new Request(origin + path, {
      method,
      headers: {
        origin,
        'content-type': 'application/json',
        'cf-connecting-ip': ip,
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  const call = (path, opts) => avalonApi(context, request(path, opts));
  const cookies = {};
  const users = {};
  let ip = 1;
  async function signup(label, name) {
    const r = await call('/api/avalon-auth/sign-up/email', {
      method: 'POST',
      ip: '192.0.2.' + ip++,
      body: { name, email: label + '@avalon.test', password: 'TesteSeguroEtapa2!2026' },
    });
    const data = await r.json();
    assert.equal(r.status, 200, JSON.stringify(data));
    assert.equal(data.token, undefined);
    cookies[label] = r.headers.get('set-cookie').split(';')[0];
    assert.match(r.headers.get('set-cookie'), /HttpOnly/i);
    assert.match(r.headers.get('set-cookie'), /SameSite=Lax/i);
    users[label] = data.user;
  }
  await signup('ana', 'Jogador de teste');
  await signup('bruno', 'Jogador de teste');
  await signup('lojaa', 'Dono da Loja A');
  await signup('lojab', 'Dono da Loja B');
  await signup('judge', 'Juiz da Loja A');
  assert.notEqual(users.ana.id, users.bruno.id);
  assert.match(users.ana.id, /^[0-9a-f-]{36}$/);
  assert.ok(
    sqlite.prepare('SELECT password FROM avalon_account WHERE userId=?').get(users.ana.id)
      .password !== 'TesteSeguroEtapa2!2026',
  );
  assert.equal(
    (
      await call('/api/avalon-me', {
        headers: { 'oai-authenticated-user-id': users.ana.id },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await call('/api/avalon-auth/sign-up/email', {
        method: 'POST',
        body: {
          name: 'Atacante',
          email: 'bad@avalon.test',
          password: 'TesteSeguroEtapa2!2026',
          role: 'owner',
        },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call('/api/avalon-auth/sign-in/email', {
        method: 'POST',
        headers: { origin: 'https://other.test' },
        body: { email: 'ana@avalon.test', password: 'TesteSeguroEtapa2!2026' },
      })
    ).status,
    403,
  );
  for (const [store, label] of [
    ['a', 'lojaa'],
    ['b', 'lojab'],
  ]) {
    sqlite
      .prepare('INSERT INTO stores(id,owner,data) VALUES(?,?,?)')
      .run(
        store,
        users[label].id,
        JSON.stringify({
          name: 'TESTE — Loja ' + store,
          published: true,
          subscription: { eventCredits: 0 },
        }),
      );
    sqlite
      .prepare('INSERT INTO store_members VALUES(?,?,?)')
      .run(store, users[label].id, 'owner');
    const event = {
      id: 'event-' + store,
      name: 'TESTE Copa',
      date: '2026-12-11',
      time: '14:00',
      location: 'TESTE',
      game: 'yugioh',
      format: 'Advanced',
      status: 'done',
      capacity: 4,
      rounds: 1,
      players: [
        { id: 'ana', name: 'Ana privada', rankingId: 'TESTE-J001' },
        { id: 'bruno', name: 'Bruno privado', rankingId: 'TESTE-J002' },
      ],
      matches: [
        { round: 1, table: 1, a: 'ana', b: 'bruno', result: store === 'a' ? 'a' : 'b' },
      ],
    };
    sqlite
      .prepare(
        'INSERT INTO tournaments(owner_id,id,name,event_date,status,data,updated_at) VALUES(?,?,?,?,?,?,?)',
      )
      .run(
        store,
        event.id,
        event.name,
        event.date,
        event.status,
        JSON.stringify(event),
        event.date,
      );
    for (const [id, balance] of [
      ['TESTE-J001', store === 'a' ? 2500 : 4000],
      ['TESTE-J002', 1000],
    ])
      sqlite
        .prepare(
          "INSERT INTO shop_wallets(store,id,name,unit,balance,updated) VALUES(?,?,?,'brl',?,?)",
        )
        .run(store, id, id, balance, '2026-12-11');
  }
  sqlite
    .prepare('INSERT INTO store_members VALUES(?,?,?)')
    .run('a', users.judge.id, 'judge');
  async function invite(store, label, rankingId = 'TESTE-J001', walletId = rankingId) {
    return call('/api/player-identity?store=' + store, {
      method: 'POST',
      cookie: cookies[label],
      body: { action: 'invite', rankingId, walletId },
    });
  }
  assert.equal((await invite('b', 'lojaa')).status, 403);
  assert.equal((await invite('a', 'ana')).status, 403);
  assert.equal((await invite('a', 'judge')).status, 403);
  const beforeBalances = sqlite
    .prepare('SELECT store,id,balance FROM shop_wallets ORDER BY store,id')
    .all();
  let r = await invite('a', 'lojaa');
  assert.equal(r.status, 200);
  const code = (await r.json()).code;
  assert.ok(
    !sqlite.prepare('SELECT hash FROM avalon_player_invites').get().hash.includes(code),
  );
  r = await call('/api/player-identity', {
    method: 'POST',
    cookie: cookies.ana,
    body: { action: 'accept', code, user: users.bruno.id },
  });
  assert.equal(r.status, 400);
  r = await call('/api/player-identity', {
    method: 'POST',
    cookie: cookies.ana,
    body: { action: 'accept', code },
  });
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  assert.equal(
    sqlite
      .prepare('SELECT user FROM shop_wallets WHERE store=? AND id=?')
      .get('a', 'TESTE-J001').user,
    users.ana.id,
  );
  assert.equal(
    (
      await call('/api/player-identity', {
        method: 'POST',
        cookie: cookies.bruno,
        body: { action: 'accept', code },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call('/api/player-identity', {
        method: 'POST',
        cookie: cookies.ana,
        body: { action: 'accept', code },
      })
    ).status,
    200,
  );
  r = await invite('a', 'lojaa', 'TESTE-J002');
  const brunoCode = (await r.json()).code;
  assert.equal(
    (
      await call('/api/player-identity', {
        method: 'POST',
        cookie: cookies.bruno,
        body: { action: 'accept', code: brunoCode },
      })
    ).status,
    200,
  );
  r = await invite('b', 'lojab');
  const otherCode = (await r.json()).code;
  assert.equal(
    (
      await call('/api/player-identity', {
        method: 'POST',
        cookie: cookies.ana,
        body: { action: 'accept', code: otherCode },
      })
    ).status,
    200,
  );
  // A mesma conta não pode tomar outro cadastro da mesma loja. A falha não consome o código.
  r = await invite('b', 'lojab', 'TESTE-J002');
  const protectedCode = (await r.json()).code;
  assert.equal(
    (
      await call('/api/player-identity', {
        method: 'POST',
        cookie: cookies.ana,
        body: { action: 'accept', code: protectedCode },
      })
    ).status,
    409,
  );
  assert.equal(
    sqlite
      .prepare('SELECT user FROM shop_wallets WHERE store=? AND id=?')
      .get('b', 'TESTE-J002').user,
    null,
  );
  assert.equal(
    (
      await call('/api/player-identity', {
        method: 'POST',
        cookie: cookies.bruno,
        body: { action: 'accept', code: protectedCode },
      })
    ).status,
    200,
  );
  assert.deepEqual(
    sqlite.prepare('SELECT store,id,balance FROM shop_wallets ORDER BY store,id').all(),
    beforeBalances,
  );
  r = await call(
    '/api/player-dashboard?month=2026-12&game=yugioh&user=' + users.bruno.id,
    { cookie: cookies.ana, headers: { 'oai-authenticated-user-id': users.bruno.id } },
  );
  let data = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(
    data.stores.map((s) => s.creditCents),
    [2500, 4000],
  );
  assert.equal(data.stores[0].ranking[0].rankingId, 'TESTE-J001');
  assert.equal(data.stores[0].ranking[0].points, 3);
  assert.ok(!JSON.stringify(data).includes('Bruno privado'));
  r = await call('/api/league?store=a&month=2026-12&game=yugioh', {
    cookie: cookies.ana,
  });
  data = await r.json();
  assert.ok(!JSON.stringify(data).includes('Bruno privado'));
  assert.equal(data.ranking.standings.length, 1);
  assert.equal(data.events[0].event.players.length, 1);
  assert.equal((await call('/api/events?store=a', { cookie: cookies.ana })).status, 403);
  assert.equal((await call('/api/shop?store=b', { cookie: cookies.lojaa })).status, 403);
  assert.equal(
    (await call('/api/player-identity?store=b', { cookie: cookies.lojaa })).status,
    403,
  );
  r = await call('/api/shop?store=a&self=1&user=' + users.bruno.id, {
    cookie: cookies.ana,
  });
  data = await r.json();
  assert.equal(data.wallet.balance, 2500);
  assert.equal(
    (
      await call('/api/avalon-auth/update-user', {
        method: 'POST',
        cookie: cookies.ana,
        body: { name: 'Nome alterado', userId: users.bruno.id },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call('/api/avalon-auth/update-user', {
        method: 'POST',
        cookie: cookies.ana,
        body: { name: 'Nome alterado' },
      })
    ).status,
    200,
  );
  r = await call('/api/avalon-me', { cookie: cookies.ana });
  data = await r.json();
  assert.equal(data.user.id, users.ana.id);
  assert.equal(data.user.name, 'Nome alterado');
  assert.equal(
    sqlite.prepare('SELECT name FROM avalon_user WHERE id=?').get(users.bruno.id).name,
    'Jogador de teste',
  );
  const old = cookies.ana;
  assert.equal(
    (await call('/api/avalon-auth/sign-out', { method: 'POST', cookie: old, body: {} }))
      .status,
    200,
  );
  assert.equal((await call('/api/avalon-me', { cookie: old })).status, 401);
  r = await call('/api/avalon-auth/sign-in/email', {
    method: 'POST',
    ip: '192.0.2.90',
    body: { email: 'ana@avalon.test', password: 'TesteSeguroEtapa2!2026' },
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).user.id, users.ana.id);
  const currentCookie = r.headers.get('set-cookie').split(';')[0];
  r = await call('/api/avalon-auth/sign-in/email', {
    method: 'POST',
    ip: '192.0.2.91',
    body: { email: 'ana@avalon.test', password: 'TesteSeguroEtapa2!2026' },
  });
  assert.equal(r.status, 200);
  const secondCookie = r.headers.get('set-cookie').split(';')[0];
  r = await call('/api/avalon-auth/change-password', {
    method: 'POST',
    cookie: currentCookie,
    body: {
      currentPassword: 'TesteSeguroEtapa2!2026',
      newPassword: 'NovaSenhaDeTeste!2026',
      revokeOtherSessions: true,
    },
  });
  assert.equal(r.status, 200);
  assert.equal((await call('/api/avalon-me', { cookie: secondCookie })).status, 401);
  r = await call('/api/avalon-auth/sign-in/email', {
    method: 'POST',
    ip: '192.0.2.92',
    body: { email: 'ana@avalon.test', password: 'NovaSenhaDeTeste!2026' },
  });
  assert.equal(r.status, 200);
  const expiringCookie = r.headers.get('set-cookie').split(';')[0];
  sqlite
    .prepare('UPDATE avalon_session SET expiresAt=? WHERE userId=?')
    .run('2020-01-01T00:00:00.000Z', users.ana.id);
  assert.equal((await call('/api/avalon-me', { cookie: expiringCookie })).status, 401);
  // Tentativas repetidas não podem ignorar o limite do banco compartilhado.
  let limited = false;
  for (let i = 0; i < 7; i++) {
    r = await call('/api/avalon-auth/sign-in/email', {
      method: 'POST',
      ip: '192.0.2.99',
      body: { email: 'ana@avalon.test', password: 'senha-errada' },
    });
    if (r.status === 429) {
      limited = true;
      break;
    }
  }
  assert.ok(limited);
  sqlite.close();
});
