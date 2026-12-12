import { GAMES } from './swiss-core.mjs';
import { googleAvailability, startGoogle } from './google-access.js';
import { escapeOptionalHtml as esc } from './ui/dom.js';
const $ = (id) => document.getElementById(id),
  money = (c) =>
    (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let user = null,
  stores = [],
  data = null,
  epoch = 0,
  managementVersion = 0;
const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
}).formatToParts(new Date());
$('month').value =
  parts.find((p) => p.type === 'year').value +
  '-' +
  parts.find((p) => p.type === 'month').value;
$('game').innerHTML = Object.entries(GAMES)
  .map(([id, g]) => `<option value="${id}">${esc(g.name)}</option>`)
  .join('');
const options = (items, first) =>
  `<option value="">${esc(first)}</option>` +
  items.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
async function api(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const d = await r.json();
  if (!r.ok) {
    if (r.status === 401) {
      clear();
      location.replace('/entrar');
    }
    throw Error(
      typeof d.error === 'string' ? d.error : d.message || 'Não foi possível concluir.',
    );
  }
  return d;
}
function clear() {
  epoch++;
  managementVersion++;
  user = null;
  data = null;
  stores = [];
  for (const id of [
    'greeting',
    'identity',
    'myBalances',
    'myLinks',
    'linkedPlayers',
    'inviteCode',
  ])
    $(id).textContent = '';
  $('profileForm').reset();
  $('management').hidden = true;
  $('codeLabel').hidden = true;
  $('googleLink').disabled = true;
  $('googleLinkStatus').textContent = '';
}
function renderBalances() {
  const selected = $('storeFilter').value,
    list = data.stores.filter((s) => !selected || s.id === selected);
  $('myBalances').innerHTML = list.length
    ? list
        .map(
          (s) =>
            `<article class="card"><h3>${esc(s.name)}</h3><p>Meus créditos nesta loja</p><p class="balance">${s.creditCents === null ? 'Sem carteira vinculada' : money(s.creditCents)}</p><p>${s.loyalty} pontos de fidelidade</p><h3>Meu ranking · ${esc(GAMES[data.game].name)}</h3>${s.ranking.length ? s.ranking.map((p) => `<dl><dt>Posição</dt><dd>${p.rank}º</dd><dt>Pontos</dt><dd>${p.points}</dd><dt>Torneios</dt><dd>${p.events}</dd><dt>Vitórias / empates / derrotas</dt><dd>${p.wins} / ${p.draws} / ${p.losses}</dd></dl>`).join('') : '<p>Sem resultados vinculados neste mês e jogo.</p>'}</article>`,
        )
        .join('')
    : '<div class="card"><h3>Sua jornada começa com um vínculo</h3><p>Peça à equipe da loja um código para vincular o cadastro correto à sua conta.</p></div>';
}
async function load() {
  const version = ++epoch;
  $('accountStatus').textContent = 'Conferindo sua conta e seus acessos…';
  $('myBalances').innerHTML = '';
  try {
    const [me, personal, links] = await Promise.all([
      api('/api/avalon-me'),
      api(
        '/api/player-dashboard?' +
          new URLSearchParams({ month: $('month').value, game: $('game').value }),
      ),
      api('/api/player-identity'),
    ]);
    if (version !== epoch) return;
    if (me.user.id !== personal.accountId || me.user.id !== links.accountId) {
      clear();
      $('accountStatus').textContent =
        'A conta mudou durante a consulta. Use Atualizar dados.';
      return;
    }
    user = me.user;
    const googleEnabled = await googleAvailability();
    if (version !== epoch) return;
    $('passwordForm').closest('details').hidden = !me.authMethods.password;
    $('googleLink').hidden = me.authMethods.google;
    $('googleLink').disabled = !googleEnabled;
    $('googleLinkStatus').textContent = me.authMethods.google
      ? 'Sua conta Google está vinculada. Use Entrar com Google na próxima visita.'
      : googleEnabled
        ? 'Confira que o e-mail escolhido no Google é ' + me.user.email + '.'
        : 'O acesso Google está aguardando configuração pela administração.';
    if (
      new URLSearchParams(location.search).get('google') === 'erro' ||
      new URLSearchParams(location.search).has('error')
    )
      $('googleLinkStatus').textContent =
        'O vínculo não foi concluído. Use uma conta Google com o mesmo e-mail e tente novamente após entrar com sua senha Avalon.';
    stores = me.stores;
    data = personal;
    $('greeting').textContent = 'Olá, ' + user.name;
    $('identity').textContent =
      'Minha conta: ' + user.email + ' · Identificador: ' + user.id;
    $('profileForm').elements.name.value = user.name;
    const selected = $('storeFilter').value;
    $('storeFilter').innerHTML = options(data.stores, 'Todas as minhas lojas');
    $('storeFilter').value = data.stores.some((s) => s.id === selected) ? selected : '';
    renderBalances();
    $('myLinks').innerHTML = links.links
      .map(
        (l) =>
          `<p class="linked-player"><strong>${esc(l.storeName)}</strong><br>Meu ID nessa loja: ${esc(l.rankingId)}</p>`,
      )
      .join('');
    const managed = stores.filter((s) => ['owner', 'staff'].includes(s.role)),
      old = $('managedStore').value;
    $('management').hidden = !managed.length;
    $('managedStore').innerHTML = managed
      .map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`)
      .join('');
    if (managed.some((s) => s.id === old)) $('managedStore').value = old;
    if (managed.length) await loadManagement();
    if (version !== epoch) return;
    $('accountStatus').textContent =
      'Dados atualizados. As permissões são conferidas pelo servidor.';
  } catch (e) {
    if (version === epoch) $('accountStatus').textContent = e.message;
  }
}
async function loadManagement() {
  const version = ++managementVersion,
    store = $('managedStore').value;
  $('codeLabel').hidden = true;
  $('inviteCode').value = '';
  $('inviteStatus').textContent = 'Carregando os vínculos desta loja…';
  $('inviteForm').querySelector('button').disabled = true;
  try {
    const d = await api('/api/player-identity?store=' + encodeURIComponent(store));
    if (version !== managementVersion) return;
    $('invitePlayer').innerHTML = options(
      d.players.map((p) => ({ id: p.rankingId, name: p.name + ' · ' + p.rankingId })),
      'Escolha o jogador',
    );
    $('inviteWallet').innerHTML = options(d.wallets, 'Sem carteira vinculada');
    $('linkedPlayers').innerHTML =
      d.links
        .map(
          (p) =>
            `<p class="linked-player"><strong>${esc(p.name)}</strong> · ID ${esc(p.ranking_id)}<br>Carteira: ${esc(p.wallet_id || 'nenhuma')}</p>`,
        )
        .join('') || '<p>Nenhum jogador vinculado ainda.</p>';
    $('inviteStatus').textContent =
      'Confira o jogador e a carteira antes de gerar o código.';
  } catch (e) {
    if (version === managementVersion) $('inviteStatus').textContent = e.message;
  } finally {
    if (version === managementVersion)
      $('inviteForm').querySelector('button').disabled = false;
  }
}
async function submit(form, status, action) {
  const button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  $(status).textContent = 'Processando…';
  try {
    await action();
  } catch (e) {
    $(status).textContent = e.message;
    $(status).classList.add('error');
  } finally {
    button.disabled = false;
  }
}
$('filters').onsubmit = (e) => {
  e.preventDefault();
  load();
};
$('storeFilter').onchange = () => {
  if (data) renderBalances();
};
$('refresh').onclick = load;
$('managedStore').onchange = loadManagement;
$('claimForm').onsubmit = (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  submit(form, 'claimStatus', async () => {
    await api('/api/player-identity', {
      action: 'accept',
      code: form.elements.code.value.trim(),
    });
    form.reset();
    $('claimStatus').textContent =
      'Vínculo confirmado na sua conta. Nenhum saldo foi alterado.';
    await load();
  });
};
$('inviteForm').onsubmit = (e) => {
  e.preventDefault();
  const form = e.currentTarget,
    store = $('managedStore').value,
    version = managementVersion;
  submit(form, 'inviteStatus', async () => {
    const result = await api('/api/player-identity?store=' + encodeURIComponent(store), {
      action: 'invite',
      rankingId: $('invitePlayer').value,
      walletId: $('inviteWallet').value || null,
    });
    if (version !== managementVersion) return;
    $('inviteCode').value = result.code;
    $('codeLabel').hidden = false;
    $('inviteStatus').textContent =
      'Código gerado. Entregue somente ao jogador correto; válido por 24 horas e para uma única conta.';
  });
};
$('profileForm').onsubmit = (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  submit(form, 'profileStatus', async () => {
    await api('/api/avalon-auth/update-user', { name: form.elements.name.value.trim() });
    $('profileStatus').textContent =
      'Seu nome foi atualizado. Seu identificador continua igual.';
    await load();
  });
};
$('passwordForm').onsubmit = (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  submit(form, 'passwordStatus', async () => {
    await api('/api/avalon-auth/change-password', {
      currentPassword: form.elements.currentPassword.value,
      newPassword: form.elements.newPassword.value,
      revokeOtherSessions: true,
    });
    form.reset();
    $('passwordStatus').textContent =
      'Senha alterada; as outras sessões foram encerradas.';
  });
};
$('signOut').onclick = async () => {
  const button = $('signOut');
  button.disabled = true;
  try {
    await api('/api/avalon-auth/sign-out', {});
    clear();
    location.replace('/entrar');
  } catch (e) {
    $('accountStatus').textContent = e.message;
    button.disabled = false;
  }
};
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    clear();
    load();
  }
});
if ('BroadcastChannel' in window) {
  const channel = new BroadcastChannel('avalon-auth');
  channel.onmessage = () => {
    clear();
    location.replace('/entrar');
  };
  $('signOut').addEventListener('click', () => channel.postMessage('changed'));
}
$('googleLink').onclick = async () => {
  $('googleLink').disabled = true;
  try {
    await startGoogle(true,user?.id);
  } catch (e) {
    $('googleLinkStatus').textContent = e.message;
    $('googleLink').disabled = false;
  }
};
load();
