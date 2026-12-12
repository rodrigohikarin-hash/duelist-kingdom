// Perfis individuais. Magic: MTR 27/02/2026; Riftbound: TR 09/10/2026;
// Gundam: TRM disponível no portal oficial em 26/11/2026.
export const EXTRA_GAMES = {
  magic: {
    name: 'Magic: The Gathering',
    formats: [
      'Standard',
      'Pioneer',
      'Modern',
      'Legacy',
      'Vintage',
      'Sealed Deck',
      'Booster Draft',
    ],
    minutes: 50,
    link: 'https://wpn.wizards.com/en/rules-documents',
  },
  riftbound: {
    name: 'Riftbound',
    formats: ['Standard Constructed', 'Sealed', 'Draft'],
    minutes: 60,
    link: 'https://playriftbound.com/en-us/rules-hub/',
  },
  gundam: {
    name: 'Gundam Card Game',
    formats: ['Construído', 'Sealed'],
    minutes: 30,
    link: 'https://www.gundam-gcg.com/en/rules/',
  },
};
export const EXTRA_CUT_RULES = {
  magic: {
    label: 'Magic MTR 27/02/2026 · Individual Bo3',
    url: EXTRA_GAMES.magic.link,
    swiss: 50,
    cut: 90,
    final: 0,
    note: 'Bo3. Desempates: OMW%, GWP%, OGW%; piso 33%. Suíço 50 min; corte recomendado 90 min; final sem limite. Formatos de equipe e Commander multiplayer não são este perfil.',
  },
  riftbound: {
    label: 'Riftbound TR 09/10/2026 · Individual Bo3',
    url: EXTRA_GAMES.riftbound.link,
    swiss: 60,
    cut: 0,
    final: 0,
    note: 'Bo3. Ordem: OMW%, GWP%, OGW%. Corte sem tempo recomendado. Quantidade de rodadas, corte e convenção dos percentuais devem ser anunciados no regulamento do evento.',
  },
  gundam: {
    label: 'Gundam TRM · Individual Bo1 / corte Bo3',
    url: EXTRA_GAMES.gundam.link,
    swiss: 30,
    cut: 60,
    final: 0,
    note: 'Suíço Bo1 30 min + 5 extras; corte Bo3 60 min + 10; final sem limite. Pontos 3/1/0. Desempates MW% sem byes e OMW%, piso 33%. Regra de único invicto pode encerrar o suíço anunciado como variável.',
  },
};
export function extraPlan(game, n) {
  if (game === 'riftbound') return null;
  if (game === 'magic') {
    if (n < 9) return null; // Apêndice E usa eliminação direta para 5–8; não simular suíço oficial.
    return {
      rounds: n <= 32 ? 5 : n <= 64 ? 6 : n <= 128 ? 7 : n <= 226 ? 8 : n <= 409 ? 9 : 10,
      size: n <= 16 ? 4 : 8,
    };
  }
  if (game === 'gundam')
    return {
      rounds: n <= 8 ? 3 : Math.ceil(Math.log2(n)),
      size: n <= 8 ? 0 : n <= 16 ? 2 : n <= 32 ? 4 : n <= 128 ? 8 : n <= 512 ? 16 : 32,
    };
  return undefined;
}
export const needsGameScore = (e) => ['magic', 'riftbound'].includes(e.game);
export function validateExtra(e) {
  if (!Object.hasOwn(EXTRA_GAMES, e.game)) return;
  if (
    typeof e.rulesReference !== 'string' ||
    e.rulesReference.trim().length < 8 ||
    e.rulesReference.length > 500
  )
    throw Error('Informe o regulamento anunciado do evento (mínimo 8 caracteres).');
  if (e.game === 'riftbound' && !['wins', 'points33'].includes(e.percentageModel))
    throw Error('Escolha a convenção dos percentuais de Riftbound.');
  if (e.game === 'gundam' && typeof e.stopAtUndefeated !== 'boolean')
    throw Error('Anuncie rodadas fixas ou encerramento com um invicto.');
  if (
    e.tieOrder !== undefined &&
    (!['riftbound', 'gundam'].includes(e.game) ||
      !Array.isArray(e.tieOrder) ||
      e.tieOrder.length !== e.players.length ||
      new Set(e.tieOrder).size !== e.players.length ||
      e.tieOrder.some((id) => !e.players.some((p) => p.id === id)))
  )
    throw Error('Homologação dos empates inválida.');
  if (e.game === 'magic' && e.status !== 'open' && e.players.length < 8)
    throw Error('O perfil individual Magic exige pelo menos 8 participantes.');
  if (e.game === 'magic' && e.roundMinutes < 40)
    throw Error('Magic exige pelo menos 40 minutos por rodada cronometrada.');
  if (e.game === 'gundam' && e.roundMinutes !== 30)
    throw Error('O perfil presencial Gundam usa 30 minutos no suíço.');
  if (
    e.cutPlan &&
    e.game === 'magic' &&
    [e.cutPlan.minutes, e.cutPlan.finalMinutes].some((n) => n > 0 && n < 40)
  )
    throw Error('Magic: uma rodada cronometrada deve ter pelo menos 40 minutos.');
  if (
    e.cutPlan?.size &&
    e.game === 'gundam' &&
    (e.cutPlan.minutes !== 60 || e.cutPlan.finalMinutes !== 0)
  )
    throw Error('Gundam: corte de 60 minutos e final sem limite no perfil presencial.');
  for (const m of e.matches) {
    if (!needsGameScore(e) || ['', 'bye', 'void'].includes(m.result)) continue;
    const a = m.gamesA,
      b = m.gamesB,
      d = m.gameDraws;
    if (
      ![a, b, d].every((n) => Number.isInteger(n) && n >= 0) ||
      a > 2 ||
      b > 2 ||
      d > 99 ||
      a + b + d === 0
    )
      throw Error('Registre o placar por jogos da partida (A, B e empates).');
    if (
      (m.result === 'a' && a <= b) ||
      (m.result === 'b' && b <= a) ||
      (m.result === 'draw' && a !== b) ||
      (a === 2 && b === 2)
    )
      throw Error('Placar por jogos incompatível com o resultado.');
  }
}
const pct = (n) => (100 * n).toFixed(2) + '%';
export function extraStandings(e, rows) {
  if (!Object.hasOwn(EXTRA_GAMES, e.game)) return null;
  const resolution = new Map((e.tieOrder || []).map((id, i) => [id, i]));
  const resolved = resolution.size === e.players.length;
  const byId = new Map(rows.map((p) => [p.id, p]));
  const matches = e.matches.filter((m) => m.phase !== 'cut');
  const floor = e.game !== 'riftbound' || e.percentageModel === 'points33' ? 0.33 : 0;
  for (const p of rows) {
    const count = p.played - (e.game === 'gundam' ? p.byes : 0);
    const points = p.points - (e.game === 'gundam' ? p.byes * 3 : 0);
    p.mw = Math.max(
      floor,
      count
        ? e.game === 'riftbound' && e.percentageModel === 'wins'
          ? p.wins / count
          : points / (count * 3)
        : 0,
    );
    let won = 0,
      drawn = 0,
      total = 0;
    for (const m of matches) {
      if (!m.result || (m.a !== p.id && m.b !== p.id)) continue;
      if (m.result === 'bye') {
        won += 2;
        total += 2;
        continue;
      }
      const a = m.gamesA || 0,
        b = m.gamesB || 0,
        d = m.gameDraws || 0;
      won += m.a === p.id ? a : b;
      drawn += d;
      total += a + b + d;
    }
    p.gw = Math.max(
      floor,
      total
        ? e.game === 'riftbound' && e.percentageModel === 'wins'
          ? won / total
          : (won * 3 + drawn) / (total * 3)
        : 0,
    );
  }
  for (const p of rows) {
    p.omw = p.opponents.length
      ? p.opponents.reduce((sum, o) => sum + byId.get(o.id).mw, 0) / p.opponents.length
      : 0;
    p.ogw = p.opponents.length
      ? p.opponents.reduce((sum, o) => sum + byId.get(o.id).gw, 0) / p.opponents.length
      : 0;
    const values = e.game === 'gundam' ? [p.mw, p.omw] : [p.omw, p.gw, p.ogw];
    p.tieValues = values;
    p.key = [p.points, ...values].join('/');
    [p.tb1, p.tb2, p.tb3] = values.map(pct);
  }
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.tieValues[0] - a.tieValues[0] ||
      b.tieValues[1] - a.tieValues[1] ||
      (b.tieValues[2] || 0) - (a.tieValues[2] || 0) ||
      (resolved ? resolution.get(a.id) - resolution.get(b.id) : 0) ||
      a.name.localeCompare(b.name, 'pt-BR') ||
      a.id.localeCompare(b.id),
  );
  const counts = new Map();
  for (const p of rows) counts.set(p.key, (counts.get(p.key) || 0) + 1);
  rows.forEach((p, i) => {
    p.rank = !resolved && i && p.key === rows[i - 1].key ? rows[i - 1].rank : i + 1;
    p.tied = !resolved && counts.get(p.key) > 1;
  });
  return rows;
}
export function gundamSwissEnded(e) {
  if (e.game !== 'gundam' || !e.stopAtUndefeated) return false;
  const matches = e.matches.filter((m) => m.phase !== 'cut');
  const last = Math.max(0, ...matches.map((m) => m.round));
  if (!last) return false;
  for (let r = 1; r <= last; r++) {
    const ms = matches.filter((m) => m.round === r);
    if (
      !ms.length ||
      ms.some((m) => !m.result) ||
      new Set(ms.flatMap((m) => (m.b ? [m.a, m.b] : [m.a]))).size !== e.players.length
    )
      return false;
  }
  const winners = e.players.filter((p) =>
    matches
      .filter((m) => m.a === p.id || m.b === p.id)
      .every(
        (m) =>
          m.result === 'bye' ||
          (m.result === 'a' && m.a === p.id) ||
          (m.result === 'b' && m.b === p.id),
      ),
  );
  return winners.length === 1;
}
