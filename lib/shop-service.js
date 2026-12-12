/*
 * Gestão comercial da loja. Valores em reais são inteiros em centavos.
 * Quantidades e créditos do sistema também são inteiros, em unidades.
 * Nunca altere um saldo sem criar sua movimentação na mesma transação.
 */
import { GAMES } from './swiss-core.mjs';
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { status });
};
const text = (value, max = 120) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail('Preencha os textos dentro do limite indicado.');
  return value.trim();
};
const integer = (value, max = 1000000000) => {
  if (!Number.isSafeInteger(value) || value < 0 || value > max)
    fail('Informe um número inteiro dentro do limite permitido.');
  return value;
};

// O saldo inicial é importado uma única vez do registro antigo de créditos.
// O SELECT lê o valor atual no banco, evitando copiar uma configuração desatualizada.
function systemOpening(db, store, actor, created) {
  return [
    db
      .prepare(
        `INSERT OR IGNORE INTO shop_wallets
      (store,id,name,unit,balance,updated)
      SELECT id,'system','Créditos do sistema','event',
      coalesce(json_extract(data,'$.subscription.eventCredits'),0),? FROM stores WHERE id=?`,
      )
      .bind(created, store),
    db
      .prepare(
        `INSERT OR IGNORE INTO shop_movements
      (store,id,entity,unit,delta,reason,actor,created,fingerprint,applied)
      SELECT store,'system-opening','system','event',balance,
      'Saldo inicial do cadastro anterior',?,?, 'opening',1
      FROM shop_wallets WHERE store=? AND id='system'`,
      )
      .bind(actor, created, store),
  ];
}

export async function shop(db, req) {
  try {
    const user = req.headers.get('oai-authenticated-user-id');
    if (!user) fail('Entre com sua conta.', 401);
    const url = new URL(req.url),
      store = url.searchParams.get('store') || '';
    if (!store) fail('Escolha uma loja.');
    const member = await db
      .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
      .bind(store, user)
      .first();
    if (!member) fail('Sua conta não pertence a esta loja.', 403);
    const manage = ['owner', 'staff'].includes(member.role);
    const sr = await db.prepare('SELECT data FROM stores WHERE id=?').bind(store).first();
    if (!sr) fail('Loja não encontrada.', 404);

    if (req.method === 'GET') {
      // Jogadores recebem apenas o próprio saldo: sem custos, estoque ou outros clientes.
      if (!manage || url.searchParams.get('self') === '1') {
        const wallet = await db
          .prepare(
            `SELECT id,name,balance FROM shop_wallets
          WHERE store=? AND user=? AND unit='brl'`,
          )
          .bind(store, user)
          .first();
        const history = wallet
          ? await db
              .prepare(
                `SELECT id,delta,reason,created FROM
          shop_movements WHERE store=? AND entity=? AND unit='brl' AND applied=1
          ORDER BY created DESC,id DESC LIMIT 100`,
              )
              .bind(store, wallet.id)
              .all()
          : { results: [] };
        return json({ wallet, movements: history.results });
      }
      const page = integer(Number(url.searchParams.get('page') || 0), 1000000);
      const unit = url.searchParams.get('unit') || '';
      if (unit && !['stock', 'brl', 'event'].includes(unit)) fail('Extrato inválido.');
      const entity = url.searchParams.get('entity') || '';
      if (entity.length > 80) fail('Identificador inválido.');
      const where =
        'store=? AND applied=1' +
        (unit ? ' AND unit=?' : '') +
        (entity ? ' AND entity=?' : '');
      const args = [store, ...(unit ? [unit] : []), ...(entity ? [entity] : [])];
      const [products, wallets, history, count, members] = await Promise.all([
        db
          .prepare(
            'SELECT * FROM shop_products WHERE store=? ORDER BY name,id LIMIT 1000',
          )
          .bind(store)
          .all(),
        db
          .prepare('SELECT * FROM shop_wallets WHERE store=? ORDER BY name,id LIMIT 1001')
          .bind(store)
          .all(),
        db
          .prepare(
            `SELECT * FROM shop_movements WHERE ${where} ORDER BY created DESC,id DESC LIMIT 50 OFFSET ?`,
          )
          .bind(...args, page * 50)
          .all(),
        db
          .prepare(`SELECT count(*) AS n FROM shop_movements WHERE ${where}`)
          .bind(...args)
          .first(),
        db
          .prepare(
            `SELECT m.user,m.role,coalesce((SELECT r.name FROM registrations r
          WHERE r.store=m.store AND r.user=m.user ORDER BY r.created DESC LIMIT 1),m.user) AS name
          FROM store_members m WHERE m.store=? ORDER BY name LIMIT 1000`,
          )
          .bind(store)
          .all(),
      ]);
      const legacy = JSON.parse(sr.data).subscription?.eventCredits || 0;
      return json({
        products: products.results,
        customers: wallets.results.filter((w) => w.unit === 'brl'),
        system: wallets.results.find((w) => w.id === 'system') || {
          id: 'system',
          balance: legacy,
          imported: false,
        },
        members: members.results,
        movements: history.results,
        total: count.n,
        page,
        role: member.role,
      });
    }
    if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
    if (!manage)
      fail(
        'Somente proprietário ou funcionário pode gerenciar o estoque e créditos.',
        403,
      );
    if (req.headers.get('origin') && req.headers.get('origin') !== url.origin)
      fail('Origem inválida.', 403);
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 16000) fail('Dados grandes demais.', 413);
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      fail('JSON inválido.');
    }
    if (!b || typeof b !== 'object') fail('Dados inválidos.');
    const created = new Date().toISOString();
    if (b.action === 'save-product') {
      const id = text(b.id, 80),
        revision = integer(b.revision);
      const sku = text(b.sku, 40).toUpperCase();
      if (!/^[A-Z0-9_.-]+$/.test(sku))
        fail('SKU: use letras, números, ponto, hífen ou sublinhado.');
      const name = text(b.name),
        game = b.game;
      if (game !== 'other' && !Object.hasOwn(GAMES, game)) fail('Jogo inválido.');
      const values = [
        sku,
        name,
        game,
        text(b.category, 60),
        integer(b.cost),
        integer(b.price),
        integer(b.minimum, 1000000),
        b.active === true ? 1 : 0,
        created,
      ];
      const duplicate = await db
        .prepare('SELECT id FROM shop_products WHERE store=? AND sku=? AND id<>?')
        .bind(store, sku, id)
        .first();
      if (duplicate) fail('Já existe um produto com esse SKU.', 409);
      const result =
        revision === 0
          ? await db
              .prepare(
                `INSERT OR IGNORE INTO shop_products
          (sku,name,game,category,cost,price,minimum,active,updated,store,id)
          SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM shop_products WHERE store=?)<1000`,
              )
              .bind(...values, store, id, store)
              .run()
          : await db
              .prepare(
                `UPDATE shop_products SET sku=?,name=?,game=?,category=?,cost=?,price=?,
          minimum=?,active=?,updated=?,revision=revision+1 WHERE store=? AND id=? AND revision=?`,
              )
              .bind(...values, store, id, revision)
              .run();
      if (!result.meta.changes)
        fail(
          'Produto alterado em outra sessão, SKU repetido ou limite de 1.000 produtos atingido. Atualize os dados.',
          409,
        );
      return json({ ok: true, id });
    }
    if (b.action === 'save-customer') {
      const id = text(b.id, 80),
        name = text(b.name),
        revision = integer(b.revision);
      if (id === 'system') fail('Identificador reservado.');
      const account = b.user ? text(b.user, 120) : null;
      if (
        account &&
        !(await db
          .prepare('SELECT user FROM store_members WHERE store=? AND user=?')
          .bind(store, account)
          .first())
      )
        fail('Vincule apenas uma conta que já participa da loja.');
      const old = await db
        .prepare('SELECT * FROM shop_wallets WHERE store=? AND id=?')
        .bind(store, id)
        .first();
      // O vínculo só pode ser definido na criação. Isso evita transferir saldo e
      // histórico de uma pessoa para outra por uma edição acidental de cadastro.
      if (old && old.user !== account)
        fail('O vínculo com a conta não pode ser alterado.');
      if (
        account &&
        (await db
          .prepare('SELECT id FROM shop_wallets WHERE store=? AND user=? AND id<>?')
          .bind(store, account, id)
          .first())
      )
        fail('Esta conta já tem um cadastro de créditos.', 409);
      const result =
        revision === 0
          ? await db
              .prepare(
                `INSERT OR IGNORE INTO shop_wallets(store,id,name,user,unit,updated)
          SELECT ?,?,?,?,'brl',? WHERE (SELECT count(*) FROM shop_wallets WHERE store=? AND unit='brl')<1000`,
              )
              .bind(store, id, name, account, created, store)
              .run()
          : await db
              .prepare(
                `UPDATE shop_wallets SET name=?,revision=revision+1,updated=?
          WHERE store=? AND id=? AND unit='brl' AND revision=?`,
              )
              .bind(name, created, store, id, revision)
              .run();
      if (!result.meta.changes)
        fail(
          'Cadastro alterado em outra sessão, conta repetida ou limite de clientes atingido. Atualize os dados.',
          409,
        );
      return json({ ok: true, id });
    }
    if (!['stock', 'credit'].includes(b.action)) fail('Ação inválida.');
    const unit = b.action === 'stock' ? 'stock' : b.unit;
    if (b.action === 'credit' && !['brl', 'event'].includes(unit))
      fail('Tipo de crédito inválido.');
    if (!['stock', 'brl', 'event'].includes(unit)) fail('Tipo de crédito inválido.');
    if (unit === 'event' && member.role !== 'owner')
      fail('Somente o proprietário gerencia créditos do sistema.', 403);
    const entity = unit === 'event' ? 'system' : text(b.entity, 80);
    if (unit === 'brl' && entity === 'system') fail('Tipo de carteira inválido.');
    const id = text(b.requestId, 80);
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(id) || id === 'system-opening')
      fail('Identificador de lançamento inválido.');
    if (!Number.isSafeInteger(b.delta) || b.delta === 0 || Math.abs(b.delta) > 1000000000)
      fail('Informe uma quantidade válida, diferente de zero.');
    const reason = text(b.reason, 240),
      delta = b.delta;
    const fingerprint = JSON.stringify({ entity, unit, delta, reason, actor: user });
    const previous = await db
      .prepare('SELECT fingerprint FROM shop_movements WHERE store=? AND id=?')
      .bind(store, id)
      .first();
    if (previous) {
      if (previous.fingerprint !== fingerprint)
        fail('Esse lançamento já foi usado com outros dados.', 409);
      return json({ ok: true, repeated: true });
    }
    const table = unit === 'stock' ? 'shop_products' : 'shop_wallets';
    const column = unit === 'stock' ? 'stock' : 'balance';
    // Os nomes SQL acima são constantes internas; dados do usuário usam bind().
    // A movimentação só entra se houver saldo e entidade ativa. O batch aplica
    // o saldo e marca o lançamento juntos; repetir o requestId não duplica débito.
    const steps = unit === 'event' ? systemOpening(db, store, user, created) : [];
    steps.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO shop_movements
        (store,id,entity,unit,delta,reason,actor,created,fingerprint)
        SELECT ?,?,?,?,?,?,?,?,? FROM ${table} WHERE store=? AND id=?
        AND ${column}+? BETWEEN 0 AND 1000000000` +
            (unit === 'stock' ? ' AND active=1' : ' AND unit=?'),
        )
        .bind(
          store,
          id,
          entity,
          unit,
          delta,
          reason,
          user,
          created,
          fingerprint,
          store,
          entity,
          delta,
          ...(unit === 'stock' ? [] : [unit]),
        ),
      db
        .prepare(
          `UPDATE ${table} SET ${column}=${column}+?,revision=revision+1,updated=?
        WHERE store=? AND id=? AND EXISTS(SELECT 1 FROM shop_movements
        WHERE store=? AND id=? AND fingerprint=? AND applied=0)`,
        )
        .bind(delta, created, store, entity, store, id, fingerprint),
      db
        .prepare(
          'UPDATE shop_movements SET applied=1 WHERE store=? AND id=? AND fingerprint=? AND applied=0',
        )
        .bind(store, id, fingerprint),
    );
    await db.batch(steps);
    const saved = await db
      .prepare('SELECT fingerprint,applied FROM shop_movements WHERE store=? AND id=?')
      .bind(store, id)
      .first();
    if (!saved || saved.fingerprint !== fingerprint || !saved.applied)
      fail(
        'Saldo ou estoque insuficiente, limite excedido, cadastro inexistente ou produto inativo.',
        409,
      );
    return json({ ok: true });
  } catch (e) {
    if (e.status) return json({ error: e.message }, e.status);
    console.error('shop-service:', e);
    return json(
      { error: 'Não foi possível concluir. Atualize os dados e tente novamente.' },
      500,
    );
  }
}
