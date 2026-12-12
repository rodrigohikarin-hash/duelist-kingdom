import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {createDesktop} from './test-desktop.mjs';
import {sync,hash} from '../../avalon-cloud/lib/sync-service.mjs';
import {mutate} from '../../avalon-cloud/lib/mutations.mjs';
import {cloudRequest} from '../cloud-client.mjs';
import {readSnapshot,applySnapshot,digest} from '../cloud-snapshot.mjs';
import {GAMES} from '../core/swiss-core.mjs';

test('Sincronização completa: website altera estoque/crédito/resultado, Windows recebe uma vez e conflitos não sobrescrevem',async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-cloud-test-'));
  const remote=new DatabaseSync(':memory:');
  remote.exec(`CREATE TABLE cloud_stores(id TEXT PRIMARY KEY,owner TEXT,name TEXT,snapshot TEXT,revision INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1,token_hash TEXT,last_request TEXT,last_hash TEXT,updated TEXT)`);
  const token='av_'+'a'.repeat(64), connection={url:'https://avalon.test',token};
  remote.prepare('INSERT INTO cloud_stores(id,name,token_hash) VALUES(?,?,?)').run('remote-shop','Loja online',hash(token));
  const db={async execute(input){const {sql,args}=typeof input==='string'?{sql:input,args:[]}:input;
    if(/^SELECT/i.test(sql.trim()))return {rows:remote.prepare(sql).all(...args)};
    return {rows:[],rowsAffected:Number(remote.prepare(sql).run(...args).changes)};}};
  const transport=async(config,method,body)=>{
    const response=await sync(db,new Request('https://avalon.test/api/sync',{method,
      headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));
    const data=await response.json();if(!response.ok)throw Error(data.error);return data;};
  const filename=path.join(folder,'local.sqlite');const app=createDesktop(filename,{cloudRequest:transport});
  try {
    const store=(await app.dispatch({command:'create-store',name:'Minha loja'})).id;
    const call=b=>app.dispatch({store,connection,...b});
    await call({command:'shop',body:{action:'save-product',id:'p1',revision:0,sku:'ITEM',name:'Produto',game:'other',category:'Bebidas',cost:100,price:200,minimum:0,active:true}});
    await call({command:'shop',body:{action:'stock',entity:'p1',delta:5,reason:'Compra inicial',requestId:randomUUID()}});
    await call({command:'shop',body:{action:'save-customer',id:'c1',revision:0,name:'Ana',user:''}});
    await call({command:'shop',body:{action:'credit',entity:'c1',unit:'brl',delta:2000,reason:'Saldo inicial',requestId:randomUUID()}});
    const event={id:'e1',name:'Copa',game:'pokemon',format:'Standard',structure:'swiss',location:'Loja',date:'2026-11-28',time:'14:00',
      status:'live',rounds:1,capacity:4,roundMinutes:50,players:[{id:'a',name:'Ana',rankingId:'A'},{id:'b',name:'Bia',rankingId:'B'}],
      matches:[{round:1,table:1,a:'a',b:'b',result:'',phase:'swiss'}]};
    await call({command:'import-events',json:JSON.stringify({version:1,events:[event]})});
    assert.equal((await call({command:'cloud-push'})).revision,1);
    assert.equal((await call({command:'cloud-push'})).direction,'já enviado');
    // O site cria inscrições para os oito jogos com as mesmas validações locais.
    const original=JSON.parse(remote.prepare('SELECT snapshot FROM cloud_stores').get().snapshot);
    for(const game of Object.keys(GAMES)) {
      const created=mutate(original,{action:'create-event',name:'Copa web '+game,game,format:GAMES[game].formats[0],date:'2026-11-28',rounds:3,capacity:32,
        reference:'Regulamento anunciado do evento de teste',percentageModel:'wins',stopAtUndefeated:false});
      const id=created.tables.tournaments.at(-1).id;
      const entered=mutate(created,{action:'player',id,name:'Novo jogador',rankingId:'PLAYER-1'});
      assert.equal(JSON.parse(entered.tables.tournaments.at(-1).data).players.length,1);
      assert.throws(()=>mutate(entered,{action:'player',id,name:'Duplicado',rankingId:'player-1'}),/já inscrito/);
    }
    function website(body){const row=remote.prepare('SELECT snapshot,revision FROM cloud_stores').get();
      const updated=mutate(JSON.parse(row.snapshot),body);
      remote.prepare('UPDATE cloud_stores SET snapshot=?,revision=revision+1,last_request=NULL').run(JSON.stringify(updated));}
    website({action:'stock',id:'p1',delta:3,reason:'Recebido no site'});
    website({action:'credit',id:'c1',delta:1500,reason:'Crédito do site'});
    website({action:'result',id:'e1',index:0,result:'b'});
    const result=await call({command:'cloud-pull'});
    assert.equal(result.revision,4);assert.ok(fs.existsSync(result.backup));
    let shop=await call({command:'shop'});
    assert.equal(shop.products[0].stock,8);assert.equal(shop.customers[0].balance,3500);
    assert.equal((await call({command:'event-detail',id:'e1'})).event.matches[0].result,'b');
    assert.equal((await call({command:'cloud-pull'})).direction,'já atualizado');
    assert.equal((await call({command:'shop'})).customers[0].balance,3500);
    // Validação financeira e transação desfazem alterações incompatíveis.
    const local=new DatabaseSync(filename);
    try {const before=readSnapshot(local,store),bad=structuredClone(before);
      bad.tables.shop_wallets.find(w=>w.id==='c1').balance++;
      assert.throws(()=>applySnapshot(local,store,bad),/lançamento/);
      const malformed=structuredClone(before);malformed.tables.store_records.push({id:'bad',kind:'test',data:'{}',arbitrary_column:1});
      assert.throws(()=>applySnapshot(local,store,malformed),/incompatível/);
      assert.equal(digest(readSnapshot(local,store)),digest(before));
    } finally {local.close();}
    await call({command:'shop',body:{action:'credit',entity:'c1',unit:'brl',delta:100,reason:'Alteração offline',requestId:randomUUID()}});
    website({action:'credit',id:'c1',delta:200,reason:'Alteração online simultânea'});
    await assert.rejects(call({command:'cloud-pull'}),/alterações locais/);
    await assert.rejects(call({command:'cloud-push'}),/site tem alterações/);
    assert.equal((await call({command:'shop'})).customers[0].balance,3600);
    remote.prepare('UPDATE cloud_stores SET active=0').run();
    await assert.rejects(call({command:'cloud-preview'}),/revogada|suspensa/);
    assert.equal((await call({command:'shop'})).customers[0].balance,3600);
  } finally {app.close();remote.close();fs.rmSync(folder,{recursive:true,force:true});}
});

test('Cliente online exige HTTPS, limita respostas e recusa redirecionamentos com a chave',async()=>{
  let redirect=false,large=false,hits=0;
  const server=createServer((req,res)=>{hits++;if(redirect){res.writeHead(302,{Location:'/outro'});res.end();}
    else if(large){res.writeHead(200,{'content-length':'10000000'});res.end('{}');}
    else{res.setHeader('Content-Type','application/json');res.end('{"revision":1}');}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const config={url:'http://127.0.0.1:'+server.address().port,token:'av_'+'b'.repeat(64)};
  try{
    await assert.rejects(cloudRequest(config,'GET'),/HTTPS/);assert.equal(hits,0);
    assert.equal((await cloudRequest(config,'GET',null,{allowLocal:true})).revision,1);
    redirect=true;await assert.rejects(cloudRequest(config,'GET',null,{allowLocal:true}),/conectar/);assert.equal(hits,2);
    redirect=false;large=true;await assert.rejects(cloudRequest(config,'GET',null,{allowLocal:true}),/limite/);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
