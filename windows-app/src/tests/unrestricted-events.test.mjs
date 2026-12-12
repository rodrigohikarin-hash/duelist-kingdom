import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createDesktop} from '../build/Avalon Tournament Store Manager/backend.mjs';
  const event=(game,id,status='done')=>({id,name:'Evento '+id,location:'Loja',game,date:'2026-11-28',time:'14:00',rounds:1,capacity:8,roundMinutes:game==='gundam'?30:game==='riftbound'?60:50,format:game==='yugioh'?'Advanced':game==='pokemon'||game==='magic'?'Standard':game==='lorcana'?'Core Constructed':game==='riftbound'?'Standard Constructed':'Construído',structure:'swiss',status,rulesReference:'Evento local de demonstração',percentageModel:'wins',stopAtUndefeated:false,players:Array.from({length:8},(_,i)=>({id:'p'+i,name:'Pessoa '+i,rankingId:'P-'+i})),matches:status==='open'?[]:Array.from({length:4},(_,i)=>({round:1,table:i+1,a:'p'+(i*2),b:'p'+(i*2+1),result:'a',gamesA:2,gamesB:0,gameDraws:0}))});
test('Sem ativação: importa cinco torneios por jogo e preserva dados antigos de licença',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-unrestricted-')),file=path.join(folder,'app.sqlite');
 const legacy=file+'.licensing.sqlite';fs.writeFileSync(legacy,'registro antigo preservado');let app=createDesktop(file);
 try{
  const store=(await app.dispatch({command:'create-store',name:'Loja sem ativação'})).id;
  const call=b=>app.dispatch({store,...b});
  for(const game of ['yugioh','pokemon','onepiece','lorcana','digimon','magic','riftbound','gundam']){
   const events=Array.from({length:5},(_,i)=>event(game,game+'-'+i));
   assert.equal((await call({command:'import-events',json:JSON.stringify({version:1,events})})).imported,5);
   assert.equal((await call({command:'import-events',json:JSON.stringify({version:1,events})})).imported,0);
  }
  await assert.rejects(call({command:'activate-license',code:'qualquer'}),/desconhecido/);
  await assert.rejects(call({command:'license-status'}),/desconhecido/);
  app.close();app=createDesktop(file);
  assert.equal((await call({command:'export-events'})).events.length,40);
  assert.equal(fs.readFileSync(legacy,'utf8'),'registro antigo preservado');
 }finally{app.close();fs.rmSync(folder,{recursive:true,force:true});}
});
test('Sem cota: inicia cinco eventos sem chave e mantém validação de torneios',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-start-unrestricted-'));
 const app=createDesktop(path.join(folder,'app.sqlite'));
 try{
  const store=(await app.dispatch({command:'create-store',name:'Loja de teste'})).id;
  for(let i=0;i<5;i++){
   const e=event('pokemon','start-'+i,'open');
   await app.dispatch({command:'import-events',store,json:JSON.stringify({version:1,events:[e]})});
   await app.dispatch({command:'start-event',store,id:e.id});
   assert.equal((await app.dispatch({command:'event-detail',store,id:e.id})).event.status,'live');
  }
  const invalid=event('pokemon','bad');invalid.capacity=1;
  await assert.rejects(app.dispatch({command:'import-events',store,json:JSON.stringify({version:1,events:[invalid]})}));
 }finally{app.close();fs.rmSync(folder,{recursive:true,force:true});}
});
