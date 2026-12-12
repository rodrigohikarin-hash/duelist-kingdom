import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { convertTdf } from '../build/Avalon Tournament Store Manager/tdf-import.mjs';
import { createDesktop } from './test-desktop.mjs';
const input=JSON.parse(fs.readFileSync('tests/fixtures/pokemon-184-tree.json','utf8'));
const child=(n,name)=>n.children.find(c=>c.name===name);
const firstRound=t=>child(child(child(t,'pods').children[0],'rounds'),'round');

test('TDF Pokémon 1.84: 17 jogadores, 34 mesas, categorias originais, byes e desistência',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-tom-test-'));
 let app=createDesktop(path.join(folder,'test.sqlite'));
 try {
  const converted=convertTdf(input,'pokemon'),e=converted.event;
  assert.equal(e.date,'2026-11-12');assert.equal(e.time,'19:48');assert.equal(e.players.length,17);
  assert.equal(e.rounds,4);assert.equal(e.matches.length,34);
  assert.equal(e.matches.filter(m=>m.result==='bye').length,2);
  assert.equal(e.matches.filter(m=>m.result==='draw').length,8);
  assert.equal(e.sourceImport.drops.length,1);
  assert.deepEqual([...new Set(e.sourceImport.placements.map(p=>p.category))],['2','1','0']);
  assert(e.matches.filter(m=>m.result==='bye').every(m=>m.table===9&&m.b===null));
  assert(!JSON.stringify(e).includes('birthdate'));assert(!JSON.stringify(e).includes('popid'));
  assert.throws(()=>convertTdf(input,'yugioh'),/difere/);
  const store=(await app.dispatch({command:'create-store',name:'Loja de teste'})).id;
  const call=b=>app.dispatch({store,game:'pokemon',...b});
  const preview=await call({command:'preview-tdf',tree:input});
  assert.match(preview.preview,/CLASSIFICAÇÃO ORIGINAL POR CATEGORIA/);assert.match(preview.preview,/DESISTÊNCIAS/);
  assert.equal((await call({command:'events'})).events.length,0);
  assert.equal((await call({command:'import-tdf',tree:input})).imported,1);
  assert.equal((await call({command:'import-tdf',tree:input})).skipped,1);
  const details=await call({command:'event-detail',id:e.id});
  assert.deepEqual(details.standings.map(r=>[r.id,r.rank,r.sourceCategory]),e.sourceImport.placements.map(p=>[p.id,p.place,p.category]));
  assert.equal(details.standings[0].points,10);
  const monthly=await call({command:'ranking',month:'2026-11'});
  assert.equal(monthly.eventCount,1);assert.equal(monthly.standings.length,17);
  assert.equal(monthly.standings.reduce((sum,r)=>sum+r.points,0),94);
  assert.equal((await call({command:'publication-data',id:e.id})).eventStandings[0].sourceCategory,'2');
  await assert.rejects(call({command:'reopen-event',id:e.id}),/histórico/);
  app.close();app=createDesktop(path.join(folder,'test.sqlite'));
  assert.equal((await call({command:'event-detail',id:e.id})).event.sourceImport.placements.length,17);
  const cases=[
   t=>t.attrs.stage='4',
   t=>t.attrs.gametype='VIDEO_GAME',
   t=>child(firstRound(t),'matches').children[1].attrs.outcome='4',
   t=>child(firstRound(t),'matches').children[1].children.find(n=>n.name==='player1').attrs.userid='99999999',
   t=>child(t,'standings').children[0].children.pop(),
   t=>child(t,'finalsoptions').children[0].children.find(n=>n.name==='cut').text='4',
   t=>child(t,'players').children.forEach(p=>p.children=p.children.filter(n=>n.name!=='dropped')),
   t=>child(t,'data').children.find(n=>n.name==='startdate').text='02/30/2026',
   t=>child(firstRound(t),'matches').children[1].attrs.outcome='0',
  ];
  for(const mutate of cases){
   const tree=structuredClone(input);mutate(tree);
   await assert.rejects(call({command:'import-tdf',tree}));
   assert.equal((await call({command:'events'})).events.length,1);
  }
  const corrected=structuredClone(input);child(firstRound(corrected),'matches').children[1].attrs.outcome='2';
  assert.equal(convertTdf(corrected,'pokemon').event.id,e.id,'alteração de resultado não duplica evento histórico');
 }finally{
  app.close();assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir())+path.sep+'avalon-tom-test-'));
  fs.rmSync(folder,{recursive:true,force:true});
 }
});
