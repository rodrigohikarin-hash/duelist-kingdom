import { GAMES } from './swiss-core.mjs';
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { status });
};
const text = (v, max, required = true) => {
  if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim()))
    fail('Preencha os campos obrigatórios dentro dos limites.');
  return v.trim();
};
const date = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number(v.slice(0, 4)) >= 2020 &&
  !Number.isNaN(Date.parse(v + 'T12:00:00Z')) &&
  new Date(v + 'T12:00:00Z').toISOString().slice(0, 10) === v;
export async function calendar(db, req) {
  try {
    const url = new URL(req.url),
      user = req.headers.get('oai-authenticated-user-id') || '';
    if (req.method === 'GET') {
      const month = url.searchParams.get('month') || new Date().toISOString().slice(0, 7),
        game = url.searchParams.get('game') || '',
        store = url.searchParams.get('store') || '',
        kind = url.searchParams.get('type') || '';
      if (
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
        (game && !Object.hasOwn(GAMES, game) && game !== 'other') ||
        (kind && !['tournament', 'event'].includes(kind)) ||
        store.length > 200
      )
        fail('Filtros inválidos.');
      const stores = (
        await db
          .prepare(
            "SELECT id,data FROM stores WHERE json_extract(data,'$.published')=1 ORDER BY json_extract(data,'$.name') LIMIT 500",
          )
          .all()
      ).results.map((s) => ({ id: s.id, name: JSON.parse(s.data).name }));
      const managed = user
        ? (
            await db
              .prepare(
                "SELECT s.id,s.data FROM stores s JOIN store_members m ON m.store=s.id WHERE m.user=? AND m.role IN ('owner','staff') ORDER BY json_extract(s.data,'$.name') LIMIT 200",
              )
              .bind(user)
              .all()
          ).results.map((s) => ({
            id: s.id,
            name: JSON.parse(s.data).name,
            published: !!JSON.parse(s.data).published,
          }))
        : [];
      const rows = await db
        .prepare(
          "SELECT r.store,r.id,r.data,s.data AS shop FROM store_records r JOIN stores s ON s.id=r.store WHERE r.kind='calendar' AND json_extract(s.data,'$.published')=1 AND json_extract(r.data,'$.status') IN ('published','cancelled') AND json_extract(r.data,'$.date')>=? AND json_extract(r.data,'$.date')<=? ORDER BY json_extract(r.data,'$.date'),json_extract(r.data,'$.time'),r.id LIMIT 1001",
        )
        .bind(month + '-01', month + '-31')
        .all();
      if (rows.results.length > 1000)
        fail(
          'Este mês tem muitos eventos. Consulte a organização para ajustar a agenda.',
          413,
        );
      const events = rows.results
        .map((r) => ({
          ...JSON.parse(r.data),
          id: r.id,
          store: r.store,
          storeName: JSON.parse(r.shop).name,
        }))
        .filter(
          (e) =>
            (!game || e.game === game) &&
            (!store || e.store === store) &&
            (!kind || e.type === kind),
        );
      const mine = user
        ? (
            await db
              .prepare(
                "SELECT r.store,r.id,r.data,s.data AS shop FROM store_records r JOIN stores s ON s.id=r.store JOIN store_members m ON m.store=r.store WHERE r.kind='calendar' AND m.user=? AND m.role IN ('owner','staff') AND json_extract(r.data,'$.date')>=? AND json_extract(r.data,'$.date')<=? ORDER BY json_extract(r.data,'$.date') LIMIT 1000",
              )
              .bind(user, month + '-01', month + '-31')
              .all()
          ).results.map((r) => ({
            ...JSON.parse(r.data),
            id: r.id,
            store: r.store,
            storeName: JSON.parse(r.shop).name,
          }))
        : [];
      return json({
        month,
        events,
        stores,
        managedStores: managed,
        managedEvents: mine,
        games: GAMES,
      });
    }
    if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
    if (!user) fail('Entre na sua conta para publicar.', 401);
    if (req.headers.get('origin') !== url.origin) fail('Origem inválida.', 403);
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 20000) fail('Evento muito grande.', 413);
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      fail('Dados inválidos.');
    }
    const store = text(b.store, 200),
      member = await db
        .prepare('SELECT role FROM store_members WHERE store=? AND user=?')
        .bind(store, user)
        .first();
    if (!member || !['owner', 'staff'].includes(member.role))
      fail('Somente a gestão desta loja pode publicar eventos.', 403);
    const shop = await db
      .prepare('SELECT data FROM stores WHERE id=?')
      .bind(store)
      .first();
    if (!shop) fail('Loja não encontrada.', 404);
    const id = b.id ? text(b.id, 100) : crypto.randomUUID();
    const old = await db
      .prepare(
        "SELECT data FROM store_records WHERE store=? AND kind='calendar' AND id=?",
      )
      .bind(store, id)
      .first();
    const previous = old ? JSON.parse(old.data) : null;
    if (!Number.isSafeInteger(b.revision) || b.revision !== (previous?.revision || 0))
      fail('Este evento mudou. Atualize a página antes de editar.', 409);
    if (
      !['draft', 'published', 'cancelled'].includes(b.status) ||
      !['tournament', 'event'].includes(b.type)
    )
      fail('Tipo ou situação inválidos.');
    if (b.status !== 'draft' && !JSON.parse(shop.data).published)
      fail('Publique o perfil da loja na área de lojas antes de anunciar na agenda.');
    if (!date(b.date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.time))
      fail('Data ou horário inválidos.');
    if (!Object.hasOwn(GAMES, b.game) && b.game !== 'other') fail('Jogo inválido.');
    let link = text(b.link || '', 1000, false);
    if (link) {
      let parsed;
      try {
        parsed = new URL(link);
      } catch {
        fail('Link inválido.');
      }
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password)
        fail('Use um link HTTPS válido.');
      link = parsed.href;
    }
    const data = {
      title: text(b.title, 120),
      description: text(b.description || '', 3000, false),
      location: text(b.location, 250),
      date: b.date,
      time: b.time,
      game: b.game,
      type: b.type,
      status: b.status,
      link,
      revision: (previous?.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    const result = old
      ? await db
          .prepare(
            "UPDATE store_records SET data=? WHERE store=? AND kind='calendar' AND id=? AND json_extract(data,'$.revision')=?",
          )
          .bind(JSON.stringify(data), store, id, b.revision)
          .run()
      : await db
          .prepare(
            "INSERT INTO store_records(store,kind,id,data) VALUES(?,'calendar',?,?) ON CONFLICT(store,kind,id) DO NOTHING",
          )
          .bind(store, id, JSON.stringify(data))
          .run();
    if (!result.meta.changes) fail('Este evento mudou. Atualize a página.', 409);
    return json({ id, store, ...data });
  } catch (error) {
    return json(
      {
        error: error.status
          ? error.message
          : 'Não foi possível consultar ou salvar a agenda.',
      },
      error.status || 500,
    );
  }
}
