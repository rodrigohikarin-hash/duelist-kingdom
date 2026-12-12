import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createDesktop} from './test-desktop.mjs';
test('Fotos e capas persistem por loja e jogador, aceitam remoção e entram no backup',async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-profile-'));
  const filename=path.join(folder,'avalon.sqlite');let app=createDesktop(filename);
  const store=(await app.dispatch({command:'create-store',name:'Loja A'})).id;
  const other=(await app.dispatch({command:'create-store',name:'Loja B'})).id;
  const base={store,playerKey:'RANKING:P-1'};
  // Fixture mínima valida a fronteira de transporte; a decodificação real é testada no formulário C#.
  const image='data:image/jpeg;base64,/9j/2Q==';
  await app.dispatch({...base,command:'save-player-profile',name:'Jogador',photo:image,cover:image});
  assert.equal((await app.dispatch({...base,command:'player-profile'})).profile.photo,image);
  assert.equal((await app.dispatch({...base,store:other,command:'player-profile'})).profile.photo,'');
  assert.equal((await app.dispatch({...base,playerKey:'RANKING:P-2',command:'player-profile'})).profile.cover,'');
  await assert.rejects(app.dispatch({...base,command:'save-player-profile',name:'Jogador',photo:'data:image/svg+xml;base64,PHN2Zz4=',cover:''}));
  await app.dispatch({command:'backup',path:path.join(folder,'backup.sqlite')});
  app.close();app=createDesktop(filename);
  assert.equal((await app.dispatch({...base,command:'player-profile'})).profile.cover,image);
  await app.dispatch({...base,command:'save-player-profile',name:'Jogador',photo:'',cover:''});
  assert.equal((await app.dispatch({...base,command:'player-profile'})).profile.cover,'');
  app.close();app=createDesktop(path.join(folder,'backup.sqlite'));
  assert.equal((await app.dispatch({...base,command:'player-profile'})).profile.photo,image);
  app.close();fs.rmSync(folder,{recursive:true,force:true});
});
