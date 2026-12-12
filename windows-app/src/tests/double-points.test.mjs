import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createDesktop } from './test-desktop.mjs';
const tree=JSON.parse(fs.readFileSync('tests/fixtures/pokemon-184-tree.json','utf8'));
test('Bônus 2x: importação idempotente, pontos sem duplicar vitórias, arquivo JSON e persistência',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-double-test-'));const file=path.join(folder,'test.sqlite');let app=createDesktop(file);
 try{
  const store=(await app.dispatch({command:'create-store',name:'Teste pontos'})).id;
  const call=b=>app.dispatch({store,game:'pokemon',month:'2026-11',...b});
  const preview=await call({command:'preview-tdf',tree,doublePoints:true});assert.match(preview.preview,/Ranking mensal: 2x/);
  assert.equal((await call({command:'events'})).events.length,0);
  const imported=await call({command:'import-tdf',tree,doublePoints:true});
  const detail=await call({command:'event-detail',id:imported.id});
  const monthly=await call({command:'ranking'});assert.equal(monthly.doublePointEvents,1);
  assert.equal(monthly.standings.reduce((n,p)=>n+p.points,0),188);
  for(const row of detail.standings){
   const ranked=monthly.standings.find(p=>p.rankingId===row.rankingId);
   assert.equal(ranked.points,row.points*2);assert.equal(ranked.wins,row.wins);assert.equal(ranked.draws,row.draws);assert.equal(ranked.losses,row.losses);
  }
  assert.equal(detail.standings[0].points,10);assert.equal(detail.standings[0].rank,1);
  await call({command:'import-tdf',tree,doublePoints:true});assert.equal((await call({command:'ranking'})).standings.reduce((n,p)=>n+p.points,0),188);
  assert.equal((await call({command:'publication-data',id:imported.id})).monthly.doublePointEvents,1);
  const exported=await call({command:'export-events'});assert.equal(exported.events[0].monthlyPointsMultiplier,2);
  const second=(await call({command:'create-store',name:'Outra loja'})).id;
  await call({command:'import-events',store:second,json:JSON.stringify(exported),doublePoints:true});
  assert.equal((await call({command:'ranking',store:second})).standings.reduce((n,p)=>n+p.points,0),188,'nunca vira 4x');
  const bad=structuredClone(exported);bad.events[0].id='bad';bad.events[0].monthlyPointsMultiplier=3;
  await assert.rejects(call({command:'import-events',json:JSON.stringify(bad)}));
  await assert.rejects(call({command:'preview-tdf',tree,doublePoints:'true'}));
  app.close();app=createDesktop(file);assert.equal((await call({command:'ranking'})).standings.reduce((n,p)=>n+p.points,0),188);
  const third=(await call({command:'create-store',name:'Normal'})).id;
  await call({command:'import-tdf',store:third,tree,doublePoints:false});assert.equal((await call({command:'ranking',store:third})).standings.reduce((n,p)=>n+p.points,0),94);
 }finally{app.close();assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir())+path.sep+'avalon-double-test-'));fs.rmSync(folder,{recursive:true,force:true});}
});
