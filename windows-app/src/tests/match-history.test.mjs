import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createDesktop} from './test-desktop.mjs';
test('Histórico Windows: persiste, reúne meses, corrige placar, isola loja e acompanha backup',async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-history-'));const filename=path.join(folder,'avalon.sqlite');let app=createDesktop(filename);
  const store=(await app.dispatch({command:'create-store',name:'Loja A'})).id;
  const other=(await app.dispatch({command:'create-store',name:'Loja B'})).id;
  const call=b=>app.dispatch({store,game:'pokemon',...b});
  let last;
  for(const [index,date] of ['2026-10-01','2026-11-01'].entries()){
    const id=(await call({command:'create-event',name:'Copa '+index,location:'Loja',date,capacity:4,rounds:1,minutes:50,reference:'Regras da loja'})).id;
    await call({command:'add-players',id,players:[{name:'Ana',rankingId:'A'},{name:'Bruno',rankingId:'B'},{name:'Caio',rankingId:'C'},{name:'Dora',rankingId:'D'}]});
    await call({command:'start-event',id});let detail=await call({command:'event-detail',id});const [a,b]=detail.event.players;
    await call({command:'manual-pair',id,round:1,a:a.id,b:b.id});await call({command:'result',id,round:1,table:1,result:'a'});last=id;
  }
  const history=b=>call({command:'match-history',player:'A',opponent:'B',...b});
  assert.equal((await history()).summary.wins,2);
  await call({command:'result',id:last,round:1,table:1,result:'b'});assert.equal((await history()).summary.wins,1);assert.equal((await history()).summary.leader,'tied');
  assert.equal((await call({command:'match-history',store:other})).players.length,0);
  assert.equal((await call({command:'match-history',game:'yugioh'})).players.length,0);
  await call({command:'backup',path:path.join(folder,'backup.sqlite')});app.close();app=createDesktop(filename);
  assert.equal((await history()).summary.total,2);app.close();app=createDesktop(path.join(folder,'backup.sqlite'));
  assert.equal((await history()).summary.losses,1);app.close();fs.rmSync(folder,{recursive:true,force:true});
});
