// Adaptador do TDF Pokémon com data/players/pods/standings (estrutura 1.84).
// Não copia datas de nascimento ou dados pessoais do organizador para o banco.
import { createHash } from 'node:crypto';
const fail = text => { throw Error('TDF Pokémon: ' + text); };
const list = (n, name) => (n.children || []).filter(c => c.name === name);
function section(n,name,optional=false) {
  const nodes=list(n,name);
  if(nodes.length>1 || (!optional && !nodes.length)) fail('Seção ausente ou repetida: '+name);
  return nodes[0];
}
function val(n,name,optional=false) {
  const field=section(n,name,true);
  if(field?.children?.length) fail('Campo inválido: '+name);
  const attr=n.attrs?.[name], text=field?.text;
  if(attr!==undefined && text!==undefined && attr.trim()!==text.trim()) fail('Campo conflitante: '+name);
  const result=String(attr??text??'').trim();
  if(!optional && !result) fail('Campo obrigatório: '+name);
  return result;
}
const num=(n,name)=>{const s=val(n,name);if(!/^\d+$/.test(s))fail('Número inválido: '+name);return Number(s);};
function known(n,attrs,fields) {
  if(Object.keys(n.attrs||{}).some(k=>!attrs.includes(k)) || (n.children||[]).some(c=>!fields.includes(c.name)))
    fail('Estrutura não suportada em '+n.name+'. Nenhum dado foi importado.');
}
const node=(name,attrs={},children=[])=>({name,attrs:Object.fromEntries(Object.entries(attrs).map(([k,v])=>[k,String(v)])),children,text:''});
function usDate(s) {
  const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if(!m)fail('Data deve estar no formato MM/DD/AAAA do arquivo de origem.');
  return `${m[3]}-${m[1].padStart(2,'0')}-${m[2].padStart(2,'0')}`;
}
export function normalizeTom(root) {
  known(root,['type','stage','version','gametype','mode'],['data','timeelapsed','players','pods','standings','finalsoptions']);
  if(val(root,'gametype')!=='TRADING_CARD_GAME')fail('Este arquivo não é de Pokémon TCG.');
  if(val(root,'stage')!=='5')fail('Esta edição aceita o histórico concluído desta estrutura. Finalize e exporte novamente no programa de origem.');
  const data=section(root,'data');
  known(data,[],['name','id','city','state','country','roundtime','finalsroundtime','organizer','startdate','lessswiss','autotablenumber','overflowtablestart']);
  const date=usDate(val(data,'startdate')),name=val(data,'name');
  const location=['city','state','country'].map(k=>val(data,k,true)).filter(Boolean).join(' · ');
  const allPlayers=section(root,'players');known(allPlayers,[],['player']);
  const dropInfo=new Map();
  const players=list(allPlayers,'player').map(p=>{
    known(p,['userid'],['firstname','lastname','birthdate','starter','creationdate','lastmodifieddate','dropped']);
    const id=val(p,'userid');
    const dropped=section(p,'dropped',true);
    if(dropped){known(dropped,[],['status','round','timestamp']);if(val(dropped,'status')!=='1')fail('Estado de desistência desconhecido.');dropInfo.set(id,{status:'1',round:num(dropped,'round')});}
    return node('player',{id,name:[val(p,'firstname'),val(p,'lastname',true)].filter(Boolean).join(' '),rankingid:id});
  });
  if(!players.length || players.length>2048)fail('Quantidade inválida de participantes.');
  const ids=new Set(players.map(p=>p.attrs.id));if(ids.size!==players.length)fail('Jogadores repetidos.');
  const pods=section(root,'pods');known(pods,[],['pod']);
  const podNodes=list(pods,'pod');if(podNodes.length!==1)fail('Há múltiplos grupos de pareamento. É necessário um adaptador para separar estes eventos.');
  const pod=podNodes[0];known(pod,['category','stage'],['poddata','subgroups','rounds']);
  const subgroups=section(pod,'subgroups');known(subgroups,[],['subgroup']);
  const members=[];
  for(const group of list(subgroups,'subgroup')){
    known(group,['number'],['players']);const roster=section(group,'players');known(roster,[],['player']);
    for(const p of list(roster,'player'))members.push(val(p,'userid'));
  }
  if(members.length!==ids.size || new Set(members).size!==ids.size || members.some(id=>!ids.has(id)))fail('Participantes dos grupos não correspondem ao cadastro.');
  const roundsSection=section(pod,'rounds');known(roundsSection,[],['round']);
  const rounds=list(roundsSection,'round');if(!rounds.length||rounds.length>20)fail('Rodadas inválidas.');
  const matches=[];
  const warnings=['Arquivo Pokémon TDF '+val(root,'version')+' reconhecido. Datas interpretadas como MM/DD/AAAA.',
    'Formato Standard adotado: o arquivo não informa o formato de cartas. Histórico importado para consulta, ranking e divulgação.',
    'Categorias e posições do arquivo foram preservadas. O ranking mensal Avalon agrega pontos entre categorias e não reproduz os desempates oficiais do programa de origem.'];
  let time='14:00';
  for(let i=0;i<rounds.length;i++){
    const r=rounds[i];known(r,['number','type','stage'],['timeleft','pairtime','starttime','matches']);
    if(num(r,'number')!==i+1 || val(r,'type')!=='2')fail('Rodadas fora de ordem ou eliminatórias não suportadas neste adaptador.');
    if(i===0){const m=/ (\d{2}:\d{2}):\d{2}$/.exec(val(r,'starttime',true));if(m)time=m[1];}
    const ms=section(r,'matches');known(ms,[],['match']);
    const current=[];
    for(const m of list(ms,'match')){
      known(m,['outcome'],['player','player1','player2','timestamp','tablenumber']);
      const outcome=val(m,'outcome'), single=section(m,'player',true), a=section(m,'player1',true), b=section(m,'player2',true);
      const codes={'1':'a','2':'b','3':'draw','5':'bye'};
      if(!Object.hasOwn(codes,outcome))fail('Resultado não reconhecido ou pendente: '+outcome+'.');
      if(outcome==='5' ? !single||a||b : single||!a||!b)fail('Participantes inconsistentes com o resultado da mesa.');
      const first=val(single||a,'userid'),second=b?val(b,'userid'):'';
      const table=num(m,'tablenumber');
      if((outcome==='5' && table!==0) || (outcome!=='5' && table<1))fail('Número de mesa incompatível com bye/partida.');
      current.push({round:i+1,table,a:first,b:second,result:codes[outcome],phase:'swiss'});
    }
    if(!current.length)fail('Rodada sem partidas.');
    let byeTable=Math.max(0,...current.map(m=>m.table));
    for(const m of current){
      if(m.result==='bye'){m.table=++byeTable;warnings.push('Rodada '+m.round+': bye da mesa 0 realocado para mesa '+m.table+'.');}
      matches.push(node('match',m));
    }
  }
  for (const [id, drop] of dropInfo) if(drop.round<1 || drop.round>rounds.length)fail('Rodada de desistência inválida.');
  for(let r=1;r<=rounds.length;r++) {
    const played=new Set(matches.filter(m=>Number(m.attrs.round)===r).flatMap(m=>[m.attrs.a,m.attrs.b]).filter(Boolean));
    for(const id of ids) {
      const drop=dropInfo.get(id);
      if(!played.has(id) && (!drop || drop.round>r))fail('Jogador ausente sem desistência na rodada '+r+'.');
      if(played.has(id) && drop && r>drop.round)fail('Jogador pareado após desistência na rodada '+r+'.');
    }
  }
  const standings=section(root,'standings');known(standings,[],['pod']);
  const placements=[];
  for(const group of list(standings,'pod')){
    known(group,['category','type'],['player']);
    const category=val(group,'category'),status=val(group,'type');
    if(!['finished','dnf'].includes(status))fail('Estado de classificação desconhecido.');
    for(const p of list(group,'player')){
      known(p,['id','place'],[]);const id=val(p,'id'),place=num(p,'place');
      if(!ids.has(id)||place<1)fail('Classificação de jogador inválida.');
      placements.push({id,category,place,status});
    }
  }
  if(placements.length!==ids.size || new Set(placements.map(p=>p.id)).size!==ids.size)fail('Classificação final não contém exatamente todos os participantes.');
  const finals=section(root,'finalsoptions',true);
  if(finals){known(finals,[],['categorycut']);for(const cut of list(finals,'categorycut')) if(num(cut,'cut')!==0)fail('Este arquivo possui Top Cut de origem não suportado neste adaptador.');}
  const stable=val(data,'id',true)||createHash('sha256').update(JSON.stringify([name,date,location])).digest('hex').slice(0,32);
  const source={format:'pokemon-tdf',version:val(root,'version'),historical:true,placements,drops:[...dropInfo].map(([id,drop])=>({id,...drop}))};
  if(dropInfo.size)warnings.push(dropInfo.size+' desistência(s) preservada(s); sem criar derrotas nas rodadas não jogadas.');
  warnings.push('Dados de nascimento e identificação do organizador não são importados.');
  return {tree:node('tournament',{id:'pokemon-tdf-'+stable,game:'pokemon',name,location,date,time,format:'Standard',capacity:Math.max(4,players.length),rounds:rounds.length,roundminutes:num(data,'roundtime'),status:'done',structure:'swiss'},[node('players',{},players),node('matches',{},matches)]),source,warnings};
}
