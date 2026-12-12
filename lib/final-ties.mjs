import { swissStandings } from './swiss-core.mjs';
import { swissComplete, cutMatches } from './top-cut.mjs';
const randomBelow = (n) => {
  const values = new Uint32Array(1),
    limit = Math.floor(4294967296 / n) * n;
  do {
    crypto.getRandomValues(values);
  } while (values[0] >= limit);
  return values[0] % n;
};
export function resolveFinalTies(
  event,
  { randomInt = randomBelow, now = () => new Date().toISOString() } = {},
) {
  if (
    !['riftbound', 'gundam'].includes(event.game) ||
    !swissComplete(event) ||
    cutMatches(event).length
  )
    throw Error(
      'Conclua o suíço de Riftbound/Gundam antes de resolver os empates, sem iniciar o corte.',
    );
  if (event.tieOrder) throw Error('Os empates já foram homologados e salvos.');
  const rows = swissStandings(event),
    groups = new Map(),
    decisions = [];
  for (const p of rows) {
    if (!groups.has(p.key)) groups.set(p.key, []);
    groups.get(p.key).push(p.id);
  }
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    const direct =
      event.game === 'gundam' && ids.length === 2
        ? event.matches.find(
            (m) =>
              m.phase !== 'cut' &&
              ids.includes(m.a) &&
              ids.includes(m.b) &&
              ['a', 'b'].includes(m.result),
          )
        : null;
    if (direct) {
      const winner = direct[direct.result];
      ids.sort((a, b) => (a === winner ? -1 : b === winner ? 1 : 0));
    } else
      for (let i = ids.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    decisions.push({
      method: direct ? 'Confronto direto' : 'Sorteio de posição (não altera partidas)',
      players: [...ids],
    });
  }
  if (!decisions.length) throw Error('Não há empates completos a resolver.');
  return {
    tieOrder: [...groups.values()].flat(),
    tieDecisions: decisions,
    tieApprovedAt: now(),
  };
}
