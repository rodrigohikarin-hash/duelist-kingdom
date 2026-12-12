import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { playerDashboard } from '../lib/player-dashboard.js';
test('Área do jogador: saldo próprio, várias lojas, ranking por conta, mês/jogo e privacidade', async () => {
  const sql = new DatabaseSync(':memory:');
  for (const file of fs
    .readdirSync(new URL('../drizzle/', import.meta.url))
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sql.exec(
      fs
        .readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8')
        .replaceAll('--> statement-breakpoint', ''),
    );
  const db = {
    prepare(query) {
      return {
        bind(...args) {
          return {
            async all() {
              return { results: sql.prepare(query).all(...args) };
            },
            async first() {
              return sql.prepare(query).get(...args) || null;
            },
          };
        },
      };
    },
  };
  const me = 'player-account',
    id = 'DK-PLAYERACCOUNT';
  for (const [store, published] of [
    ['a', true],
    ['b', true],
    ['private', false],
    ['unrelated', true],
  ]) {
    sql
      .prepare('INSERT INTO stores(id,owner,data) VALUES(?,?,?)')
      .run(store, 'owner', JSON.stringify({ name: 'Loja ' + store, published }));
    sql
      .prepare('INSERT INTO store_members VALUES(?,?,?)')
      .run(store, store === 'unrelated' ? 'other' : me, 'player');
  }
  for (const [store, who, balance] of [
    ['a', me, 12345],
    ['a', 'other', 99999],
    ['private', me, 888],
  ])
    sql
      .prepare(
        "INSERT INTO shop_wallets(store,id,name,user,unit,balance,updated) VALUES(?,?,?,?,'brl',?,?)",
      )
      .run(store, who, who, who, balance, '2026-12-10');
  sql
    .prepare('INSERT INTO loyalty_ledger VALUES(?,?,?,?,?,?)')
    .run('a', me, 'one', 20, 'Presença', '2026-12-10');
  function event(store, date, game, status = 'done', rid = id) {
    const e = {
      id: store + date + game + status,
      game,
      status,
      date,
      name: 'Copa',
      players: [
        { id: 'p', name: 'Eu', rankingId: rid },
        { id: 'q', name: 'Adversário', rankingId: 'OTHER' },
      ],
      matches: [{ round: 1, table: 1, a: 'p', b: 'q', result: 'a' }],
    };
    sql
      .prepare(
        'INSERT INTO tournaments(owner_id,id,name,event_date,status,data,updated_at) VALUES(?,?,?,?,?,?,?)',
      )
      .run(store, e.id, e.name, date, status, JSON.stringify(e), date);
  }
  event('a', '2026-12-10', 'yugioh');
  event('b', '2026-12-11', 'yugioh');
  event('a', '2026-11-10', 'yugioh');
  event('a', '2026-12-12', 'pokemon');
  event('a', '2026-12-14', 'yugioh', 'live');
  event('unrelated', '2026-12-10', 'yugioh');
  const req = (user = me, query = 'month=2026-12&game=yugioh') =>
    new Request('https://test.local/api/player-dashboard?' + query, {
      headers: user ? { 'oai-authenticated-user-id': user } : {},
    });
  assert.equal((await playerDashboard(db, req(''))).status, 401);
  assert.equal((await playerDashboard(db, req(me, 'month=2026-13'))).status, 400);
  assert.equal(
    (await playerDashboard(db, req(me, 'month=2026-12&game=wrong'))).status,
    400,
  );
  let r = await playerDashboard(
    db,
    req(me, 'month=2026-12&game=yugioh&user=other&rankingId=OTHER'),
  );
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  let d = await r.json();
  assert.deepEqual(
    d.stores.map((s) => s.id),
    ['a', 'b'],
  );
  assert.equal(d.stores[0].creditCents, 12345);
  assert.equal(d.stores[1].creditCents, null);
  assert.equal(d.stores[0].loyalty, 20);
  assert.equal(d.stores[0].ranking[0].points, 3);
  assert.equal(d.stores[0].ranking[0].events, 1);
  assert.equal(d.stores[0].ranking[0].rank, 1);
  assert.equal(d.stores[0].ranking.length, 1);
  assert.ok(!JSON.stringify(d).includes('99999'));
  assert.ok(!JSON.stringify(d).includes('Adversário'));
  d = await (await playerDashboard(db, req(me, 'month=2026-10&game=yugioh'))).json();
  assert.equal(d.stores[0].ranking.length, 0);
  d = await (await playerDashboard(db, req('stranger'))).json();
  assert.deepEqual(d.stores, []);
  // Um saldo zerado é exibido como zero, e não como cadastro ausente.
  sql.prepare('UPDATE shop_wallets SET balance=0 WHERE store=? AND user=?').run('a', me);
  d = await (await playerDashboard(db, req())).json();
  assert.equal(d.stores[0].creditCents, 0);
  sql.close();
});
