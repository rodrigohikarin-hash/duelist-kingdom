/* Atualização manual do catálogo público. Não acessa contas, preços de atacado
 * ou dados das lojas. O aplicativo usa o JSON local, sem depender da internet. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const date = '2026-11-28';
const femsa = 'https://portfoliococacolafemsa.com.br/parana/portfolios';
const copag = 'https://www.copagloja.com.br/api/catalog_system/pub/products/search/pokemon?_from=0&_to=49';
const solar = 'https://www.solarbr.com.br/produtos/';
const monster = 'https://www.monsterenergy.com/pt-br/energy-drinks/';
const get = async url => {
  const response = await fetch(url);
  if (!response.ok) throw Error('Falha no catálogo oficial: ' + response.status);
  return response.text();
};
function inertia(html) {
  const value = html.match(/data-page="([^"]+)"/);
  if (!value) throw Error('Formato FEMSA mudou; revise o importador.');
  return JSON.parse(value[1].replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&').replaceAll('&#039;', "'")).props;
}
const latest = inertia(await get(femsa)).latestPortfolio;
const source = femsa + '/' + latest.ulid;
const departments = inertia(await get(source)).departments;
const categoryNames = {
  'REFRIG COLAS': 'Bebidas / Refrigerantes / Cola',
  'REFRIG SABORES': 'Bebidas / Refrigerantes / Sabores',
  AGUA: 'Bebidas / Águas', SUCOS: 'Bebidas / Sucos e néctares',
  ENERGETICO: 'Bebidas / Energéticos / Monster',
  ISOTONICO: 'Bebidas / Isotônicos',
  'BEBIDAS VEGETAIS': 'Bebidas / Bebidas vegetais',
  CHAS: 'Bebidas / Chás e guaranás naturais',
};
const items = new Map();
const brand = name => {
  for (const [pattern, label] of [
    [/monster/i, 'Monster'], [/multipack/i, 'Coca-Cola / combo'],
    [/coca-cola/i, 'Coca-Cola'], [/fanta/i, 'Fanta'], [/sprite/i, 'Sprite'],
    [/schweppes/i, 'Schweppes'], [/kuat/i, 'Kuat'], [/crystal/i, 'Crystal'],
    [/smartwater/i, 'Smartwater'], [/kapo/i, 'Del Valle Kapo'],
    [/valle/i, 'Del Valle'], [/powerade/i, 'Powerade'], [/ades/i, 'AdeS'],
  ]) if (pattern.test(name)) return label;
  return 'Leão';
};
for (const category of departments.find(d => d.slug === 'bebidas').categories) {
  if (!categoryNames[category.name]) throw Error('Categoria não mapeada: ' + category.name);
  for (const rolling of category.sku_rollings) for (const sku of rolling.sku_eccs) {
    const product = sku.product;
    const ean = String(sku.ean_code || product.ean_code || '');
    // EAN/UPC equivalentes com zeros à esquerda compartilham o cadastro.
    const id = 'BEV-' + (ean ? ean.padStart(14, '0') : 'P' + product.id);
    const offer = { code: sku.code, pack: rolling.name, units: rolling.presentation };
    if (items.has(id)) { items.get(id).supplierOffers.push(offer); continue; }
    items.set(id, {
      id, sku: 'CAT-' + id, name: product.display_name || product.name,
      game: 'other', family: 'Bebidas', category: categoryNames[category.name],
      brand: brand(product.name), ean, unit: 'Unidade do produto descrito',
      supplierOffers: [offer], source, sourceName: 'Coca-Cola FEMSA — ' + latest.name,
      checked: date, availability: 'Listado no portfólio; consultar estoque do fornecedor',
      regions: { PR: 'Listado no portfólio PR', AM: 'Embalagem e oferta a confirmar com a Solar' },
      notes: 'Embalagem descrita pela FEMSA PR. Não comprova disponibilidade no Amazonas. ' +
        'Fardo/caixa é referência de compra; estoque local conta a unidade descrita no nome.',
    });
  }
}
// A Solar confirma estas marcas no portfólio, mas não publica aqui seus SKUs AM.
// Não inventamos volume, EAN ou oferta regional para os dois modelos abaixo.
const solarHtml = await get(solar);
for (const [id, name, category] of [
  ['TUCHAUA', 'Guaraná Tuchaua — embalagem a definir', 'Bebidas / Refrigerantes / Regionais'],
  ['BELAGUA', 'Água Belágua — embalagem a definir', 'Bebidas / Águas'],
]) {
  if (!solarHtml.toLowerCase().includes(id === 'TUCHAUA' ? 'tuchaua' : 'belágua'))
    throw Error('Marca regional não encontrada na Solar: ' + name);
  items.set(id, {
    id, sku: 'CAT-AM-' + id, name, game: 'other', family: 'Bebidas', category,
    brand: id === 'TUCHAUA' ? 'Tuchaua' : 'Belágua', ean: '', unit: 'A definir',
    supplierOffers: [], source: solar, sourceName: 'Solar Coca-Cola — marcas', checked: date,
    availability: 'Modelo de cadastro; confirmar embalagem e fornecedor',
    regions: { AM: 'Marca no portfólio Solar; SKU AM a confirmar' },
    notes: 'Modelo regional sem volume ou código de barras confirmado. Complete antes de ativar.',
  });
}
// Sabores nacionais fora do portfólio PR consultado: apenas modelos a confirmar.
for (const [id, name] of [
  ['PACIFIC', 'Monster Juice Pacific Punch'], ['KHAOTIC', 'Monster Juice Khaotic'],
  ['DRAGON-LIMAO', 'Monster Dragon Ice Tea Limão'],
  ['DRAGON-PESSEGO', 'Monster Dragon Ice Tea Pêssego'],
]) items.set('MON-' + id, {
  id: 'MON-' + id, sku: 'CAT-MON-' + id, name: name + ' — embalagem a definir',
  game: 'other', family: 'Bebidas', category: 'Bebidas / Energéticos / Monster',
  brand: 'Monster', ean: '', unit: 'A definir', supplierOffers: [], source: monster,
  sourceName: 'Monster Energy Brasil', checked: date,
  availability: 'Catálogo nacional; oferta regional a confirmar',
  regions: { PR: 'A confirmar com fornecedor PR', AM: 'A confirmar com fornecedor AM' },
  notes: 'Sabor listado no site brasileiro. Volume, EAN e oferta regional não confirmados.',
});
const pokemon = JSON.parse(await get(copag));
if (pokemon.length === 50) throw Error('Catálogo Copag cresceu; implemente paginação antes de publicar.');
function pokemonCategory(name) {
  if (/treinador avan/i.test(name)) return 'Pokémon TCG / Treinador avançado';
  if (/display/i.test(name)) return 'Pokémon TCG / Displays';
  if (/combo de booster/i.test(name)) return 'Pokémon TCG / Combos de boosters';
  if (/blister/i.test(name)) return 'Pokémon TCG / Blisters';
  if (/deck|baralho/i.test(name)) return 'Pokémon TCG / Baralhos';
  return 'Pokémon TCG / Boxes e coleções';
}
for (const product of pokemon) {
  if (!product.categories.some(c => c.includes('/Pokémon/'))) continue;
  for (const sku of product.items) {
    const id = 'PKM-' + sku.itemId;
    const available = sku.sellers.some(s => s.commertialOffer.IsAvailable);
    items.set(id, {
      id, sku: 'CAT-' + id, name: product.productName,
      game: 'pokemon', family: 'Pokémon TCG', category: pokemonCategory(product.productName),
      brand: 'Pokémon / Copag', ean: String(sku.ean || ''), unit: 'Unidade do produto descrito',
      supplierOffers: sku.referenceId || [], source: product.link,
      sourceName: 'Copag Loja — catálogo brasileiro', checked: date,
      collection: product.categories[0].split('/').filter(Boolean).slice(1).join(' / '),
      availability: available ? 'Disponível na Copag na consulta' : 'Listado na Copag; indisponível na consulta',
      regions: { BR: 'Catálogo brasileiro; entrega depende do CEP' },
      notes: 'Produto selado; não é uma carta avulsa. Situação e disponibilidade são da consulta, não do estoque da loja.',
    });
  }
}
const catalog = { version: '2026-11-28.1', checked: date, sources: [source, solar, monster, copag],
  notes: 'Referência de cadastro. Preços, estoque, dados fiscais e oferta por município não são presumidos.',
  items: [...items.values()].sort((a, b) => a.category.localeCompare(b.category, 'pt-BR') || a.name.localeCompare(b.name, 'pt-BR')) };
fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data/product-catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log(JSON.stringify({ total: catalog.items.length, pokemon: catalog.items.filter(p => p.game === 'pokemon').length,
  categories: [...new Set(catalog.items.map(p => p.category))] }, null, 2));
