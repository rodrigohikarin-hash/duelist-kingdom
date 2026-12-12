import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { calendar } from '../lib/calendar-service.js';
test('Agenda: permissões, rascunho, publicação, filtros, edição concorrente, cancelamento e loja privada', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(
    'CREATE TABLE stores(id TEXT PRIMARY KEY,data TEXT);CREATE TABLE store_members(store TEXT,user TEXT,role TEXT);CREATE TABLE store_records(store TEXT,kind TEXT,id TEXT,data TEXT,PRIMARY KEY(store,kind,id));',
  );
  sqlite
    .prepare('INSERT INTO stores VALUES(?,?)')
    .run('a', JSON.stringify({ name: 'Loja A', published: true }));
  sqlite
    .prepare('INSERT INTO stores VALUES(?,?)')
    .run('b', JSON.stringify({ name: 'Loja B', published: false }));
  for (const [user, role] of [
    ['owner', 'owner'],
    ['staff', 'staff'],
    ['judge', 'judge'],
    ['player', 'player'],
  ])
    sqlite.prepare('INSERT INTO store_members VALUES(?,?,?)').run('a', user, role);
  sqlite.prepare('INSERT INTO store_members VALUES(?,?,?)').run('b', 'other', 'owner');
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              return sqlite.prepare(sql).get(...args) || null;
            },
            async all() {
              return { results: sqlite.prepare(sql).all(...args) };
            },
            async run() {
              return {
                meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) },
              };
            },
          };
        },
        async all() {
          return { results: sqlite.prepare(sql).all() };
        },
      };
    },
  };
  const req = (user, body, query = 'month=2026-12', origin = 'https://avalon.test') =>
    new Request('https://avalon.test/api/calendar?' + query, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(user ? { 'oai-authenticated-user-id': user } : {}),
        origin,
        'content-type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const body = {
    store: 'a',
    revision: 0,
    title: 'Copa da comunidade',
    date: '2026-12-15',
    time: '14:30',
    game: 'magic',
    type: 'tournament',
    status: 'draft',
    location: 'Loja A',
    description: 'Bo3',
    link: 'https://example.com/inscricao',
  };
  for (const [user, status] of [
    ['', 401],
    ['stranger', 403],
    ['judge', 403],
    ['player', 403],
  ])
    assert.equal((await calendar(db, req(user, body))).status, status);
  assert.equal(
    (await calendar(db, req('owner', body, '', 'https://other.test'))).status,
    403,
  );
  assert.equal(
    (await calendar(db, req('owner', { ...body, date: '2026-02-30' }))).status,
    400,
  );
  assert.equal(
    (await calendar(db, req('owner', { ...body, link: 'javascript:alert(1)' }))).status,
    400,
  );
  let response = await calendar(db, req('owner', body));
  assert.equal(response.status, 200);
  let event = await response.json();
  assert.equal((await (await calendar(db, req('', null))).json()).events.length, 0);
  assert.equal(
    (await (await calendar(db, req('staff', null))).json()).managedEvents.length,
    1,
  );
  response = await calendar(db, req('staff', { ...event, status: 'published' }));
  assert.equal(response.status, 200);
  event = await response.json();
  const publicData = await (await calendar(db, req('', null))).json();
  assert.equal(publicData.events.length, 1);
  assert.equal(publicData.managedEvents.length, 0);
  assert.equal(publicData.stores.length, 1);
  assert.equal(
    (await (await calendar(db, req('', null, 'month=2026-12&game=pokemon'))).json())
      .events.length,
    0,
  );
  assert.equal(
    (await calendar(db, req('owner', { ...event, revision: 1, title: 'Versão antiga' })))
      .status,
    409,
  );
  response = await calendar(db, req('owner', { ...event, status: 'cancelled' }));
  event = await response.json();
  assert.equal(
    (await (await calendar(db, req('', null))).json()).events[0].status,
    'cancelled',
  );
  response = await calendar(db, req('owner', { ...event, status: 'draft' }));
  assert.equal(response.status, 200);
  assert.equal((await (await calendar(db, req('', null))).json()).events.length, 0);
  assert.equal(
    (await calendar(db, req('other', { ...body, store: 'b', status: 'published' })))
      .status,
    400,
  );
  assert.equal((await calendar(db, req('', null, 'month=2026-13'))).status, 400);
  sqlite.close();
});
