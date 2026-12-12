import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createAvalonAuth } from '../lib/avalon-auth.mjs';
import { avalonApi } from '../lib/avalon-api.mjs';
import { localD1 } from './local-d1.mjs';

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
};
const root = path.resolve(
  arg('--root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')),
);
const dataRoot = path.join(root, 'Dados-de-teste');
fs.mkdirSync(dataRoot, { recursive: true });
const filename = path.join(dataRoot, 'avalon-contas-testes.sqlite');
if (!fs.existsSync(filename))
  fs.copyFileSync(
    path.join(root, 'fixtures', 'template-testes.sqlite'),
    filename,
    fs.constants.COPYFILE_EXCL,
  );
const sqlite = new DatabaseSync(filename);
sqlite.exec('PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000');
if (
  sqlite
    .prepare(
      "SELECT count(*) AS n FROM stores WHERE json_extract(data,'$.name') NOT LIKE 'TESTE%' ",
    )
    .get().n
)
  throw Error('A demonstração aceita somente o banco fictício da etapa 1.');
if (
  !sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='avalon_user'")
    .get()
)
  sqlite.exec(
    fs
      .readFileSync(path.join(root, 'fixtures', 'auth-migration.sql'), 'utf8')
      .replaceAll('--> statement-breakpoint', ''),
  );
let context,
  origin,
  ready = false;
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};
const server = http.createServer(async (req, res) => {
  try {
    if (!ready) {
      res.writeHead(503);
      res.end('Preparando a demonstração…');
      return;
    }
    if (req.headers.host !== new URL(origin).host) {
      res.writeHead(403);
      res.end('Origem inválida.');
      return;
    }
    const url = new URL(req.url, origin);
    if (url.pathname === '/etapa2-health') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ app: 'avalon-etapa2', localOnly: true }));
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers))
        if (
          value !== undefined &&
          !key.startsWith('oai-authenticated-') &&
          !['cf-connecting-ip', 'x-forwarded-for', 'forwarded'].includes(key)
        )
          headers.set(key, Array.isArray(value) ? value.join(',') : value);
      headers.set('cf-connecting-ip', req.socket.remoteAddress || '127.0.0.1');
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 6 * 1024 * 1024) {
          res.writeHead(413);
          res.end('Solicitação grande demais.');
          return;
        }
        chunks.push(chunk);
      }
      const request = new Request(url, {
        method: req.method,
        headers,
        ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
      });
      const response = await avalonApi(context, request);
      for (const [key, value] of response.headers)
        if (key !== 'set-cookie') res.setHeader(key, value);
      const cookies = response.headers.getSetCookie();
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      res.statusCode = response.status;
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405);
      res.end();
      return;
    }
    const aliases = {
      '/': 'entrar-avalon.html',
      '/entrar': 'entrar-avalon.html',
      '/conta': 'conta-avalon.html',
      '/calendario': 'calendario.html',
    };
    const relative =
        aliases[url.pathname] || decodeURIComponent(url.pathname).replace(/^\/+/, ''),
      publicRoot = path.join(root, 'public'),
      file = path.resolve(publicRoot, relative);
    if (
      !file.startsWith(publicRoot + path.sep) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    ) {
      res.writeHead(404);
      res.end('Página não encontrada.');
      return;
    }
    let bytes = fs.readFileSync(file);
    if (path.extname(file) === '.html')
      bytes = Buffer.from(
        bytes
          .toString('utf8')
          .replace(
            '<body>',
            '<body><div class="local-demo-banner" role="note" style="padding:.6rem 1rem;background:#ffd66e;color:#171923;font-weight:700;text-align:center">ETAPA 2 · TESTE LOCAL · Dados fictícios · Nenhuma alteração no site publicado</div>',
          ),
      );
    res.writeHead(200, {
      'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    console.error('preview request:', error.name);
    if (!res.headersSent)
      res.writeHead(500, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
    res.end(
      JSON.stringify({
        error: 'Falha na demonstração local. Confira o registro de teste.',
      }),
    );
  }
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(Number(arg('--port', '0')), '127.0.0.1', resolve);
});
origin = 'http://127.0.0.1:' + server.address().port;
const auth = createAvalonAuth(sqlite, {
  secret: randomBytes(48).toString('base64url'),
  baseURL: origin,
  local: true,
});
context = { db: localD1(sqlite), auth };
const accounts = [
  ['ana', 'TESTE — Ana Fictícia', 'AnaEtapa2!2026'],
  ['bruno', 'TESTE — Bruno Fictício', 'BrunoEtapa2!2026'],
  ['lojaa', 'TESTE — Equipe Loja A', 'LojaAEtapa2!2026'],
  ['lojab', 'TESTE — Equipe Loja B', 'LojaBEtapa2!2026'],
];
const users = {};
for (const [label, name, password] of accounts) {
  const email = label + '@avalon.test';
  let user = sqlite
    .prepare('SELECT id,name,email FROM avalon_user WHERE email=?')
    .get(email);
  if (!user)
    user = (await auth.api.signUpEmail({ body: { name, email, password } })).user;
  users[label] = user;
}
const marker = sqlite
  .prepare(
    "SELECT id FROM store_records WHERE kind='etapa2-fixture' AND id='ready' LIMIT 1",
  )
  .get();
if (!marker) {
  const stores = sqlite.prepare('SELECT id,data FROM stores ORDER BY id').all();
  const byLetter = {};
  for (const store of stores) {
    const profile = JSON.parse(store.data),
      letter = profile.name.endsWith('A') ? 'a' : 'b',
      owner = users['loja' + letter].id;
    byLetter[letter] = store.id;
    profile.published = true;
    sqlite
      .prepare('UPDATE stores SET owner=?,data=? WHERE id=?')
      .run(owner, JSON.stringify(profile), store.id);
    sqlite.prepare('DELETE FROM store_members WHERE store=?').run(store.id);
    sqlite
      .prepare('INSERT INTO store_members VALUES(?,?,?)')
      .run(store.id, owner, 'owner');
    const row = sqlite
        .prepare('SELECT id,data FROM tournaments WHERE owner_id=? LIMIT 1')
        .get(store.id),
      event = JSON.parse(row.data);
    event.status = 'done';
    event.matches = [
      {
        round: 1,
        table: 1,
        a: event.players[0].id,
        b: event.players[1].id,
        result: letter === 'a' ? 'a' : 'b',
      },
    ];
    sqlite
      .prepare("UPDATE tournaments SET status='done',data=? WHERE owner_id=? AND id=?")
      .run(JSON.stringify(event), store.id, event.id);
  }
  const cookieFor = async (label) => {
    const r = await auth.api.signInEmail({
      body: {
        email: label + '@avalon.test',
        password: accounts.find((a) => a[0] === label)[2],
      },
      asResponse: true,
    });
    return r.headers.get('set-cookie').split(';')[0];
  };
  for (const [letter, label, rankingId] of [
    ['a', 'ana', 'TESTE-J001'],
    ['b', 'bruno', 'TESTE-J002'],
  ]) {
    const ownerCookie = await cookieFor('loja' + letter),
      playerCookie = await cookieFor(label);
    const call = (url, cookie, body) =>
      avalonApi(
        context,
        new Request(origin + url, {
          method: 'POST',
          headers: { cookie, origin, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
    const r = await call('/api/player-identity?store=' + byLetter[letter], ownerCookie, {
      action: 'invite',
      rankingId,
      walletId: rankingId,
    });
    if (!r.ok) throw Error('Falha ao preparar vínculo fictício.');
    const code = (await r.json()).code;
    const accepted = await call('/api/player-identity', playerCookie, {
      action: 'accept',
      code,
    });
    if (!accepted.ok) throw Error('Falha ao confirmar vínculo fictício.');
  }
  sqlite
    .prepare(
      "INSERT INTO store_records(store,kind,id,data) VALUES(?,'etapa2-fixture','ready','{}')",
    )
    .run(byLetter.a);
}
ready = true;
console.log(JSON.stringify({ ready: true, url: origin + '/entrar', localOnly: true }));
function stop() {
  server.close(() => {
    sqlite.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2500).unref();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
if (process.argv.includes('--managed')) {
  process.stdin.resume();
  process.stdin.once('end', stop);
}
