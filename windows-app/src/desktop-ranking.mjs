// Extensão exclusiva do aplicativo: bônus mensal não altera partidas ou títulos do evento.
import { getRanking as sharedRanking } from './core/ranking-service.js';
import { getEvents } from './core/events-service.js';
import { normalizeRankingId } from './core/ranking.mjs';
import { gameOf, matchPoints } from './core/swiss-core.mjs';
import { swissMatches } from './core/top-cut.mjs';
import { monthlyTitle } from './core/monthly-titles.mjs';
export function multiplier(event) {
  const n=event.monthlyPointsMultiplier ?? 1;
  if(n!==1 && n!==2) throw Error('O multiplicador mensal deve ser 1 ou 2.');
  return n;
}
export async function getRanking(db,req) {
  const response=await sharedRanking(db,req);
  if(!response.ok)return response;
  const data=await response.json();
  const eventsResponse=await getEvents(db,req);
  if(!eventsResponse.ok)return eventsResponse;
  const events=(await eventsResponse.json()).events.map(r=>r.event).filter(e=>e.status==='done'&&e.date.slice(0,7)===data.month&&gameOf(e)===data.game);
  const rows=new Map(data.standings.map(r=>[r.key,r]));
  data.doublePointEvents=0;
  for(const e of events){
    if(multiplier(e)!==2)continue;
    data.doublePointEvents++;
    for(const p of e.players){
      const key=normalizeRankingId(p.rankingId)||`unlinked:${e.id}:${p.id}`;
      const row=rows.get(key);
      const bonus=swissMatches(e).filter(m=>m.a===p.id||m.b===p.id).reduce((sum,m)=>sum+matchPoints(e,m,p.id),0);
      row.points+=bonus;row.bonusPoints=(row.bonusPoints||0)+bonus;
    }
  }
  const limited=data.game==='pokemon'||data.game==='onepiece';
  data.standings.sort((a,b)=>b.points-a.points || (limited ? b.wins-a.wins || (b.played?b.wins/b.played:0)-(a.played?a.wins/a.played:0) || a.losses-b.losses || a.key.localeCompare(b.key) : a.name.localeCompare(b.name,'pt-BR')||a.key.localeCompare(b.key)));
  data.standings.forEach((row,i)=>{
    row.rank=i&&row.points===data.standings[i-1].points?data.standings[i-1].rank:i+1;
    if(['yugioh','pokemon','onepiece'].includes(data.game))row.monthlyTitle=monthlyTitle(data.game,limited?i+1:row.rank,data.monthFinalized);
    if(limited&&data.monthFinalized)row.titlePosition=i+1;
  });
  return Response.json(data);
}
