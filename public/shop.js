/*
 * Interface comercial. O servidor valida permissões, saldos e estoque.
 * IDs de lançamento permanecem iguais nas tentativas após falha de conexão,
 * para que um clique repetido não duplique a movimentação.
 */
import { escapeHtml as esc } from './ui/dom.js';
import { GAMES } from './swiss-core.mjs';
const money = (value) =>
  (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value) =>
  new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const title = (unit) =>
  ({ stock: 'Estoque', brl: 'Crédito de cliente', event: 'Crédito do sistema' })[unit];
const gameName = (game) => GAMES[game]?.name || 'Outros / acessórios';
const root = () => document.getElementById('shopWorkspace');
let context,
  model,
  version = 0,
  tab = 'products',
  page = 0,
  historyUnit = '',
  historyEntity = '';
let editingProduct = null,
  editingCustomer = null,
  search = '',
  gameFilter = '',
  stockFilter = '';
const empty = (message) => `<p class="shop-empty">${esc(message)}</p>`;
const options = (rows, selected = '') =>
  rows
    .map(
      ([value, label]) =>
        `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
const field = (label, name, value = '', extra = '') =>
  `<label>${label}<input name="${name}" value="${esc(String(value))}" ${extra}></label>`;
const moneyValue = (value) => (value / 100).toFixed(2);
function cents(value) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value))
    throw Error('Use um valor em reais com até duas casas decimais.');
  const [whole, fraction = ''] = value.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (result > 1000000000) throw Error('O valor máximo é R$ 10.000.000,00.');
  return result;
}
function notice(message, error = false) {
  const node = root().querySelector('[data-shop-status]');
  if (node) {
    node.textContent = message;
    node.classList.toggle('error', error);
  }
}
async function request(body, query = '') {
  const res = await fetch(
    '/api/shop?store=' + encodeURIComponent(context.store) + query,
    {
      ...(body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
      signal: AbortSignal.timeout(20000),
    },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Não foi possível concluir.');
  return data;
}
async function load() {
  const current = ++version;
  notice('Atualizando estoque e créditos…');
  try {
    const data = await request(
      null,
      `&page=${page}&unit=${historyUnit}&entity=${encodeURIComponent(historyEntity)}`,
    );
    if (current !== version) return;
    model = data;
    render();
  } catch (error) {
    if (current === version) notice(error.message, true);
  }
}
export function mountShop(next) {
  const previous = context;
  context = next;
  const manage = next.mode !== 'player' && ['owner', 'staff'].includes(next.role);
  root().hidden = !manage;
  const own = document.getElementById('shopPlayerWallet');
  own.hidden = manage || next.role === 'visitor';
  if (!manage) {
    ++version;
    if (next.role !== 'visitor') {
      const selected = next.store;
      own.innerHTML =
        '<section class="panel"><h2>Meus créditos na loja</h2><p>Consultando saldo…</p></section>';
      request(null, '&self=1')
        .then((data) => {
          if (context.store !== selected || !root().hidden) return;
          own.innerHTML = `<section class="panel shop"><h2>Meus créditos na loja</h2>
          <p class="shop-wallet-value">${money(data.wallet?.balance || 0)}</p>
          <p>Créditos em reais para uso nesta loja, separados dos pontos de fidelidade.</p>
          ${
            data.wallet
              ? `<h3>Últimos lançamentos</h3>${
                  data.movements.length
                    ? `<div class="shop-table"><table><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>${data.movements
                        .map(
                          (m) =>
                            `<tr><td>${esc(date(m.created))}</td><td>${esc(m.reason)}</td><td>${m.delta > 0 ? '+' : ''}${money(m.delta)}</td></tr>`,
                        )
                        .join('')}</tbody></table></div>`
                    : empty('Seu extrato ainda não tem lançamentos.')
                }`
              : empty('Peça à equipe para cadastrar seus créditos e vincular sua conta.')
          }</section>`;
        })
        .catch((error) => {
          if (context.store === selected) own.textContent = error.message;
        });
    }
    return;
  }
  if (!previous || previous.store !== next.store || previous.mode !== next.mode) {
    tab = 'products';
    page = 0;
    historyEntity = '';
    historyUnit = '';
    editingProduct = editingCustomer = null;
    search = gameFilter = stockFilter = '';
    model = null;
  }
  if (!model)
    root().innerHTML = `<section class="panel shop"><h2>Produtos, estoque e créditos</h2><p data-shop-status role="status">Carregando…</p><button data-shop="refresh" type="button" class="secondary">Tentar novamente</button></section>`;
  root().onclick = click;
  load();
}
function productForm() {
  const p = editingProduct || {
    id: crypto.randomUUID(),
    revision: 0,
    sku: '',
    name: '',
    game: 'yugioh',
    category: 'Booster',
    cost: 0,
    price: 0,
    minimum: 0,
    active: 1,
  };
  return `<details class="shop-form-panel" ${editingProduct ? 'open' : ''}><summary>${editingProduct ? 'Editar produto' : 'Cadastrar produto'}</summary>
    <form id="shopProductForm" data-id="${esc(p.id)}" data-revision="${p.revision}">
      <div class="shop-grid">${field('Nome do produto', 'name', p.name, 'required maxlength="120"')}
      ${field('SKU / código único', 'sku', p.sku, 'required maxlength="40" pattern="[A-Za-z0-9_.-]+"')}
      <label>Jogo<select name="game">${options([...Object.entries(GAMES).map(([k, g]) => [k, g.name]), ['other', 'Outros / acessórios']], p.game)}</select></label>
      ${field('Categoria', 'category', p.category, 'required maxlength="60" list="shopCategories"')}
      ${field('Custo unitário (R$)', 'cost', moneyValue(p.cost), 'type="number" min="0" max="10000000" step="0.01" required')}
      ${field('Preço de venda (R$)', 'price', moneyValue(p.price), 'type="number" min="0" max="10000000" step="0.01" required')}
      ${field('Estoque mínimo', 'minimum', p.minimum, 'type="number" min="0" max="1000000" step="1" required')}
      <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Produto ativo</label></div>
      <datalist id="shopCategories"><option>Booster</option><option>Deck</option><option>Carta avulsa</option><option>Acessório</option><option>Playmat</option></datalist>
      <p>O produto começa com estoque zero. Registre a primeira entrada em Movimentar estoque.</p>
      <div class="shop-actions"><button class="primary">${editingProduct ? 'Salvar produto' : 'Cadastrar produto'}</button>${editingProduct ? '<button type="button" class="secondary" data-shop="cancel-product">Cancelar edição</button>' : ''}</div>
    </form></details>`;
}
function productsView() {
  return `${productForm()}<details class="shop-form-panel"><summary>Movimentar estoque</summary>
    <form id="shopStockForm" data-request="${crypto.randomUUID()}"><div class="shop-grid">
    <label>Produto<select name="entity" required><option value="">Selecione</option>${options(model.products.filter((p) => p.active).map((p) => [p.id, `${p.sku} · ${p.name} (${p.stock} un.)`]))}</select></label>
    <label>Movimentação<select name="direction"><option value="1">Entrada / devolução</option><option value="-1">Saída / venda / perda</option></select></label>
    ${field('Quantidade', 'amount', '', 'type="number" min="1" max="1000000000" step="1" required')}
    ${field('Motivo / referência', 'reason', '', 'required maxlength="240" placeholder="Compra, venda, prêmio ou correção de inventário"')}</div>
    <button class="primary" ${model.products.some((p) => p.active) ? '' : 'disabled'}>Registrar movimentação</button></form></details>
    <div class="shop-filters"><label>Buscar produto<input id="shopSearch" value="${esc(search)}" placeholder="Nome ou SKU"></label>
    <label>Jogo<select id="shopGame">${options([['', 'Todos'], ...Object.entries(GAMES).map(([k, g]) => [k, g.name]), ['other', 'Outros']], gameFilter)}</select></label>
    <label>Exibir<select id="shopStockFilter">${options(
      [
        ['', 'Todos'],
        ['low', 'Estoque baixo'],
        ['active', 'Ativos'],
        ['inactive', 'Inativos'],
      ],
      stockFilter,
    )}</select></label>
    <button type="button" class="secondary" data-shop="export">Exportar catálogo CSV</button></div>
    <div id="shopProducts"></div>`;
}
function productRows() {
  const node = document.getElementById('shopProducts');
  if (!node) return;
  const q = search.trim().toLocaleLowerCase('pt-BR');
  const rows = model.products.filter(
    (p) =>
      (!q || `${p.name} ${p.sku}`.toLocaleLowerCase('pt-BR').includes(q)) &&
      (!gameFilter || p.game === gameFilter) &&
      (!stockFilter ||
        (stockFilter === 'low'
          ? p.active && p.stock <= p.minimum
          : stockFilter === 'active'
            ? p.active
            : !p.active)),
  );
  node.innerHTML = rows.length
    ? `<div class="shop-table"><table><thead><tr><th>Produto / SKU</th><th>Jogo / categoria</th><th>Custo</th><th>Venda</th><th>Estoque</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${rows
        .map(
          (p) =>
            `<tr><td><strong>${esc(p.name)}</strong><small>${esc(p.sku)}</small></td><td>${esc(gameName(p.game))}<small>${esc(p.category)}</small></td><td>${money(p.cost)}</td><td>${money(p.price)}</td><td><strong>${p.stock} un.</strong><small>Mínimo: ${p.minimum}</small></td><td><span class="shop-pill ${p.active && p.stock <= p.minimum ? 'shop-low' : ''}">${!p.active ? 'Inativo' : p.stock <= p.minimum ? 'Repor estoque' : 'Disponível'}</span></td><td><div class="shop-actions"><button type="button" data-shop="edit-product" data-id="${esc(p.id)}" class="text">Editar</button><button type="button" data-shop="product-history" data-id="${esc(p.id)}" class="text">Extrato</button></div></td></tr>`,
        )
        .join(
          '',
        )}</tbody></table></div><p>${rows.length} produto(s) exibido(s). Limite de 1.000 cadastros por loja.</p>`
    : empty(
        model.products.length
          ? 'Nenhum produto corresponde aos filtros.'
          : 'Cadastre seu primeiro produto e registre uma entrada para começar o estoque.',
      );
}
function creditsView() {
  const customer = editingCustomer || {
    id: crypto.randomUUID(),
    revision: 0,
    name: '',
    user: '',
  };
  return `<div class="shop-callout">Créditos de clientes são saldos em reais da loja. Eles não são pontos de fidelidade nem alteram o ranking. Lançamentos registram operações feitas pela equipe; não processam pagamentos.</div>
    <details class="shop-form-panel" ${editingCustomer ? 'open' : ''}><summary>${editingCustomer ? 'Editar cliente' : 'Cadastrar cliente'}</summary>
    <form id="shopCustomerForm" data-id="${esc(customer.id)}" data-revision="${customer.revision}"><div class="shop-grid">
    ${field('Nome do cliente', 'name', customer.name, 'required maxlength="120"')}
    <label>Conta do jogador (opcional)<select name="user" ${editingCustomer ? 'disabled' : ''}>${options([['', 'Cadastro sem conta vinculada'], ...model.members.map((m) => [m.user, `${m.name} · ${m.role}`])], customer.user || '')}</select></label></div>
    <p>Escolha a conta ao cadastrar para o jogador consultar seu próprio saldo. O vínculo fica fixo para proteger o histórico.</p>
    <div class="shop-actions"><button class="primary">Salvar cliente</button>${editingCustomer ? '<button type="button" class="secondary" data-shop="cancel-customer">Cancelar edição</button>' : ''}</div></form></details>
    <details class="shop-form-panel"><summary>Lançar crédito ou utilização</summary>
    <form id="shopCreditForm" data-request="${crypto.randomUUID()}"><div class="shop-grid">
    <label>Cliente<select name="entity" required><option value="">Selecione</option>${options(model.customers.map((c) => [c.id, `${c.name} · ${money(c.balance)}`]))}</select></label>
    <label>Operação<select name="direction"><option value="1">Adicionar crédito / estorno</option><option value="-1">Utilizar crédito / ajuste de saída</option></select></label>
    ${field('Valor (R$)', 'amount', '', 'type="number" min="0.01" max="10000000" step="0.01" required')}
    ${field('Motivo / referência', 'reason', '', 'required maxlength="240" placeholder="Troca de cartas, compra ou correção"')}</div>
    <button class="primary" ${model.customers.length ? '' : 'disabled'}>Registrar lançamento</button></form></details>
    ${model.customers.length ? `<div class="shop-table"><table><thead><tr><th>Cliente</th><th>Saldo</th><th>Conta vinculada</th><th>Ações</th></tr></thead><tbody>${model.customers.map((c) => `<tr><td>${esc(c.name)}</td><td><strong>${money(c.balance)}</strong></td><td>${c.user ? 'Sim' : 'Não'}</td><td><div class="shop-actions"><button type="button" class="text" data-shop="edit-customer" data-id="${esc(c.id)}">Editar</button><button type="button" class="text" data-shop="customer-history" data-id="${esc(c.id)}">Extrato</button></div></td></tr>`).join('')}</tbody></table></div>` : empty('Nenhum cliente cadastrado para créditos.')}<p>Limite de 1.000 clientes por loja.</p>`;
}
function systemView() {
  return `<div class="shop-callout">Créditos de uso do sistema são contados em unidades, separados do dinheiro dos clientes. O consumo é lançado manualmente pelo proprietário; criar um torneio não desconta créditos automaticamente.</div>
    <p class="shop-wallet-value">${model.system.balance.toLocaleString('pt-BR')} <span>créditos disponíveis</span></p>
    ${model.system.imported === false ? '<p>O saldo anterior será registrado como abertura do extrato no primeiro lançamento.</p>' : ''}
    ${
      context.role === 'owner'
        ? `<form id="shopSystemForm" class="shop-form-panel" data-request="${crypto.randomUUID()}"><h3>Registrar movimentação</h3><div class="shop-grid">
    <label>Operação<select name="direction"><option value="1">Adicionar / estornar créditos</option><option value="-1">Registrar consumo</option></select></label>
    ${field('Quantidade de créditos', 'amount', '', 'type="number" min="1" max="1000000000" step="1" required')}
    ${field('Motivo / referência', 'reason', '', 'required maxlength="240" placeholder="Pacote adquirido ou torneio realizado"')}</div>
    <button class="primary">Registrar créditos</button></form>`
        : '<p>Somente o proprietário pode alterar esses créditos.</p>'
    }
    <button type="button" class="secondary" data-shop="system-history">Ver extrato do sistema</button>`;
}
function historyView() {
  const entities =
    historyUnit === 'stock'
      ? model.products
      : historyUnit === 'brl'
        ? model.customers
        : [];
  const labels = new Map(
    [
      ...model.products,
      ...model.customers,
      { id: 'system', name: 'Créditos do sistema' },
    ].map((e) => [e.id, e.name]),
  );
  return `<p>Histórico permanente de entradas e saídas. Para corrigir um lançamento, registre uma movimentação de sinal contrário e informe a referência no motivo.</p>
    <div class="shop-filters"><label>Tipo<select id="shopHistoryUnit">${options(
      [
        ['', 'Todos'],
        ['stock', 'Estoque'],
        ['brl', 'Créditos de clientes'],
        ['event', 'Créditos do sistema'],
      ],
      historyUnit,
    )}</select></label>
    <label>Cadastro<select id="shopHistoryEntity">${options([['', 'Todos'], ...entities.map((e) => [e.id, e.name])], historyEntity)}</select></label></div>
    ${model.movements.length ? `<div class="shop-table"><table><thead><tr><th>Data</th><th>Tipo / cadastro</th><th>Movimentação</th><th>Motivo</th><th>Responsável / referência</th></tr></thead><tbody>${model.movements.map((m) => `<tr><td>${esc(date(m.created))}</td><td>${esc(title(m.unit))}<small>${esc(labels.get(m.entity) || m.entity)}</small></td><td class="${m.delta < 0 ? 'shop-negative' : 'shop-positive'}">${m.delta > 0 ? '+' : ''}${m.unit === 'brl' ? money(m.delta) : m.delta.toLocaleString('pt-BR') + ' un.'}</td><td>${esc(m.reason)}</td><td><small>${esc(m.actor)}</small><small>${esc(m.id)}</small></td></tr>`).join('')}</tbody></table></div>` : empty('Nenhuma movimentação encontrada para este filtro.')}
    <div class="shop-pagination"><button type="button" class="secondary" data-shop="previous" ${page === 0 ? 'disabled' : ''}>Anterior</button><span>Página ${page + 1} · ${model.total} lançamento(s)</span><button type="button" class="secondary" data-shop="next" ${(page + 1) * 50 >= model.total ? 'disabled' : ''}>Próxima</button></div>`;
}
function render() {
  const products = model.products.filter((p) => p.active),
    low = products.filter((p) => p.stock <= p.minimum).length;
  root().innerHTML = `<section class="panel shop"><div class="section-head"><div><span class="eyebrow">GESTÃO DA LOJA</span><h2>Produtos, estoque e créditos</h2></div><button type="button" class="secondary" data-shop="refresh">Atualizar</button></div>
    <p>Controle o catálogo e acompanhe cada entrada e saída da loja, em todos os jogos.</p>
    <div class="shop-metrics"><div><span>Produtos ativos</span><strong>${products.length}</strong></div><div><span>Precisam de reposição</span><strong>${low}</strong></div><div><span>Estoque a custo</span><strong>${money(model.products.reduce((sum, p) => sum + p.stock * p.cost, 0))}</strong></div><div><span>Créditos de clientes</span><strong>${money(model.customers.reduce((sum, c) => sum + c.balance, 0))}</strong></div></div>
    <nav class="shop-tabs" aria-label="Gestão comercial">${[
      ['products', 'Produtos e estoque'],
      ['credits', 'Créditos de clientes'],
      ['system', 'Créditos do sistema'],
      ['history', 'Histórico'],
    ]
      .map(
        ([id, label]) =>
          `<button type="button" data-shop="tab" data-tab="${id}" aria-pressed="${tab === id}" class="${tab === id ? 'primary' : 'secondary'}">${label}</button>`,
      )
      .join('')}</nav>
    <p data-shop-status role="status" aria-live="polite">Dados atualizados. Estoque e créditos não dependem do mês selecionado.</p>
    ${tab === 'products' ? productsView() : tab === 'credits' ? creditsView() : tab === 'system' ? systemView() : historyView()}</section>`;
  if (tab === 'products') {
    productRows();
    document.getElementById('shopSearch').oninput = (e) => {
      search = e.target.value;
      productRows();
    };
    document.getElementById('shopGame').onchange = (e) => {
      gameFilter = e.target.value;
      productRows();
    };
    document.getElementById('shopStockFilter').onchange = (e) => {
      stockFilter = e.target.value;
      productRows();
    };
  }
  if (tab === 'history') {
    document.getElementById('shopHistoryUnit').onchange = (e) => {
      historyUnit = e.target.value;
      historyEntity = '';
      page = 0;
      load();
    };
    document.getElementById('shopHistoryEntity').onchange = (e) => {
      historyEntity = e.target.value;
      page = 0;
      load();
    };
  }
  root()
    .querySelectorAll('form')
    .forEach((form) => (form.onsubmit = submit));
}
async function submit(event) {
  event.preventDefault();
  const form = event.target,
    f = form.elements,
    button = event.submitter;
  if (form.dataset.busy) return;
  form.dataset.busy = '1';
  if (button) button.disabled = true;
  try {
    let body;
    if (form.id === 'shopProductForm')
      body = {
        action: 'save-product',
        id: form.dataset.id,
        revision: Number(form.dataset.revision),
        name: f.name.value,
        sku: f.sku.value,
        game: f.game.value,
        category: f.category.value,
        cost: cents(f.cost.value),
        price: cents(f.price.value),
        minimum: Number(f.minimum.value),
        active: f.active.checked,
      };
    else if (form.id === 'shopCustomerForm')
      body = {
        action: 'save-customer',
        id: form.dataset.id,
        revision: Number(form.dataset.revision),
        name: f.name.value,
        user: f.user.value,
      };
    else {
      body = {
        action: form.id === 'shopStockForm' ? 'stock' : 'credit',
        unit: form.id === 'shopSystemForm' ? 'event' : 'brl',
        entity: f.entity?.value,
        delta:
          (form.id === 'shopCreditForm'
            ? cents(f.amount.value)
            : Number(f.amount.value)) * Number(f.direction.value),
        reason: f.reason.value,
        requestId: form.dataset.request,
      };
      // A mesma chave só pode ser repetida com o mesmo conteúdo. Uma alteração
      // intencional no formulário cria uma nova tentativa independente.
      const signature = JSON.stringify({ ...body, requestId: undefined });
      if (form.dataset.signature && form.dataset.signature !== signature)
        body.requestId = form.dataset.request = crypto.randomUUID();
      form.dataset.signature = signature;
    }
    await request(body);
    editingProduct = editingCustomer = null;
    if (form.id === 'shopSystemForm') await context.onSystemChange();
    else await load();
    notice('Registro salvo e histórico atualizado.');
  } catch (error) {
    notice(
      error.name === 'TimeoutError' || error instanceof TypeError
        ? 'Sem confirmação do servidor. Tente novamente sem alterar os campos; o lançamento não será duplicado.'
        : error.message,
      true,
    );
  } finally {
    delete form.dataset.busy;
    if (button) button.disabled = false;
  }
}
function click(event) {
  const button = event.target.closest('[data-shop]');
  if (!button || button.disabled) return;
  const action = button.dataset.shop;
  if (action === 'refresh') {
    load();
    return;
  }
  if (!model) return;
  if (action === 'tab') {
    tab = button.dataset.tab;
    render();
  }
  if (action === 'edit-product') {
    editingProduct = model.products.find((p) => p.id === button.dataset.id);
    render();
    document
      .getElementById('shopProductForm')
      .scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (action === 'cancel-product') {
    editingProduct = null;
    render();
  }
  if (action === 'edit-customer') {
    editingCustomer = model.customers.find((c) => c.id === button.dataset.id);
    render();
    document
      .getElementById('shopCustomerForm')
      .scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (action === 'cancel-customer') {
    editingCustomer = null;
    render();
  }
  if (action.endsWith('-history')) {
    tab = 'history';
    page = 0;
    historyUnit =
      action === 'product-history'
        ? 'stock'
        : action === 'customer-history'
          ? 'brl'
          : 'event';
    historyEntity = button.dataset.id || '';
    load();
  }
  if (action === 'previous' || action === 'next') {
    page += action === 'next' ? 1 : -1;
    load();
  }
  if (action === 'export') {
    const cell = (value) =>
      '"' +
      String(value)
        .replaceAll('"', '""')
        .replace(/^[=+@\-]/, "'$&") +
      '"';
    const rows = [
      [
        'SKU',
        'Nome',
        'Jogo',
        'Categoria',
        'Custo (R$)',
        'Venda (R$)',
        'Estoque',
        'Mínimo',
        'Ativo',
      ],
      ...model.products.map((p) => [
        p.sku,
        p.name,
        gameName(p.game),
        p.category,
        moneyValue(p.cost),
        moneyValue(p.price),
        p.stock,
        p.minimum,
        p.active ? 'Sim' : 'Não',
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(['\ufeff' + rows.map((row) => row.map(cell).join(';')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'avalon-produtos.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice('Catálogo completo exportado em CSV.');
  }
}
