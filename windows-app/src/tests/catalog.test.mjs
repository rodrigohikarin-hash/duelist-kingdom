import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { createDesktop } from './test-desktop.mjs';

test('Catálogo por categoria: importação idempotente, preservação de preço/estoque e isolamento por loja', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-catalog-'));
  const filename = path.join(folder, 'store.sqlite');
  let app = createDesktop(filename);
  try {
    const catalog = await app.dispatch({command:'product-catalog'});
    assert.equal(catalog.items.length,249);
    assert.equal(new Set(catalog.items.map(p=>p.category)).size,15);
    assert.equal(catalog.items.filter(p=>p.game==='pokemon').length,24);
    assert.equal(catalog.items.filter(p=>p.regions.PR==='Listado no portfólio PR').length,219);
    for (const p of catalog.items) {
      assert.ok(p.name.length<=120 && p.category.length<=60 && p.sku.length<=40);
      assert.ok(p.source.startsWith('https://') && p.checked==='2026-11-28');
      if(p.regions.AM) assert.match(p.regions.AM,/confirmar/);
    }
    const store = (await app.dispatch({command:'create-store',name:'Loja PR'})).id;
    const second = (await app.dispatch({command:'create-store',name:'Loja AM'})).id;
    const call = body => app.dispatch({store,...body});
    const ids = catalog.items.map(p=>p.id);
    await assert.rejects(app.dispatch({command:'import-product-catalog',store:'inexistente',ids}));
    await assert.rejects(call({command:'import-product-catalog',ids:[ids[0],'INVALID']}));
    assert.equal((await call({command:'shop'})).products.length,0);
    assert.equal((await call({command:'import-product-catalog',ids})).added,249);
    let shop = await call({command:'shop'});
    assert.ok(shop.products.every(p=>p.stock===0 && p.price===0 && p.cost===0 && p.active===0));
    assert.ok(shop.products.every(p=>p.catalogSource && p.catalogData.notes));
    const item = shop.products[0];
    await call({command:'shop',body:{action:'save-product',...item,revision:item.revision,
      name:'Nome ajustado pela loja',price:999,cost:499,minimum:2,active:true}});
    await call({command:'shop',body:{action:'stock',entity:item.id,delta:7,
      reason:'Compra real para teste',requestId:randomUUID()}});
    assert.equal((await call({command:'import-product-catalog',ids})).added,0);
    shop = await call({command:'shop'});
    const changed = shop.products.find(p=>p.id===item.id);
    assert.equal(changed.price,999); assert.equal(changed.cost,499);
    assert.equal(changed.stock,7); assert.equal(changed.name,'Nome ajustado pela loja');
    assert.ok(changed.catalogData.source);
    assert.equal((await app.dispatch({command:'shop',store:second})).products.length,0);
    assert.equal((await app.dispatch({command:'import-product-catalog',store:second,ids:[ids[0]]})).added,1);
    // Exceder capacidade recusa todo o lote sem deixar importação parcial.
    const capped = (await app.dispatch({command:'create-store',name:'Loja cheia'})).id;
    const direct = new DatabaseSync(filename);
    try {
      direct.exec('BEGIN IMMEDIATE');
      for(let i=0;i<800;i++) direct.prepare(`INSERT INTO shop_products
        (store,id,sku,name,game,category,cost,price,updated) VALUES(?,?,?,'Manual','other','Outros',0,0,'2026-11-28')`).run(capped,'p'+i,'S'+i);
      direct.exec('COMMIT');
    } finally { direct.close(); }
    await assert.rejects(app.dispatch({command:'import-product-catalog',store:capped,ids}),/1.000/);
    assert.equal((await app.dispatch({command:'shop',store:capped})).products.length,800);
    const backup = path.join(folder,'backup.sqlite');
    await call({command:'backup',path:backup});
    await call({command:'restore',path:backup});
    app = createDesktop(filename);
    assert.equal((await call({command:'import-product-catalog',ids})).added,0);
    assert.equal((await call({command:'shop'})).products.find(p=>p.id===item.id).stock,7);
  } finally { app.close(); fs.rmSync(folder,{recursive:true,force:true}); }
});
