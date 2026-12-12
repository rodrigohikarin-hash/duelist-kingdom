import fs from 'node:fs';
import path from 'node:path';
import { createDesktop } from './test-desktop.mjs';
import { swissStandings } from '../build/Avalon Tournament Store Manager/core/swiss-core.mjs';
import { firstCutRound } from '../build/Avalon Tournament Store Manager/core/top-cut.mjs';
const app=createDesktop(path.resolve('qa/new-games-demo.sqlite'));
try {
 const store=(await app.dispatch({command:'create-store',name:'Avalon — Demonstração dos novos jogos'})).id;
 for(const game of ['magic','riftbound','gundam']){
  const players=Array.from({length:16},(_,i)=>({id:'p'+i,name:['Ana','Bruno','Clara','Daniel','Elisa','Felipe','Gabriela','Henrique','Isabela','João','Karina','Lucas','Mariana','Nicolas','Olívia','Paulo'][i]+' Santos',rankingId:'DEMO-'+i}));
  const matches=[];
  for(let r=0;r<4;r++)for(let i=0;i<16;i++)if(i<(i^(1<<r)))matches.push({round:r+1,table:matches.filter(m=>m.round===r+1).length+1,a:'p'+i,b:'p'+(i^(1<<r)),result:'a',phase:'swiss',gamesA:2,gamesB:1,gameDraws:0});
  const e={id:crypto.randomUUID(),name:'Copa de demonstração · '+game,location:'Loja de demonstração',date:'2026-11-26',time:'14:00',game,format:game==='magic'?'Standard':game==='riftbound'?'Standard Constructed':'Construído',rounds:4,roundMinutes:game==='magic'?50:game==='riftbound'?60:30,capacity:16,status:'live',structure:'swiss-cut',rulesReference:'Regulamento local não-Premier de demonstração',percentageModel:'wins',stopAtUndefeated:true,players,matches,cutPlan:{profile:'event',expectedPlayers:16,size:2,minutes:game==='magic'?90:game==='gundam'?60:0,finalMinutes:0,reference:'Regulamento local não-Premier de demonstração'}};
  const seeds=swissStandings(e).slice(0,2).map(p=>p.id);const cut=firstCutRound(e,seeds);cut[0].result='b';cut[0].gamesA=1;cut[0].gamesB=2;cut[0].gameDraws=0;e.cutSeeds=seeds;e.cutApproval='Homologado para demonstração';e.matches.push(...cut);e.status='done';
  await app.dispatch({command:'import-events',store,json:JSON.stringify({version:1,events:[e]})});
  const data=await app.dispatch({command:'publication-data',store,id:e.id});fs.writeFileSync('qa/publication-'+game+'.json',JSON.stringify(data));
 }
}finally{app.close();}
