/* Catálogo de referência, separado do estoque comercial. Importar cria somente
 * cadastros inativos, com custo/preço/quantidade zero. Nunca cria uma compra. */
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

export function initializeCatalog(sqlite, file) {
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const p of catalog.items) {
    if (!p.name || p.name.length > 120 || !p.category || p.category.length > 60 ||
        !/^[A-Z0-9_.-]{1,40}$/.test(p.sku) || !['other','pokemon'].includes(p.game))
      throw Error('Cadastro inválido no catálogo distribuído: ' + p.id);
  }
  sqlite.exec(`CREATE TABLE IF NOT EXISTS desktop_catalog_items(
    id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS desktop_catalog_links(
    store TEXT NOT NULL, product_id TEXT NOT NULL, catalog_id TEXT NOT NULL,
    data TEXT NOT NULL, PRIMARY KEY(store,product_id), UNIQUE(store,catalog_id));`);
  const put = sqlite.prepare('INSERT INTO desktop_catalog_items VALUES(?,?)');
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    // Atualiza apenas a biblioteca. Cadastros importados preservam seu snapshot.
    sqlite.exec('DELETE FROM desktop_catalog_items');
    for (const item of catalog.items) put.run(item.id, JSON.stringify(item));
    sqlite.exec('COMMIT');
  } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  return catalog;
}

export function catalogProducts(sqlite, store, result) {
  const links = new Map(sqlite.prepare(
    'SELECT product_id,data FROM desktop_catalog_links WHERE store=?',
  ).all(store).map(r => [r.product_id, JSON.parse(r.data)]));
  return { ...result, products: result.products.map(p => {
    const item = links.get(p.id);
    return { ...p, brand: item?.brand || '', ean: item?.ean || '',
      catalogRegion: item ? Object.keys(item.regions).join(' / ') : '',
      catalogSource: item?.source || '', catalogChecked: item?.checked || '',
      catalogAvailability: item?.availability || '', catalogData: item || {} };
  }) };
}

export function importCatalog(sqlite, store, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000 ||
      ids.some(id => typeof id !== 'string')) throw Error('Selecione os produtos do catálogo.');
  const unique = [...new Set(ids)];
  const rows = unique.map(id => {
    const row = sqlite.prepare('SELECT data FROM desktop_catalog_items WHERE id=?').get(id);
    if (!row) throw Error('Produto não encontrado no catálogo: ' + id);
    return JSON.parse(row.data);
  });
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const existing = sqlite.prepare('SELECT id,sku FROM shop_products WHERE store=?').all(store);
    const skus = new Set(existing.map(p => p.sku.toUpperCase()));
    const links = sqlite.prepare('SELECT catalog_id,data FROM desktop_catalog_links WHERE store=?').all(store);
    const linked = new Set(links.map(p => p.catalog_id));
    // Evita também duplicar o mesmo EAN em versões futuras da biblioteca.
    const eans = new Set(links.map(p => JSON.parse(p.data).ean).filter(Boolean).map(normalizeEan));
    const fresh = rows.filter(p => !linked.has(p.id) && !skus.has(p.sku) &&
      (!p.ean || !eans.has(normalizeEan(p.ean))));
    if (existing.length + fresh.length > 1000)
      throw Error('A seleção excede o limite de 1.000 produtos da loja. Reduza a seleção.');
    const insert = sqlite.prepare(`INSERT INTO shop_products
      (store,id,sku,name,game,category,cost,price,stock,minimum,active,updated)
      VALUES(?,?,?,?,?,?,0,0,0,0,0,?)`);
    const link = sqlite.prepare('INSERT INTO desktop_catalog_links VALUES(?,?,?,?)');
    const now = new Date().toISOString();
    for (const item of fresh) {
      const id = randomUUID();
      insert.run(store,id,item.sku,item.name,item.game,item.category,now);
      link.run(store,id,item.id,JSON.stringify(item));
    }
    sqlite.exec('COMMIT');
    return { ok: true, added: fresh.length, skipped: rows.length - fresh.length };
  } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
}
const normalizeEan = value => String(value).padStart(14, '0');
