import fs from 'node:fs';
import path from 'node:path';
import { createDesktop } from './test-desktop.mjs';
const folder=path.resolve('qa');fs.mkdirSync(folder,{recursive:true});
const app=createDesktop(path.join(folder,'social-demo.sqlite'));
try {
 const store=(await app.dispatch({command:'create-store',name:'Avalon — Loja de Demonstração'})).id;
 const names=['Ana Vitória Santos','Bruno Lima','Clara Dias','Daniel Reis','Eduarda Nascimento','Felipe Costa','Gabriela Oliveira','Henrique Martins','Isabela Souza','João Pedro Almeida','Karina Ribeiro','Lucas Ferreira','Mariana Gomes','Nicolas Rocha','Olívia Barros','Paulo César Silva','Raquel Mendes','Samuel Pereira','Tatiana Freitas','Vinícius Nunes','Yasmin Cardoso','Arthur Monteiro','Beatriz Teixeira','Caio Fernandes','Débora Cavalcante','Enzo Azevedo','Fernanda Carvalho','Gustavo Marques','Helena Moreira','Igor Duarte','Juliana Barbosa','Leonardo Andrade'];
 const players=names.map((name,i)=>({id:'p'+i,name,rankingId:'DEM-'+i}));
 const matches=Array.from({length:16},(_,i)=>({id:'m'+i,round:1,table:i+1,a:'p'+(i*2),b:'p'+(i*2+1),result:i%3===0?'draw':'a',phase:'swiss'}));
 const event={id:crypto.randomUUID(),game:'pokemon',name:'Copa de Novembro · Dados de demonstração',location:'Loja de demonstração',date:'2026-11-26',time:'14:00',roundMinutes:50,format:'Standard',capacity:32,rounds:1,status:'done',structure:'swiss',players,matches};
 await app.dispatch({command:'import-events',store,json:JSON.stringify({version:1,events:[event]})});
 const data=await app.dispatch({command:'publication-data',store,id:event.id});
 fs.writeFileSync(path.join(folder,'social-demo.json'),JSON.stringify(data));
} finally { app.close(); }
