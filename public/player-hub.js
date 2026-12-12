import { GAMES } from './swiss-core.mjs';
import { escapeOptionalHtml as esc } from './ui/dom.js';
const $ = (id) => document.getElementById(id);
const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
}).formatToParts(new Date());
const month =
  parts.find((p) => p.type === 'year').value +
  '-' +
  parts.find((p) => p.type === 'month').value;
$('hubMonth').value = $('hubAgendaMonth').value = month;
const games = Object.entries(GAMES)
  .map(([id, g]) => `<option value="${id}">${esc(g.name)}</option>`)
  .join('');
$('hubGame').innerHTML = games;
$('hubAgendaGame').insertAdjacentHTML(
  'beforeend',
  games + '<option value="other">Outros / comunidade</option>',
);
let hubVersion = 0,
  agendaVersion = 0,
  data = null;
const money = (v) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v / 100);
const options = (items, first) =>
  `<option value="">${first}</option>` +
  items.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
async function read(url) {
  const r = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  });
  const d = await r.json();
  if (!r.ok)
    throw Object.assign(Error(d.error || 'Falha ao consultar os dados.'), {
      status: r.status,
    });
  return d;
}
function renderStores() {
  const stores =
    data?.stores.filter((s) => !$('hubStore').value || s.id === $('hubStore').value) ||
    [];
  $('hubStores').innerHTML = stores.length
    ? stores
        .map(
          (s) =>
            `<article class="hub-card"><h3>${esc(s.name)}</h3><p>Créditos na loja</p><p class="hub-balance">${s.creditCents === null ? 'Sem carteira vinculada' : money(s.creditCents)}</p><p>${s.loyalty} pontos de fidelidade</p><h4>Meu ranking · ${esc(GAMES[data.game].name)} · ${esc(data.month.split('-').reverse().join('/'))}</h4>${s.ranking.length ? s.ranking.map((p) => `<dl><dt>Posição</dt><dd>${p.rank}º</dd><dt>Pontos</dt><dd>${p.points}</dd><dt>Torneios</dt><dd>${p.events}</dd><dt>Vitórias / empates / derrotas</dt><dd>${p.wins} / ${p.draws} / ${p.losses}</dd>${p.monthlyTitle ? `<dt>Título mensal</dt><dd>${esc(p.monthlyTitle.label)}</dd>` : ''}</dl>`).join('') : '<p>Sem resultado vinculado à sua conta neste mês e jogo.</p>'}</article>`,
        )
        .join('')
    : '<p>Nenhuma loja parceira vinculada à sua conta. Participe de uma loja em <a href="/lojas.html">Lojas e comunidade</a> ou solicite um convite à organização.</p>';
}
async function loadHub() {
  $('hubSignIn').hidden = true;
  const n = ++hubVersion;
  $('hubStores').innerHTML = '';
  data = null;
  $('hubStatus').classList.remove('hub-error');
  $('hubStatus').textContent = 'Consultando seus créditos e rankings…';
  try {
    const d = await read(
      '/api/player-dashboard?' +
        new URLSearchParams({ month: $('hubMonth').value, game: $('hubGame').value }),
    );
    if (n !== hubVersion) return;
    data = d;
    const selected = $('hubStore').value;
    $('hubStore').innerHTML = options(d.stores, 'Todas as minhas lojas');
    $('hubStore').value = d.stores.some((s) => s.id === selected) ? selected : '';
    renderStores();
    $('hubStatus').textContent =
      `Dados atualizados · ${d.stores.length} loja(s) parceira(s).`;
  } catch (e) {
    if (n !== hubVersion) return;
    $('hubSignIn').hidden = e.status !== 401;
    $('hubStatus').textContent = e.message;
    $('hubStatus').classList.add('hub-error');
  }
}
async function loadAgenda() {
  const n = ++agendaVersion;
  $('hubAgenda').innerHTML = $('hubCalendar').innerHTML = '';
  $('hubAgendaStatus').textContent = 'Carregando a agenda…';
  $('hubAgendaStatus').classList.remove('hub-error');
  try {
    const d = await read(
      '/api/calendar?' +
        new URLSearchParams({
          month: $('hubAgendaMonth').value,
          store: $('hubAgendaStore').value,
          game: $('hubAgendaGame').value,
        }),
    );
    if (n !== agendaVersion) return;
    const selected = $('hubAgendaStore').value;
    $('hubAgendaStore').innerHTML = options(d.stores, 'Todas as lojas');
    $('hubAgendaStore').value = d.stores.some((s) => s.id === selected) ? selected : '';
    const [year, m] = d.month.split('-').map(Number),
      first = new Date(year, m - 1, 1),
      days = new Date(year, m, 0).getDate();
    $('hubCalendar').innerHTML =
      ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
        .map((x) => `<div class="hub-weekday">${x}</div>`)
        .join('') +
      Array.from({ length: first.getDay() }, () => '<div class="hub-day"></div>').join(
        '',
      ) +
      Array.from({ length: days }, (_, i) => {
        const date = d.month + '-' + String(i + 1).padStart(2, '0');
        return `<div class="hub-day"><strong>${i + 1}</strong>${d.events.map((e, index) => (e.date === date ? `<a href="#hub-event-${index}">${esc(e.time)} ${esc(e.title)}${e.status === 'cancelled' ? ' · Cancelado' : ''}</a>` : '')).join('')}</div>`;
      }).join('');
    $('hubAgenda').innerHTML = d.events.length
      ? d.events
          .map(
            (e, index) =>
              `<article class="hub-card" id="hub-event-${index}"><p>${esc(e.date.split('-').reverse().join('/'))} · ${esc(e.time)}</p><h3>${esc(e.title)}</h3><strong>${esc(e.storeName)}</strong><p>${esc(GAMES[e.game]?.name || 'Comunidade')} · ${e.type === 'tournament' ? 'Torneio' : 'Evento'}</p><p>${esc(e.location)}</p><p class="hub-description">${esc(e.description)}</p>${e.status === 'cancelled' ? '<p class="hub-cancelled">Cancelado</p>' : e.link ? `<a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">Informações e inscrição</a>` : ''}</article>`,
          )
          .join('')
      : '<p>Nenhum evento neste período e filtros. Escolha outro mês ou loja.</p>';
    $('hubAgendaStatus').textContent = `${d.events.length} evento(s) encontrado(s).`;
  } catch (e) {
    if (n !== agendaVersion) return;
    $('hubAgendaStatus').textContent = e.message;
    $('hubAgendaStatus').classList.add('hub-error');
  }
}
$('hubForm').onsubmit = (e) => {
  e.preventDefault();
  loadHub();
};
$('hubRefresh').onclick = loadHub;
$('hubStore').onchange = renderStores;
$('hubAgendaForm').onsubmit = (e) => {
  e.preventDefault();
  loadAgenda();
};
for (const id of ['hubAgendaStore', 'hubAgendaGame', 'hubAgendaMonth'])
  $(id).onchange = () => {
    if ($('hubAgendaMonth').validity.valid) loadAgenda();
  };
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    loadHub();
    loadAgenda();
  }
});
loadHub();
loadAgenda();
