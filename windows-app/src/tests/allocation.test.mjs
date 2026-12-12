import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createDesktop } from './test-desktop.mjs';
import { calculateAllocation } from '../build/Avalon Tournament Store Manager/allocation.mjs';

test('Divisão do torneio: percentuais, centavos, lojas, persistência e backup', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-allocation-test-'));
  const filename = path.join(folder, 'app.sqlite');
  let app = createDesktop(filename);
  try {
    const store = (await app.dispatch({ command: 'create-store', name: 'Loja A' })).id;
    const otherStore = (await app.dispatch({ command: 'create-store', name: 'Loja B' })).id;
    const call = b => app.dispatch({ store, ...b });
    assert.deepEqual((await call({ command: 'allocation-settings' })).settings,
      { judge: 1000, storeShare: 3000, prize: 6000, gross: 0 });
    const custom = { judge: 1250, storeShare: 2750, prize: 6000, gross: 12345 };
    const result = await call({ command: 'save-allocation-settings', ...custom });
    assert.deepEqual({ ...result.settings }, custom);
    assert.equal(Object.values(result.amounts).reduce((a,b)=>a+b), custom.gross);
    assert.equal((await call({ command: 'allocation-settings', store: otherStore })).settings.judge, 1000);
    for (const bad of [{judge: -1}, {prize:6001}, {gross:-1}, {gross:0.5}, {judge:1250.5}, {gross:1000000001}]) {
      await assert.rejects(call({command:'save-allocation-settings', ...custom,...bad}));
      assert.deepEqual({ ...(await call({command:'allocation-settings'})).settings }, custom);
    }
    await assert.rejects(call({command:'save-allocation-settings',store:'missing',...custom}));
    for (const gross of [0,1,2,3,99,100,101,999999999,1000000000]) {
      const amounts=calculateAllocation({ judge:3333,storeShare:3333,prize:3334,gross });
      assert.equal(Object.values(amounts).reduce((a,b)=>a+b),gross);
      assert(Object.values(amounts).every(n=>Number.isInteger(n)&&n>=0));
    }
    assert.deepEqual(calculateAllocation({judge:0,storeShare:0,prize:10000,gross:7}),{judge:0,storeShare:0,prize:7});
    app.close(); app=createDesktop(filename);
    assert.deepEqual({ ...(await call({command:'allocation-settings'})).settings },custom);
    const copy=path.join(folder,'backup.sqlite');
    await call({command:'backup',path:copy});
    await call({command:'save-allocation-settings',judge:0,storeShare:10000,prize:0,gross:100});
    await call({command:'restore',path:copy});app.close();app=createDesktop(filename);
    assert.deepEqual({ ...(await call({command:'allocation-settings'})).settings },custom);
    assert.equal((await call({command:'shop'})).system.balance,0,'simulação não lança crédito');
  } finally {
    app.close();
    assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir())+path.sep+'avalon-allocation-test-'));
    fs.rmSync(folder,{recursive:true,force:true});
  }
});
