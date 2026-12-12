// Somente leitura do histórico anterior à remoção do modo X–1.
// Mantém a proteção de resultados já vinculados a créditos efetivamente pagos.
export function existingPrize(sqlite, store, eventId) {
  const row = sqlite.prepare(
    'SELECT data FROM desktop_prize_awards WHERE store=? AND event_id=?',
  ).get(store, eventId);
  return row ? { ...JSON.parse(row.data), paid: true } : null;
}
