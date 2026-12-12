import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createDesktop } from './test-desktop.mjs';
import { convertTdf } from '../build/Avalon Tournament Store Manager/tdf-import.mjs';

test('TDF: XML nativo, torneio completo, Top Cut, ranking, atomicidade e proteção de XML', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-tdf-test-'));
  let app;
  try {
    const exe = path.join(folder, 'TdfProbe.exe');
    const compilation = spawnSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', [
      '/nologo', '/target:exe', '/codepage:65001', '/out:' + exe,
      '/reference:System.Xml.dll', '/reference:System.Web.Extensions.dll', '/reference:System.Core.dll',
      path.resolve('tests/TdfProbe.cs'), path.resolve('TdfXml.cs'), path.resolve('BackendClient.cs'),
    ], { encoding: 'utf8' });
    assert.equal(compilation.status, 0, compilation.stdout + compilation.stderr);
    const xml = fs.readFileSync('examples/torneio-completo.tdf', 'utf8').replace(/^\uFEFF/, '');
    const read = (text, encoding = 'utf8') => {
      const file = path.join(folder, 'input.tdf');
      fs.writeFileSync(file, text, encoding);
      const result = spawnSync(exe, [file], { encoding: 'utf8', maxBuffer: 16000000 });
      if (result.status !== 0) throw Error(result.stderr);
      return JSON.parse(result.stdout.replace(/^\uFEFF/, ''));
    };
    app = createDesktop(path.join(folder, 'app.sqlite'));
    const store = (await app.dispatch({ command: 'create-store', name: 'Teste TDF' })).id;
    const call = b => app.dispatch({ store, game: 'pokemon', ...b });
    const tree = read(xml);
    assert.equal(convertTdf(tree, 'pokemon').event.players.length, 4);
    const preview = await call({ command: 'preview-tdf', tree });
    assert.match(preview.preview, /PARTICIPANTES/);
    assert.match(preview.preview, /Empate/);
    assert.equal((await call({ command: 'events' })).events.length, 0, 'prévia não grava');
    assert.equal((await call({ command: 'import-tdf', tree })).imported, 1);
    const detail = await call({ command: 'event-detail', id: 'exemplo-pokemon-2026-11' });
    assert.equal(detail.event.matches.length, 2);
    assert.equal(detail.event.matches[1].result, 'draw');
    const ranking = await call({ command: 'ranking', month: '2026-11' });
    assert.equal(ranking.eventCount, 1);
    assert.equal(ranking.standings.find(r => r.rankingId === 'ANA-01').points, 3);
    assert.equal((await call({ command: 'import-tdf', tree })).skipped, 1);
    await assert.rejects(call({ command: 'preview-tdf', tree }), /Já existe/);
    assert.equal((await call({ command: 'ranking', month: '2026-11' })).eventCount, 1);

    const cutXml = xml.replace('exemplo-pokemon-2026-11', 'cut-event')
      .replace('structure="swiss"', 'structure="swiss-cut" cutApproval="Homologado pela organização"')
      .replace('result="draw"', 'result="a"')
      .replace('</matches>', '<match round="2" table="1" a="p1" b="p3" result="b" phase="cut"/></matches>')
      .replace('</tournament>', '<cutPlan profile="event" expectedPlayers="4" size="2" minutes="50" finalMinutes="50" reference="Regulamento de teste do evento"/><cutSeeds><seed player="p1"/><seed player="p3"/></cutSeeds></tournament>');
    assert.equal((await call({ command: 'import-tdf', tree: read(cutXml) })).imported, 1);
    assert.equal((await call({ command: 'event-detail', id: 'cut-event' })).champion, 'p3');
    assert.equal((await call({ command: 'publication-data', id: 'cut-event' })).championName, 'Clara Dias');
    const afterCut = await call({ command: 'ranking', month: '2026-11' });
    assert.equal(afterCut.standings.find(r => r.rankingId === 'CLARA-03').points, 4, 'corte não acrescenta pontos ao mês');

    for (const [game, format] of [['digimon','Construído'], ['onepiece','Construído'], ['lorcana','Core Constructed']]) {
      const other = xml.replace('exemplo-pokemon-2026-11', 'exemplo-' + game).replace('game="pokemon"', 'game="' + game + '"').replace('format="Standard"', 'format="' + format + '"');
      assert.equal((await call({ command: 'import-tdf', game, tree: read(other) })).imported, 1);
      assert.equal((await call({ command: 'ranking', game, month: '2026-11' })).eventCount, 1);
    }
    const yugi = xml.replace('game="pokemon"', 'game="yugioh"').replace('format="Standard"', 'format="Advanced"')
      .replace('exemplo-pokemon-2026-11', 'yugi-event').replace('result="draw"', 'result="double"');
    await call({ command: 'import-tdf', game: 'yugioh', tree: read(yugi) });
    assert.equal((await call({ command: 'event-detail', game: 'yugioh', id: 'yugi-event' })).event.matches[1].result, 'double');
    for (const bad of [
      xml.replace('result="draw"', 'result="double"'),
      xml.replace('b="p2"', 'b="missing"'),
      xml.replace('table="2"', 'table="1"'),
      xml.replace('rankingId="BRUNO-02"', 'rankingId="ANA-01"'),
      xml.replace('result="draw"', 'result="unknown"'),
      xml.replace('rounds="1"', 'rounds="99"'),
      xml.replace('</tournament>', '<unrecognizedResults/></tournament>'),
      xml.replace('status="done"', 'status="open"'),
      xml.replace('date="2026-11-26"', 'date="2026-02-30"'),
      cutXml.replace('cutApproval="Homologado pela organização"', ''),
    ]) {
      await assert.rejects(call({ command: 'import-tdf', tree: read(bad) }));
      assert.equal((await call({ command: 'events' })).events.length, 2, 'arquivo inválido não grava nada no jogo');
    }
    assert.throws(() => convertTdf(tree, 'digimon'), /difere/);
    assert.throws(() => read('<tournament><players></tournament>'), /inválido/);
    assert.throws(() => read('<?xml version="1.0"?><!DOCTYPE tdf [<!ENTITY x SYSTEM "file:///C:/Windows/win.ini">]><tdf>&x;</tdf>'), /DTD|DOCTYPE|proib|inválido/i);
    assert.throws(() => read('<a>'.repeat(35) + '</a>'.repeat(35)), /complexa/);
    const utf16 = '\uFEFF' + xml.replace('encoding="UTF-8"', 'encoding="UTF-16"');
    assert.equal(convertTdf(read(utf16, 'utf16le'), 'pokemon').event.name, 'Copa de exemplo');
    const latin = xml.replace('encoding="UTF-8"', 'encoding="windows-1252"').replace('Ana Santos', 'João Santos');
    assert.equal(convertTdf(read(latin, 'latin1'), 'pokemon').event.players[0].name, 'João Santos');
    const noId = xml.replace(' id="exemplo-pokemon-2026-11"', '');
    assert.equal(convertTdf(read(noId), 'pokemon').event.id, convertTdf(read(noId), 'pokemon').event.id);
    const nested = xml.replace(/<matches>[\s\S]*?<\/matches>/, '<roundList><round number="1"><match table="1" a="p1" b="p2" result="a"/><match table="2" a="p3" b="p4" result="draw"/></round></roundList>');
    assert.equal(convertTdf(read(nested), 'pokemon').event.matches.length, 2);
    app.close(); app = createDesktop(path.join(folder, 'app.sqlite'));
    assert.equal((await call({ command: 'events' })).events.length, 2, 'persistência após reinício');
  } finally {
    app?.close();
    assert(path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep + 'avalon-tdf-test-'));
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
