import { storeAccess } from './store-access.js';
import { headToHead } from './head-to-head.mjs';
import { GAMES } from './swiss-core.mjs';
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export async function getMatchHistory(db, request) {
  let context;
  try {
    context = await storeAccess(db, request);
  } catch (error) {
    return json({ error: error.message }, error.status || 500);
  }
  const q = new URL(request.url).searchParams;
  const game = q.get('game') || 'yugioh',
    player = q.get('player') || '',
    opponent = q.get('opponent') || '';
  const page = q.has('page') ? Number(q.get('page')) : 1,
    pageSize = q.has('pageSize') ? Number(q.get('pageSize')) : 25;
  if (
    !Object.hasOwn(GAMES, game) ||
    player.length > 700 ||
    opponent.length > 700 ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    return json({ error: 'Filtros do histórico inválidos.' }, 400);
  try {
    const rows = await db
      .prepare(
        "SELECT data FROM tournaments WHERE owner_id=? AND coalesce(json_extract(data,'$.game'),'yugioh')=? ORDER BY event_date DESC,id ASC",
      )
      .bind(context.scope, game)
      .all();
    return json(
      headToHead(
        rows.results.map((row) => JSON.parse(row.data)),
        { game, player, opponent, page, pageSize },
      ),
    );
  } catch (error) {
    return json(
      { error: error.message || 'Não foi possível consultar o histórico.' },
      400,
    );
  }
}
