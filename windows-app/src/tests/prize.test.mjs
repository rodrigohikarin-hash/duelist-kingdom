import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { createDesktop } from './test-desktop.mjs';
import { existingPrize } from '../build/Avalon Tournament Store Manager/prize-plan.mjs';

test('Remoção X–1: bloqueia novos lançamentos, mantém créditos e histórico legado após backup', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-prize-removed-'));
  const filename = path.join(folder,'test.sqlite');
  let app = createDesktop(filename);
  try {
    const store = (await app.dispatch({command:'create-store',name:'Loja com histórico'})).id;
    const call = b => app.dispatch({store,id:'legacy-event',...b});
    await call({command:'shop',body:{action:'save-customer',id:'legacy-wallet',revision:0,name:'Jogador antigo',user:''}});
    await call({command:'shop',body:{action:'credit',unit:'brl',entity:'legacy-wallet',delta:2000,
      reason:'Premiação X–1 anterior à atualização',requestId:randomUUID()}});
    const event = {id:'legacy-event',name:'Torneio antigo',location:'Loja',game:'pokemon',format:'Standard',
      structure:'swiss',date:'2026-11-26',time:'14:00',rounds:1,capacity:4,roundMinutes:50,status:'done',
      players:[{id:'a',name:'Ana',rankingId:'A'},{id:'b',name:'Bia',rankingId:'B'}],
      matches:[{round:1,table:1,a:'a',b:'b',result:'a',phase:'swiss'}]};
    await call({command:'import-events',json:JSON.stringify({version:1,events:[event]})});
    const history = {eventId:event.id,paid:true,recipients:[{playerId:'a',customerId:'legacy-wallet',amount:2000}]};
    const db = new DatabaseSync(filename);
    try { db.prepare('INSERT INTO desktop_prize_awards VALUES(?,?,?)').run(store,event.id,JSON.stringify(history)); }
    finally { db.close(); }
    for (const command of ['prize-plan','award-prize'])
      await assert.rejects(call({command,allocation:{gross:10000,judge:1000,storeShare:3000,prize:6000},recipients:[]}),/removido/);
    assert.equal((await call({command:'shop'})).customers[0].balance,2000);
    assert.ok((await call({command:'shop',query:'&unit=brl&entity=legacy-wallet'})).movements.some(m=>m.reason.includes('X–1')));
    await assert.rejects(call({command:'reopen-event'}),/premiação/);
    const allocation=await call({command:'save-allocation-settings',judge:1000,storeShare:3000,prize:6000,gross:10000});
    assert.equal(allocation.amounts.prize,6000);
    const backup=path.join(folder,'backup.sqlite');
    await call({command:'backup',path:backup}); await call({command:'restore',path:backup});
    app=createDesktop(filename);
    assert.equal((await call({command:'shop'})).customers[0].balance,2000);
    const restored=new DatabaseSync(filename,{readOnly:true});
    try { assert.deepEqual(existingPrize(restored,store,event.id),history); } finally { restored.close(); }
    await assert.rejects(call({command:'award-prize'}),/removido/);
    await assert.rejects(call({command:'reopen-event'}),/premiação/);
  } finally { app.close(); fs.rmSync(folder,{recursive:true,force:true}); }
});
