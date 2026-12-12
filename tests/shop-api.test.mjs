// Exercita o serviço real e as migrações em SQLite, sem usar dados de produção.
import assert from 'node:assert/strict';
import { db, sqlite } from './retail.test.mjs';
import { shop } from '../lib/shop-service.js';
import { league } from '../lib/league-service.js';
const store = 'inventory-store',
  other = 'inventory-other';
for (const id of [store, other]) {
  sqlite.prepare('INSERT INTO stores(id,owner,data) VALUES(?,?,?)').run(
    id,
    'shop-owner',
    JSON.stringify({
      name: 'Loja inventário',
      published: true,
      attendancePoints: 10,
      firstVisitBonus: 10,
      rewards: [],
      subscription: { monthlyCents: 0, eventCredits: 12 },
    }),
  );
  for (const [user, role] of [
    ['shop-owner', 'owner'],
    ['shop-staff', 'staff'],
    ['shop-judge', 'judge'],
    ['shop-player', 'player'],
    ['shop-second-player', 'player'],
  ])
    sqlite
      .prepare('INSERT INTO store_members(store,user,role) VALUES(?,?,?)')
      .run(id, user, role);
}
let checks = 0;
async function call(
  body,
  {
    user = 'shop-owner',
    id = store,
    status = 200,
    query = '',
    service = shop,
    database = db,
    origin = 'https://test.local',
  } = {},
) {
  const response = await service(
    database,
    new Request(`https://test.local/api/shop?store=${id}${query}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(user ? { 'oai-authenticated-user-id': user } : {}),
        'Content-Type': 'application/json',
        Origin: origin,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  checks++;
  return data;
}
const movement = (action, entity, delta, extra = {}) => ({
  action,
  entity,
  delta,
  reason: 'Teste de lançamento',
  requestId: crypto.randomUUID(),
  ...extra,
});
const product = {
  action: 'save-product',
  id: 'product-a',
  revision: 0,
  sku: 'BOOST-01',
  name: 'Booster de teste',
  game: 'pokemon',
  category: 'Booster',
  cost: 1200,
  price: 2000,
  minimum: 3,
  active: true,
};
await call(null, { user: null, status: 401 });
await call(null, { user: 'outsider', status: 403 });
await call(product, { user: 'shop-player', status: 403 });
await call(product, { user: 'shop-judge', status: 403 });
await call(product, { origin: 'https://evil.local', status: 403 });
await call({ ...product, cost: 1.5 }, { status: 400 });
await call({ ...product, game: 'invalid' }, { status: 400 });
await call(product, { user: 'shop-staff' });
await call({ ...product, id: 'product-duplicate' }, { status: 409 });
await call(product, { id: other }); // O mesmo SKU pode existir em outra loja.
let data = await call();
assert.equal(data.products[0].stock, 0);
const entry = movement('stock', product.id, 10);
await call(entry);
await call(entry);
data = await call();
assert.equal(data.products[0].stock, 10);
assert.equal(data.movements.length, 1);
await call({ ...entry, delta: 5 }, { status: 409 });
await call(movement('stock', product.id, -11), { status: 409 });
await call(movement('stock', product.id, 0), { status: 400 });
await call(movement('stock', product.id, 1.5), { status: 400 });
await call(movement('stock', product.id, 1, { reason: '' }), { status: 400 });
await call(movement('stock', 'missing', 1), { status: 409 });
await call(movement('stock', product.id, -4));
await call({ ...product, revision: 1, name: 'Versão desatualizada' }, { status: 409 });
data = await call();
await call({ ...product, revision: data.products[0].revision, active: false });
await call(movement('stock', product.id, 1), { status: 409 });
data = await call();
await call({ ...product, revision: data.products[0].revision, active: true });
assert.equal((await call(null, { id: other })).products[0].stock, 0);
// Se qualquer instrução do batch falhar, saldo e extrato devem voltar juntos.
const brokenDb = {
  prepare: db.prepare,
  batch: (steps) =>
    db.batch([...steps, db.prepare('INSERT INTO missing_table VALUES(1)')]),
};
const before = (await call()).products[0].stock;
const failed = movement('stock', product.id, 100);
const log = console.error;
console.error = () => {};
try {
  await call(failed, { database: brokenDb, status: 500 });
} finally {
  console.error = log;
}
assert.equal((await call()).products[0].stock, before);
assert.equal(
  sqlite
    .prepare('SELECT count(*) AS n FROM shop_movements WHERE store=? AND id=?')
    .get(store, failed.requestId).n,
  0,
);

const customer = {
  action: 'save-customer',
  id: 'customer-a',
  revision: 0,
  name: 'Ana',
  user: 'shop-player',
};
await call({ ...customer, user: 'outsider' }, { status: 400 });
await call({ ...customer, id: 'system' }, { status: 400 });
await call(customer);
await call({ ...customer, id: 'customer-duplicate' }, { status: 409 });
await call({ ...customer, id: 'customer-unlinked', name: 'Cliente sem conta', user: '' });
const credit = movement('credit', customer.id, 10000, { unit: 'brl' });
await call(credit);
await call(credit);
assert.equal((await call()).customers.find((c) => c.id === customer.id).balance, 10000);
await call(movement('credit', customer.id, -6000, { unit: 'brl' }));
await call(movement('credit', customer.id, -6000, { unit: 'brl' }), { status: 409 });
await call(movement('credit', customer.id, -4000, { unit: 'brl' }));
await call(movement('credit', customer.id, -1, { unit: 'brl' }), { status: 409 });
await call(movement('credit', 'system', 1, { unit: 'brl' }), { status: 400 });
await call(movement('credit', product.id, 1, { unit: 'stock' }), { status: 400 });
await call(movement('credit', customer.id, 1000000001, { unit: 'brl' }), { status: 400 });
await call(movement('credit', customer.id, 1000, { unit: 'brl' }));
let wallet = (await call()).customers.find((c) => c.id === customer.id);
await call(
  { ...customer, revision: wallet.revision, user: 'shop-second-player' },
  { status: 400 },
);
await call({ ...customer, revision: wallet.revision, name: 'Ana atualizada' });
await call(
  { ...customer, revision: wallet.revision, name: 'Edição antiga' },
  { status: 409 },
);
const own = await call(null, { user: 'shop-player' });
assert.equal(own.wallet.balance, 1000);
assert.equal(own.products, undefined);
assert.equal(own.customers, undefined);
assert.equal(own.system, undefined);
assert(own.movements.every((m) => !('actor' in m)));
assert.equal((await call(null, { user: 'shop-second-player' })).wallet, null);
assert.equal((await call(null, { user: 'shop-judge' })).products, undefined);
assert.equal((await call(null, { query: '&self=1' })).products, undefined);
assert.equal((await call(null, { id: other, user: 'shop-player' })).wallet, null);
await call(movement('credit', customer.id, 1, { unit: 'brl' }), {
  id: other,
  status: 409,
});
assert.equal(
  sqlite
    .prepare('SELECT coalesce(sum(points),0) AS n FROM loyalty_ledger WHERE store=?')
    .get(store).n,
  0,
);

assert.equal((await call()).system.balance, 12);
await call(movement('credit', 'system', 5, { unit: 'event' }), {
  user: 'shop-staff',
  status: 403,
});
const systemEntry = movement('credit', 'system', 5, { unit: 'event' });
await call(systemEntry);
await call(systemEntry);
await call(movement('credit', 'system', -3, { unit: 'event' }));
assert.equal((await call()).system.balance, 14);
assert.equal((await call(null, { id: other })).system.balance, 12);
await call(movement('credit', 'system', -15, { unit: 'event' }), { status: 409 });
const opening = sqlite
  .prepare(
    "SELECT count(*) AS n FROM shop_movements WHERE store=? AND id='system-opening'",
  )
  .get(store);
assert.equal(opening.n, 1);
assert.equal(
  sqlite
    .prepare("SELECT delta FROM shop_movements WHERE store=? AND id='system-opening'")
    .get(store).delta,
  12,
);
const leagueData = await call(null, { service: league });
assert.equal(leagueData.store.subscription.eventCredits, 14);
await call(
  { action: 'save-store', ...leagueData.store, monthlyCents: 0, eventCredits: 99999 },
  { service: league },
);
assert.equal((await call()).system.balance, 14);
assert.equal(
  JSON.parse(sqlite.prepare('SELECT data FROM stores WHERE id=?').get(store).data)
    .subscription.eventCredits,
  12,
);

data = await call(null, { query: '&unit=stock&entity=product-a' });
assert(data.movements.every((m) => m.unit === 'stock' && m.entity === product.id));
await call(null, { query: '&page=-1', status: 400 });
await call(null, { query: '&unit=invalid', status: 400 });
for (let i = 0; i < 52; i++) await call(movement('stock', product.id, 1));
data = await call(null, { query: '&unit=stock' });
assert.equal(data.movements.length, 50);
assert(data.total > 50);
const next = await call(null, { query: '&unit=stock&page=1' });
assert(next.movements.length > 0);
assert(!next.movements.some((m) => data.movements.some((first) => first.id === m.id)));
// Verifica as invariantes também diretamente no banco, abaixo da camada HTTP.
assert.throws(() =>
  sqlite.prepare('UPDATE shop_products SET stock=-1 WHERE store=?').run(store),
);
assert.throws(() =>
  sqlite.prepare('UPDATE shop_wallets SET balance=-1 WHERE store=?').run(store),
);
for (const p of (await call()).products) {
  const sum = sqlite
    .prepare(
      "SELECT coalesce(sum(delta),0) AS n FROM shop_movements WHERE store=? AND entity=? AND unit='stock' AND applied=1",
    )
    .get(store, p.id).n;
  assert.equal(p.stock, sum);
}
for (const wallet of [...(await call()).customers, (await call()).system]) {
  const sum = sqlite
    .prepare(
      'SELECT coalesce(sum(delta),0) AS n FROM shop_movements WHERE store=? AND entity=? AND applied=1',
    )
    .get(store, wallet.id).n;
  assert.equal(wallet.balance, sum);
}
console.log(
  `PASS: ${checks} solicitações de estoque/créditos, migração, isolamento por loja, permissões, saldo não negativo, revisão, reenvio sem duplicação, extratos e rollback atômico.`,
);
