// O XML é lido pelo XmlReader nativo. Este módulo converte apenas estruturas
// conhecidas e passa o evento inteiro pela mesma validação do banco local.
import { normalizeTom } from './tom-import.mjs';
import { createHash } from 'node:crypto';
import { GAMES } from './core/swiss-core.mjs';
import { validateEvent } from './core/ranking.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 32);
const fail = (text) => { throw Error('TDF: ' + text); };
const children = (node, ...names) => (node.children || []).filter(n => names.includes(n.name));
function value(node, names, fallback = '') {
  const found = [];
  for (const name of names) {
    if (Object.hasOwn(node.attrs || {}, name)) found.push(String(node.attrs[name]).trim());
    for (const child of children(node, name)) {
      if (child.children?.length) fail(`O campo ${name} deve conter somente texto.`);
      found.push(String(child.text || '').trim());
    }
  }
  if (new Set(found).size > 1) fail(`Valores conflitantes para ${names[0]}.`);
  return found.length ? found[0] : fallback;
}
function integer(node, names, fallback) {
  const text = value(node, names, fallback === undefined ? '' : String(fallback));
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) fail(`Número inválido: ${names[0]}.`);
  return Number(text);
}
function container(node, name, entries) {
  const containers = children(node, name);
  if (containers.length > 1) fail(`Seção ${name} repetida.`);
  if (!containers.length) return [];
  const list = containers[0].children || [];
  if (list.some(n => !entries.includes(n.name))) fail(`Elemento desconhecido na seção ${name}.`);
  return list;
}
function known(node, fields, sections = []) {
  const allowed = new Set([...fields, ...sections]);
  for (const name of Object.keys(node.attrs || {})) if (!allowed.has(name)) fail(`Atributo não reconhecido: ${name}.`);
  for (const child of node.children || []) if (!allowed.has(child.name)) fail(`Seção não reconhecida: ${child.name}. Adapte o arquivo ao modelo ou forneça um exemplo do programa de origem.`);
}
const playerFields = ['id','name','firstname','lastname','rankingid'];
const matchFields = ['id','round','table','a','b','result','phase','gamesa','gamesb','gamedraws'];
const eventFields = ['id','name','location','date','time','game','format','capacity','rounds','roundminutes','status','structure','cutapproval','rulesreference','percentagemodel','stopatundefeated'];

export function convertTdf(tree, selectedGame) {
  if (!tree || !Array.isArray(tree.children)) fail('Árvore XML inválida.');
  if (tree.name === 'tournament' && children(tree, 'data').length && children(tree, 'pods').length) {
    const converted = normalizeTom(tree);
    const result = convertTdf(converted.tree, selectedGame);
    result.event.sourceImport = converted.source;
    for (const p of result.event.players) {
      const place = converted.source.placements.find(row => row.id === p.id);
      p.sourceCategory = place.category; p.sourcePlace = place.place;
      const drop = converted.source.drops.find(row => row.id === p.id);
      if (drop) p.sourceDropRound = drop.round;
    }
    return { event: result.event, warnings: [...converted.warnings, ...result.warnings] };
  }
  let root = tree;
  if (root.name === 'tdf') {
    known(root, ['version'], ['tournament']);
    const tournaments = children(root, 'tournament');
    if (tournaments.length !== 1) fail('O arquivo deve conter exatamente um tournament.');
    if (value(root, ['version'], '1') !== '1') fail('Versão XML não suportada.');
    root = tournaments[0];
  }
  if (!['tournament','event'].includes(root.name)) fail('Raiz XML não reconhecida. Use tdf/tournament ou tournament.');
  known(root, eventFields, ['players','matches','roundlist','cutplan','cutseeds']);
  const game = value(root, ['game']);
  if (!Object.hasOwn(GAMES, game)) fail('Informe game: yugioh, pokemon, onepiece, lorcana, digimon, magic, riftbound ou gundam.');
  if (game !== selectedGame) fail('O jogo do arquivo difere do jogo selecionado. Troque o jogo antes de importar.');
  const warnings = [];
  const playerNodes = container(root, 'players', ['player']);
  if (playerNodes.length > 2048) fail('Mais de 2048 participantes.');
  const players = playerNodes.map((p, i) => {
    known(p, playerFields);
    const name = value(p, ['name']) || [value(p, ['firstname']), value(p, ['lastname'])].filter(Boolean).join(' ');
    const id = value(p, ['id']);
    if (!id) fail(`Jogador ${i + 1} sem id para vincular suas partidas.`);
    return { id, name, rankingId: value(p, ['rankingid']).toUpperCase() };
  });
  if (!players.length) fail('Nenhum participante encontrado em players/player.');
  const matchNodes = container(root, 'matches', ['match']).map(node => ({ node }));
  const rounds = container(root, 'roundlist', ['round']);
  if (rounds.length && matchNodes.length) fail('Use matches ou roundlist, sem misturar as duas seções.');
  for (const round of rounds) {
    known(round, ['number'], ['match']);
    const number = integer(round, ['number']);
    for (const node of children(round, 'match')) matchNodes.push({ node, round: number });
  }
  if (matchNodes.length > 20480) fail('Mais de 20480 partidas.');
  const matches = matchNodes.map(({ node: m, round }, index) => {
    known(m, matchFields);
    const matchRound = integer(m, ['round'], round);
    if (round !== undefined && matchRound !== round) fail('Rodada conflitante na partida.');
    const result = value(m, ['result']);
    if (!['','a','b','draw','double','bye','void'].includes(result)) fail(`Resultado desconhecido na partida ${index + 1}: ${result}.`);
    return { ...(['magic','riftbound'].includes(game) && result && !['bye','void'].includes(result) ? { gamesA: integer(m,['gamesa']), gamesB: integer(m,['gamesb']), gameDraws: integer(m,['gamedraws']) } : {}), id: value(m, ['id'], `tdf-match-${index + 1}`), round: matchRound,
      table: integer(m, ['table']), a: value(m, ['a']) || null,
      b: value(m, ['b']) || null, result, phase: value(m, ['phase'], 'swiss') };
  });
  const event = {
    id: value(root, ['id']), game, name: value(root, ['name']),
    location: value(root, ['location']), date: value(root, ['date']),
    time: value(root, ['time'], '14:00'), format: value(root, ['format'], GAMES[game].formats[0]),
    capacity: integer(root, ['capacity'], Math.max(4, players.length)),
    rounds: integer(root, ['rounds']), roundMinutes: integer(root, ['roundminutes'], GAMES[game].minutes),
    status: value(root, ['status'], matches.length ? 'live' : 'open'),
    structure: value(root, ['structure'], 'swiss'), players, matches,
  };
  if (['magic','riftbound','gundam'].includes(game)) {
    event.rulesReference = value(root, ['rulesreference']);
    if (game === 'riftbound') event.percentageModel = value(root, ['percentagemodel']);
    if (game === 'gundam') {
      const stop = value(root, ['stopatundefeated']);
      if (!['true','false'].includes(stop)) fail('stopAtUndefeated deve ser true ou false.');
      event.stopAtUndefeated = stop === 'true';
    }
  }
  const plans = children(root, 'cutplan');
  if (plans.length > 1) fail('Plano de corte repetido.');
  if (plans.length) {
    const plan = plans[0];
    known(plan, ['profile','expectedplayers','size','minutes','finalminutes','reference']);
    event.cutPlan = { profile: value(plan, ['profile'], 'event'),
      expectedPlayers: integer(plan, ['expectedplayers']), size: integer(plan, ['size']),
      minutes: integer(plan, ['minutes']), finalMinutes: integer(plan, ['finalminutes']),
      reference: value(plan, ['reference']) };
  }
  const seeds = container(root, 'cutseeds', ['seed']);
  if (value(root, ['cutapproval'])) event.cutApproval = value(root, ['cutapproval']);
  if (seeds.length) event.cutSeeds = seeds.map(seed => {
    known(seed, ['player']); return value(seed, ['player']);
  });
  if (event.structure !== 'swiss-cut' && (plans.length || seeds.length)) fail('Dados de corte em torneio sem Top Cut.');
  if (event.status === 'open' && matches.length) fail('Torneio com partidas deve estar live ou done.');
  if (event.status === 'done' && !matches.length) fail('Torneio encerrado sem partidas.');
  // Sem identificador de origem, o conteúdo normalizado gera um ID estável.
  // Reimportar o mesmo arquivo não cria um segundo resultado no ranking mensal.
  if (!event.id) { event.id = 'tdf-' + hash(JSON.stringify(event)); warnings.push('ID gerado a partir do conteúdo; preserve-o nas futuras exportações.'); }
  for (const field of ['time','format','capacity','roundminutes','status','structure'])
    if (!value(root, [field])) warnings.push(`Campo ${field} ausente: foi usado o padrão ${event[field === 'roundminutes' ? 'roundMinutes' : field]}.`);
  validateEvent(event);
  return { event, warnings };
}
