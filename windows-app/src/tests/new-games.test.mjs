import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDesktop } from './test-desktop.mjs';
import { swissStandings, GAMES, nextSwissRound } from '../build/Avalon Tournament Store Manager/core/swiss-core.mjs';
import { recommendedCut, swissComplete } from '../build/Avalon Tournament Store Manager/core/top-cut.mjs';
import { validateEvent } from '../build/Avalon Tournament Store Manager/core/ranking.mjs';
const approx=(a,b)=>assert(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test('Magic, Riftbound e Gundam: suíço, placar por jogos, desempates próprios, corte e ranking',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-eight-games-'));const app=createDesktop(path.join(folder,'test.sqlite'));
 try{
  const store=(await app.dispatch({command:'create-store',name:'Loja oito jogos'})).id;
  const call=b=>app.dispatch({store,month:'2026-11',...b});
  assert.equal(Object.keys((await call({command:'info'})).games).length,8);
  for(const game of ['magic','riftbound','gundam']){
   const params={game,name:'Copa '+game,location:'Loja',date:'2026-11-26',capacity:16,rounds:4,minutes:GAMES[game].minutes,format:GAMES[game].formats[0],cutSize:2,expectedPlayers:16,cutMinutes:game==='magic'?90:game==='gundam'?60:0,finalMinutes:0,reference:'Regulamento local não-Premier de teste',rulesReference:'Regulamento local não-Premier de teste',percentageModel:'wins',stopAtUndefeated:true};
   await assert.rejects(call({command:'create-event',...params,rulesReference:''}),/regulamento/);
   const id=(await call({command:'create-event',...params})).id;
   const event=b=>call({game,id,...b});
   await event({command:'add-players',players:Array.from({length:16},(_,i)=>({name:'Pessoa '+i,rankingId:'P-'+i}))});
   await event({command:'start-event'});
   for(let round=1;round<=4;round++){
    await event({command:'next-round'});
    let detail=await event({command:'event-detail'});
    for(const m of detail.event.matches.filter(m=>m.round===round)){
     if(round===1 && m.table===1){
      await assert.rejects(event({command:'result',round,table:m.table,result:'double',gamesA:2,gamesB:0,gameDraws:0}));
      if(game!=='gundam'){
       await assert.rejects(event({command:'result',round,table:m.table,result:'a'}),/placar/);
       await assert.rejects(event({command:'result',round,table:m.table,result:'a',gamesA:0,gamesB:2,gameDraws:0}),/incompatível/);
      }
     }
     const draw=round===4&&m.table===8;
     await event({command:'result',round,table:m.table,result:draw?'draw':'a',gamesA:draw?1:2,gamesB:draw?1:0,gameDraws:draw?1:0});
    }
   }
   let detail=await event({command:'event-detail'});
   assert(detail.standings.every(p=>p.tb1&&p.tb2));
   if(game==='magic')assert(detail.standings.every(p=>p.gw>=0.33));
   if(game==='riftbound'||game==='gundam'){
    if(detail.standings.some(p=>p.tied)){
     await event({command:'resolve-final-ties'});detail=await event({command:'event-detail'});
     assert.equal(new Set(detail.event.tieOrder).size,16);assert(detail.standings.every(p=>!p.tied));
     const saved=[...detail.event.tieOrder];assert.deepEqual((await event({command:'event-detail'})).event.tieOrder,saved);
     await assert.rejects(event({command:'resolve-final-ties'}),/já/);
    }
   }
   const expectedPoints=new Map(detail.standings.map(p=>[p.id,p.points]));
   await assert.rejects(event({command:'finish-event'}),/Top Cut/);
   await event({command:'open-cut',seeds:detail.standings.slice(0,2).map(p=>p.id),approval:'Classificação e empates revisados pelo juiz'});
   await assert.rejects(event({command:'result',round:5,table:1,result:'draw',gamesA:1,gamesB:1,gameDraws:1}));
   await event({command:'result',round:5,table:1,result:'b',gamesA:1,gamesB:2,gameDraws:0});
   await event({command:'finish-event'});
   const ranking=await event({command:'ranking'});assert.equal(ranking.eventCount,1);assert.equal(ranking.standings.length,16);
   detail=await event({command:'event-detail'});
   for(const p of detail.event.players)assert.equal(ranking.standings.find(r=>r.rankingId===p.rankingId).points,expectedPoints.get(p.id));
   const pub=await event({command:'publication-data'});assert.equal(pub.gameName,GAMES[game].name);assert(pub.championName);
   await call({command:'shop',body:{action:'save-product',id:'product-'+game,revision:0,name:'Booster '+game,sku:game,game,category:'Booster',cost:100,price:200,minimum:1,active:true}});
  }
 }finally{app.close();assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir())+path.sep+'avalon-eight-games-'));fs.rmSync(folder,{recursive:true,force:true});}
});
test('Fórmulas oficiais de Magic e Gundam; convenções explícitas Riftbound; encerramento antecipado',()=>{
 const e={id:'metrics',name:'Métricas',location:'Loja',game:'magic',format:'Standard',date:'2026-11-26',time:'14:00',status:'live',capacity:8,rounds:3,roundMinutes:50,rulesReference:'Regulamento de teste',players:Array.from({length:8},(_,i)=>({id:'p'+i,name:'P'+i})),matches:[
  {round:1,table:1,a:'p0',b:'p1',result:'a',gamesA:2,gamesB:1,gameDraws:0},
  {round:1,table:2,a:'p2',b:'p3',result:'draw',gamesA:0,gamesB:0,gameDraws:3},
  {round:1,table:3,a:'p4',b:'p5',result:'b',gamesA:0,gamesB:2,gameDraws:0},
  {round:1,table:4,a:'p6',b:'p7',result:'a',gamesA:2,gamesB:0,gameDraws:1},
 ]};
 validateEvent(e);const mtg=swissStandings(e);const p0=mtg.find(p=>p.id==='p0'),p1=mtg.find(p=>p.id==='p1'),p2=mtg.find(p=>p.id==='p2');
 approx(p0.omw,0.33);approx(p0.gw,2/3);approx(p0.ogw,1/3);approx(p1.gw,1/3);approx(p2.gw,1/3);
 const rift={...e,game:'riftbound',format:'Standard Constructed',percentageModel:'wins'};
 approx(swissStandings(rift).find(p=>p.id==='p0').omw,0);approx(swissStandings(rift).find(p=>p.id==='p2').gw,0);
 approx(swissStandings({...rift,percentageModel:'points33'}).find(p=>p.id==='p0').omw,0.33);
 const gundam={...e,game:'gundam',format:'Construído',roundMinutes:30,stopAtUndefeated:true,players:e.players.slice(0,4),matches:[
 {round:1,table:1,a:'p0',b:'p1',result:'a'},{round:1,table:2,a:'p2',b:'p3',result:'a'},
 {round:2,table:1,a:'p0',b:'p2',result:'a'},{round:2,table:2,a:'p1',b:'p3',result:'a'}]};
 validateEvent(gundam);assert(swissComplete(gundam));assert.throws(()=>nextSwissRound(gundam),/invicto/);
 assert(!swissComplete({...gundam,stopAtUndefeated:false}));
 const gs=swissStandings(gundam);approx(gs.find(p=>p.id==='p0').mw,1);approx(gs.find(p=>p.id==='p0').omw,0.5);
 const bye={...gundam,players:gundam.players.slice(0,3),matches:[{round:1,table:1,a:'p0',b:null,result:'bye'},{round:1,table:2,a:'p1',b:'p2',result:'a'}]};
 approx(swissStandings(bye).find(p=>p.id==='p0').mw,0.33);
 assert.deepEqual(recommendedCut('magic',32),{rounds:5,size:8});assert.equal(recommendedCut('riftbound',32),null);
 assert.deepEqual(recommendedCut('gundam',32),{rounds:5,size:4});
});
