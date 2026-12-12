import { GAMES, gameOf } from './swiss-core.mjs';
const rankingId = (value) =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';
export function historyPlayerKey(event, player) {
  const id = rankingId(player.rankingId);
  return id
    ? `ranking:${id}`
    : `event:${encodeURIComponent(event.id)}:${encodeURIComponent(player.id)}`;
}
// Os torneios já são registros duráveis. O histórico usa seus resultados atuais,
// incluindo correções, sem somar novamente ao consultar ou reimportar um ID.
export function headToHead(
  events,
  { game = 'yugioh', player = '', opponent = '', page = 1, pageSize = 25 } = {},
) {
  if (!Object.hasOwn(GAMES, game)) throw Error('Jogo inválido.');
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    throw Error('Paginação inválida.');
  const unique = new Map(events.map((e) => [e.id, e]));
  const ordered = [...unique.values()]
    .filter((e) => gameOf(e) === game)
    .sort(
      (a, b) =>
        String(b.date).localeCompare(String(a.date)) ||
        String(a.id).localeCompare(String(b.id)),
    );
  const people = new Map(),
    matches = [];
  for (const event of ordered) {
    const local = new Map();
    for (const p of event.players || []) {
      const key = historyPlayerKey(event, p);
      local.set(p.id, key);
      if (!people.has(key))
        people.set(key, {
          id: key,
          name: p.name,
          rankingId: rankingId(p.rankingId) || null,
          eventName: rankingId(p.rankingId) ? null : event.name,
        });
    }
    const seen = new Set();
    for (const m of event.matches || []) {
      if (
        !['a', 'b', 'draw', 'double'].includes(m.result) ||
        m.inProgress ||
        !local.has(m.a) ||
        !local.has(m.b) ||
        m.a === m.b
      )
        continue;
      const id = JSON.stringify([event.id, m.phase || 'swiss', m.round, m.table]);
      if (seen.has(id)) continue;
      seen.add(id);
      const a = local.get(m.a),
        b = local.get(m.b);
      if (a === b) continue;
      matches.push({
        id,
        eventId: event.id,
        eventName: event.name,
        date: event.date,
        phase: m.phase === 'cut' ? 'cut' : 'swiss',
        round: m.round,
        table: m.table,
        a,
        b,
        result: m.result,
        gamesA: Number.isInteger(m.gamesA) ? m.gamesA : null,
        gamesB: Number.isInteger(m.gamesB) ? m.gamesB : null,
        gameDraws: Number.isInteger(m.gameDraws) ? m.gameDraws : null,
      });
    }
  }
  const players = [...people.values()].sort(
    (a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id),
  );
  const resolve = (value) =>
    people.has(value)
      ? value
      : players.find((p) => p.rankingId && p.rankingId === rankingId(value))?.id || '';
  const selected = resolve(player),
    other = resolve(opponent);
  if (player && !selected) throw Error('Jogador não encontrado neste jogo.');
  if (opponent && !other) throw Error('Adversário não encontrado neste jogo.');
  if (selected && selected === other) throw Error('Escolha dois jogadores diferentes.');
  const opponents = new Map(),
    records = [];
  for (const m of matches) {
    if (!selected || (m.a !== selected && m.b !== selected)) continue;
    const isA = m.a === selected,
      opponentId = isA ? m.b : m.a;
    const outcome =
      m.result === 'draw'
        ? 'draw'
        : m.result === 'double'
          ? 'double'
          : m.result === (isA ? 'a' : 'b')
            ? 'win'
            : 'loss';
    if (!opponents.has(opponentId))
      opponents.set(opponentId, {
        ...people.get(opponentId),
        total: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        doubleLosses: 0,
      });
    const stats = opponents.get(opponentId);
    stats.total++;
    stats[
      { win: 'wins', loss: 'losses', draw: 'draws', double: 'doubleLosses' }[outcome]
    ]++;
    if (!other || opponentId === other)
      records.push({
        ...m,
        opponent: people.get(opponentId),
        outcome,
        gamesFor: isA ? m.gamesA : m.gamesB,
        gamesAgainst: isA ? m.gamesB : m.gamesA,
      });
  }
  records.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      a.eventId.localeCompare(b.eventId) ||
      b.round - a.round ||
      a.table - b.table,
  );
  const summary = {
    total: records.length,
    wins: 0,
    losses: 0,
    draws: 0,
    doubleLosses: 0,
    leader: null,
  };
  for (const m of records)
    summary[
      { win: 'wins', loss: 'losses', draw: 'draws', double: 'doubleLosses' }[m.outcome]
    ]++;
  if (other && summary.total)
    summary.leader =
      summary.wins > summary.losses
        ? 'player'
        : summary.losses > summary.wins
          ? 'opponent'
          : 'tied';
  const pages = Math.max(1, Math.ceil(records.length / pageSize)),
    currentPage = Math.min(page, pages);
  return {
    game,
    players,
    player: people.get(selected) || null,
    opponent: people.get(other) || null,
    summary,
    opponents: [...opponents.values()].sort(
      (a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'),
    ),
    matches: records.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    page: currentPage,
    pageSize,
    pages,
    total: records.length,
  };
}
