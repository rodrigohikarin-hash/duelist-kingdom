/*
 * Títulos de cada posição mensal. Pokémon e One Piece limitam os títulos
 * especiais às posições 2 a 5; a ordem é definida em ranking.mjs.
 */
export const MONTHLY_TIERS = {
  yugioh: [
    { id: 'king', label: 'Rei dos Duelistas', max: 1, range: '1º lugar' },
    { id: 'obelisk', label: 'Obelisco Azul', max: 8, range: '2º–8º lugar' },
    { id: 'ra', label: 'Rá Amarelo', max: 16, range: '9º–16º lugar' },
    { id: 'slifer', label: 'Slifer Vermelho', max: Infinity, range: '17º em diante' },
  ],
  pokemon: [
    { id: 'champion', label: 'Campeão da Liga', max: 1, range: '1º lugar' },
    { id: 'elite', label: 'Elite 4', max: 5, range: '2º–5º lugar' },
  ],
  onepiece: [
    { id: 'pirate', label: 'Rei dos piratas', max: 1, range: '1º lugar' },
    { id: 'emperor', label: '4 Imperadores', max: 5, range: '2º–5º lugar' },
  ],
};
// O mês só fecha quando o calendário de São Paulo já avançou para o mês seguinte.
export function isMonthFinalized(month, now = new Date()) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return false;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year').value;
  const monthNumber = parts.find((part) => part.type === 'month').value;
  const currentMonth = `${year}-${monthNumber}`;
  return month < currentMonth;
}

export function monthlyTitle(game, rank, finalized = false) {
  if (!finalized || !Number.isInteger(rank) || rank < 1) return null;
  const tier = MONTHLY_TIERS[game]?.find((t) => rank <= t.max);
  return tier ? { id: tier.id, label: tier.label } : null;
}
