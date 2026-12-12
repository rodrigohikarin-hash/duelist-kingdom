import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { createDesktop } from './test-desktop.mjs';

test('Publicação: fechamento, mês real do evento, todas as páginas PNG e cinco jogos', async () => {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-social-test-'));
  const app=createDesktop(path.join(folder,'test.sqlite'));
  try {
    const store=(await app.dispatch({command:'create-store',name:'Avalon — Loja São João'})).id;
    const other=(await app.dispatch({command:'create-store',name:'Outra loja'})).id;
    const call=b=>app.dispatch({store,game:'pokemon',month:'2026-11',...b});
    const exe=path.join(folder,'SocialProbe.exe');
    const compiled=spawnSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe',[
      '/nologo','/target:exe','/codepage:65001','/out:'+exe,
      '/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll','/reference:System.Core.dll',
      ...['tests/SocialProbe.cs','SocialImages.cs','BackendClient.cs'].map(f=>path.resolve(f)),
    ],{encoding:'utf8'});
    assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
    // O renderer procura a mesma logo embalada com o aplicativo.
    fs.mkdirSync(path.join(folder,'assets'));fs.copyFileSync('assets/avalon.png',path.join(folder,'assets/avalon.png'));
    for(const game of ['yugioh','pokemon','onepiece','lorcana','digimon']) {
      const count=game==='pokemon'?32:4;
      const id=(await call({command:'create-event',game,name:'Copa São João — '+game,location:'Loja local',date:'2026-10-26',rounds:1,capacity:count,minutes:50,cutSize:0})).id;
      const event=b=>call({game,id,...b});
      await event({command:'add-players',players:Array.from({length:count},(_,i)=>({name:i===0?'Ana Vitória de São João':`Jogador ${String(i+1).padStart(3,'0')}`,rankingId:'PLAYER-'+i}))});
      await assert.rejects(event({command:'publication-data'}),/Encerre/);
      await event({command:'start-event'});
      let detail=await event({command:'event-detail'});
      for(let i=0;i<count;i+=2) {
        await event({command:'manual-pair',round:1,a:detail.event.players[i].id,b:detail.event.players[i+1].id});
        await event({command:'result',round:1,table:i/2+1,result:'a'});
      }
      await assert.rejects(event({command:'publication-data'}),/Encerre/);
      await event({command:'finish-event'});
      const data=await event({command:'publication-data',game:'digimon',month:'2026-11'});
      assert.equal(data.storeName,'Avalon — Loja São João');
      assert.equal(data.monthly.month,'2026-10');assert.equal(data.monthly.game,game);
      assert.equal(data.monthly.eventCount,1);assert.equal(data.monthly.standings.length,count);
      assert.equal(data.eventStandings.length,count);assert.equal(data.event.status,'done');
      const rankingOnly=await call({command:'ranking-publication-data',game,month:'2026-10',id:'sem-evento-selecionado'});
      assert.equal(rankingOnly.monthlyOnly,true);
      assert.equal(rankingOnly.monthly.standings.length,count);
      assert.equal(rankingOnly.event.date,'2026-10-01');
      assert.equal(rankingOnly.gameName,data.gameName);
      await assert.rejects(call({command:'ranking-publication-data',store:other,game,month:'2026-10-30'}),/Mês inválido/);
      await assert.rejects(call({command:'ranking-publication-data',store:'inexistente',game,month:'2026-10'}));
      await assert.rejects(event({command:'publication-data',store:other}));
      const input=path.join(folder,'data.json');fs.writeFileSync(input,JSON.stringify(data));
      const output=path.join(folder,'images-'+game);
      const rendered=spawnSync(exe,[input,output],{encoding:'utf8',timeout:60000});
      assert.equal(rendered.status,0,rendered.stderr);
      const files=JSON.parse(rendered.stdout.replace(/^\uFEFF/,''));
      assert.equal(files.length,Math.ceil(count/15)*2);
      for(const file of files) {
        const png=fs.readFileSync(file);
        assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),1440);assert.equal(png.readUInt32BE(20),1800);
        assert(png.length>30000);
      }
      if(game==='pokemon') {
        fs.writeFileSync(input,JSON.stringify(rankingOnly));
        const single=spawnSync(exe,[input,path.join(folder,'monthly-only')],{encoding:'utf8',timeout:60000});
        assert.equal(single.status,0,single.stderr);
        const monthlyFiles=JSON.parse(single.stdout.replace(/^\uFEFF/,''));
        assert.equal(monthlyFiles.length,Math.ceil(count/15));
        assert.ok(monthlyFiles.every(f=>path.basename(f).startsWith('ranking-mensal-')));
      }
      assert.equal((await event({command:'event-detail'})).event.status,'done');
      await event({command:'reopen-event'});await assert.rejects(event({command:'publication-data'}),/Encerre/);
    }
  } finally {
    app.close();assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir())+path.sep+'avalon-social-test-'));
    fs.rmSync(folder,{recursive:true,force:true});
  }
});
