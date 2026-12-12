/* Contrato de sincronização: loja inteira, revisão única e valores em centavos.
 * Identidades de acesso, chave trial e contador de licenças nunca são enviados. */
import { createHash } from 'node:crypto';
import { validateEvent } from './core/ranking.mjs';
export const TABLES = {
  tournaments:'owner_id', shop_products:'store', shop_wallets:'store',
  shop_movements:'store', registrations:'store', loyalty_ledger:'store',
  store_records:'store', desktop_allocation_settings:'store',
  desktop_prize_awards:'store', desktop_player_wallets:'store',
  desktop_catalog_links:'store',
};
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function readSnapshot(sqlite, store) {
  const profile=sqlite.prepare('SELECT data FROM stores WHERE id=?').get(store);
  if(!profile) throw Error('Loja não encontrada.');
  const tables={};
  for(const [table,scope] of Object.entries(TABLES)) {
    tables[table]=sqlite.prepare(`SELECT * FROM ${table} WHERE ${scope}=?`).all(store).map(row=>{
      const copy={...row}; delete copy[scope]; return copy;
    }).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'));
  }
  return {version:1,profile:JSON.parse(profile.data),tables};
}
export function validateSnapshot(snapshot) {
  if(!snapshot || snapshot.version!==1 || !snapshot.tables || !snapshot.profile ||
    typeof snapshot.profile.name!=='string' || !snapshot.profile.name.trim() || snapshot.profile.name.length>80)
    throw Error('Formato de sincronização inválido.');
  if(Buffer.byteLength(JSON.stringify(snapshot))>3_000_000) throw Error('A loja ultrapassa o limite de 3 MB desta sincronização.');
  if(Object.keys(snapshot.tables).some(k=>!Object.hasOwn(TABLES,k))) throw Error('Tabela de sincronização desconhecida.');
  for(const table of Object.keys(TABLES)) {
    const rows=snapshot.tables[table];
    if(!Array.isArray(rows)||rows.length>20000||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r))) throw Error('Tabela inválida: '+table);
    if(rows.some(r=>Object.hasOwn(r,'store')||Object.hasOwn(r,'owner_id'))) throw Error('Escopo remoto inválido.');
    const ids=rows.filter(r=>r.id!==undefined).map(r=>r.id);
    if(new Set(ids).size!==ids.length) throw Error('Identificador repetido em '+table);
  }
  if(snapshot.tables.shop_products.length>1000) throw Error('Limite de produtos excedido.');
  for(const row of snapshot.tables.tournaments) {
    const event=JSON.parse(row.data); validateEvent(event);
    if(event.id!==row.id||event.status!==row.status||event.date!==row.event_date||event.name!==row.name) throw Error('Torneio inconsistente.');
  }
  for(const table of ['shop_wallets','shop_products']) for(const row of snapshot.tables[table]) {
    for(const field of table==='shop_wallets'?['balance']:['stock','price','cost','minimum'])
      if(!Number.isSafeInteger(row[field])||row[field]<0||row[field]>1e9) throw Error('Saldo ou estoque inválido.');
    if(!row.id||typeof row.name!=='string'||!row.name.trim()||row.name.length>120)throw Error('Cadastro inválido.');
    if(table==='shop_wallets'&&!['event','brl'].includes(row.unit))throw Error('Unidade de crédito inválida.');
  }
  for(const row of snapshot.tables.shop_movements)
    if(!row.id||!['event','brl','stock'].includes(row.unit)||!Number.isSafeInteger(row.delta)||Math.abs(row.delta)>1e9||row.applied!==1)
      throw Error('Lançamento financeiro inválido.');
  for(const m of snapshot.tables.shop_movements) {
    const target=m.unit==='stock'?snapshot.tables.shop_products:snapshot.tables.shop_wallets;
    if(!target.some(r=>r.id===m.entity&&(m.unit==='stock'||r.unit===m.unit)))throw Error('Lançamento sem cadastro correspondente.');
  }
  return snapshot;
}
export function applySnapshot(sqlite,store,snapshot) {
  validateSnapshot(snapshot);
  const before=readSnapshot(sqlite,store);
  validateTransition(before,snapshot);
  // As colunas aceitas vêm do banco local, nunca de SQL recebido pela internet.
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    for(const [table,scope] of Object.entries(TABLES)) {
      const columns=sqlite.prepare(`PRAGMA table_info(${table})`).all().map(c=>c.name);
      const allowed=columns.filter(c=>c!==scope);
      sqlite.prepare(`DELETE FROM ${table} WHERE ${scope}=?`).run(store);
      for(const row of snapshot.tables[table]) {
        if(Object.keys(row).some(k=>!allowed.includes(k))) throw Error('Versão de dados incompatível: '+table);
        const statement=sqlite.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`);
        statement.run(...columns.map(c=>c===scope?store:row[c]??null));
      }
    }
    sqlite.prepare('UPDATE stores SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(snapshot.profile),store);
    sqlite.exec('COMMIT');
  } catch(error) { sqlite.exec('ROLLBACK'); throw error; }
}

export function validateTransition(before,snapshot) {
  validateSnapshot(snapshot);
  // Histórico financeiro é imutável. Crédito novo deve ter lançamento novo.
  for(const table of ['shop_movements','desktop_prize_awards']) {
    const key=r=>String(r.id||r.event_id);
    const incoming=new Map(snapshot.tables[table].map(r=>[key(r),JSON.stringify(r)]));
    for(const row of before.tables[table]) if(incoming.get(key(row))!==JSON.stringify(row))
      throw Error('Conflito no histórico de créditos. Nenhum saldo foi substituído.');
  }
  const oldMovements=new Set(before.tables.shop_movements.map(m=>m.id));
  const added=snapshot.tables.shop_movements.filter(m=>!oldMovements.has(m.id));
  for(const [table,field,unit] of [['shop_wallets','balance',null],['shop_products','stock','stock']]) {
    const previous=new Map(before.tables[table].map(r=>[r.id,r]));
    const next=new Map(snapshot.tables[table].map(r=>[r.id,r]));
    for(const id of previous.keys()) if(!next.has(id)) throw Error('Não é permitido apagar cadastros durante a sincronização.');
    for(const row of next.values()) {
      if(table==='shop_wallets'&&previous.has(row.id)&&previous.get(row.id).unit!==row.unit)throw Error('A unidade de uma carteira não pode ser alterada.');
      const delta=added.filter(m=>m.entity===row.id&&m.unit===(unit||row.unit)).reduce((sum,m)=>sum+m.delta,0);
      if(row[field]!==((previous.get(row.id)||{})[field]||0)+delta)
        throw Error('Saldo ou estoque sem lançamento correspondente. Nenhum dado foi alterado.');
    }
  }
  for(const award of before.tables.desktop_prize_awards) {
    const old=before.tables.tournaments.find(e=>e.id===award.event_id);
    const next=snapshot.tables.tournaments.find(e=>e.id===award.event_id);
    if(old&&(!next||old.data!==next.data))throw Error('Resultados já vinculados à premiação antiga devem ser preservados.');
  }
}
