import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/product-catalog.json')));
const output = path.resolve(root, '../outputs/Avalon-Windows');
fs.mkdirSync(output, { recursive: true });
const filename = path.join(output, 'Avalon-Catalogo-Produtos-2026-11-28.sqlite');
const db = new DatabaseSync(filename);
db.exec(`BEGIN IMMEDIATE;
  CREATE TABLE IF NOT EXISTS categories(name TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, sku TEXT UNIQUE,
    name TEXT, game TEXT, family TEXT, category TEXT REFERENCES categories(name),
    brand TEXT, ean TEXT, unit TEXT, source TEXT, source_name TEXT,
    checked TEXT, availability TEXT, notes TEXT);
  CREATE TABLE IF NOT EXISTS product_regions(product_id TEXT REFERENCES products(id),
    region TEXT, status TEXT, PRIMARY KEY(product_id,region));
  CREATE TABLE IF NOT EXISTS supplier_references(product_id TEXT REFERENCES products(id),
    data TEXT);
  DELETE FROM product_regions; DELETE FROM supplier_references;
  DELETE FROM products; DELETE FROM categories;`);
const category = db.prepare('INSERT OR IGNORE INTO categories VALUES(?)');
const product = db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const region = db.prepare('INSERT INTO product_regions VALUES(?,?,?)');
const supplier = db.prepare('INSERT INTO supplier_references VALUES(?,?)');
for (const p of data.items) {
  category.run(p.category);
  product.run(...['id','sku','name','game','family','category','brand','ean','unit',
    'source','sourceName','checked','availability','notes'].map(k => p[k] || ''));
  for (const [uf, status] of Object.entries(p.regions)) region.run(p.id,uf,status);
  for (const offer of p.supplierOffers) supplier.run(p.id,JSON.stringify(offer));
}
db.exec('COMMIT');
console.log(JSON.stringify({ filename, products: db.prepare('SELECT count(*) n FROM products').get().n,
  integrity: db.prepare('PRAGMA integrity_check').get() }));
db.close();
fs.copyFileSync(path.join(root,'data/product-catalog.json'), path.join(output,'Avalon-Catalogo-Produtos-2026-11-28.json'));
fs.copyFileSync(path.join(root,'CATALOGO-PRODUTOS.txt'), path.join(output,'CATALOGO-PRODUTOS.txt'));
