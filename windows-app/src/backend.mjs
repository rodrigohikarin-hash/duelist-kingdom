/*
 * Processo local JavaScript. Conversa com a interface Windows por stdin/stdout.
 * Não abre servidor HTTP, não usa login remoto e não expõe o banco à rede.
 * As regras abaixo são copiadas da versão web durante o build.
 */
import { DatabaseSync, backup } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";
import { league } from "./core/league-service.js";
import { shop } from "./core/shop-service.js";
import { getEvents, saveEvent } from "./core/events-service.js";
import { getRanking, multiplier } from "./desktop-ranking.mjs";
import { validateEvent } from "./core/ranking.mjs";
import {
  GAMES,
  gameOf,
  swissStandings,
  manualSwissMatch,
  nextSwissRound,
} from "./core/swiss-core.mjs";
import {
  checkCutPlan,
  hasCut,
  swissComplete,
  firstCutRound,
  nextCutRound,
  cutMatches,
  cutComplete,
  champion,
} from "./core/top-cut.mjs";
import vm from "node:vm";
import { randomInt } from "node:crypto";
import { DEFAULT_ALLOCATION, calculateAllocation } from "./allocation.mjs";
import { existingPrize } from "./prize-plan.mjs";
import { headToHead } from "./core/head-to-head.mjs";
import { initializeCatalog, importCatalog, catalogProducts } from "./product-catalog.mjs";
import { readSnapshot, validateSnapshot, applySnapshot, digest } from "./cloud-snapshot.mjs";
import { cloudRequest } from "./cloud-client.mjs";
import { randomUUID } from "node:crypto";
import { convertTdf } from "./tdf-import.mjs";
const root = path.dirname(fileURLToPath(import.meta.url));
const yugiContext = {};
vm.runInNewContext(
  fs.readFileSync(path.join(root, "core/standings.js"), "utf8"),
  yugiContext,
);
const user = "avalon-local-owner";

export function openDatabase(filename) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const sqlite = new DatabaseSync(filename);
  sqlite.exec(
    "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
  );
  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS desktop_migrations(name TEXT PRIMARY KEY)",
  );
  for (const name of fs
    .readdirSync(path.join(root, "migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (
      sqlite
        .prepare("SELECT name FROM desktop_migrations WHERE name=?")
        .get(name)
    )
      continue;
    sqlite.exec("BEGIN IMMEDIATE");
    try {
      const source = fs.readFileSync(
        path.join(root, "migrations", name),
        "utf8",
      );
      for (const sql of source.split("--> statement-breakpoint"))
        if (sql.trim()) sqlite.exec(sql);
      sqlite
        .prepare("INSERT INTO desktop_migrations(name) VALUES(?)")
        .run(name);
      sqlite.exec("COMMIT");
    } catch (error) {
      sqlite.exec("ROLLBACK");
      sqlite.close();
      throw error;
    }
  }
  // Preferências locais por loja; o backup SQLite inclui esta tabela.
  sqlite.exec("CREATE TABLE IF NOT EXISTS desktop_allocation_settings(store TEXT PRIMARY KEY, judge INTEGER NOT NULL, store_share INTEGER NOT NULL, prize INTEGER NOT NULL, gross INTEGER NOT NULL)");
  sqlite.exec("CREATE TABLE IF NOT EXISTS desktop_player_profiles(store TEXT NOT NULL,player_key TEXT NOT NULL,name TEXT NOT NULL,photo TEXT NOT NULL DEFAULT '',cover TEXT NOT NULL DEFAULT '',PRIMARY KEY(store,player_key))");
  sqlite.exec("CREATE TABLE IF NOT EXISTS desktop_prize_awards(store TEXT NOT NULL,event_id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(store,event_id)); CREATE TABLE IF NOT EXISTS desktop_player_wallets(store TEXT NOT NULL,player_key TEXT NOT NULL,customer_id TEXT NOT NULL,PRIMARY KEY(store,player_key))");
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return sqlite.prepare(this.sql).get(...this.args) || null;
    }
    async all() {
      return { results: sqlite.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        meta: {
          changes: Number(sqlite.prepare(this.sql).run(...this.args).changes),
        },
      };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { sqlite, db };
}

export function createDesktop(filename, options = {}) {
  const { sqlite, db } = openDatabase(filename);
  const catalog = initializeCatalog(sqlite, path.join(root, "data/product-catalog.json"));
  const remoteRequest=options.cloudRequest||cloudRequest;
  sqlite.exec("CREATE TABLE IF NOT EXISTS desktop_cloud_state(store TEXT PRIMARY KEY, origin TEXT NOT NULL, remote_store TEXT NOT NULL, revision INTEGER NOT NULL, fingerprint TEXT NOT NULL)");
  let closed = false;
  const request = async (service, store, body, query = "") => {
    const response = await service(
      db,
      new Request(
        "https://avalon.local/api?store=" +
          encodeURIComponent(store || "") +
          query,
        {
          method: body ? (service === saveEvent ? "PUT" : "POST") : "GET",
          headers: {
            "oai-authenticated-user-id": user,
            "Content-Type": "application/json",
            Origin: "https://avalon.local",
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      ),
    );
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Operação recusada.");
    return data;
  };
  const readEvent = async (store, id) => {
    const result = await request(getEvents, store);
    const row = result.events.find((r) => r.event.id === id);
    if (!row) throw Error("Selecione um torneio.");
    return row;
  };
  async function editEvent(store, id, change) {
    const row = await readEvent(store, id);
    if (existingPrize(sqlite,store,id)) throw Error("Este torneio já teve premiação lançada. Seus resultados estão preservados para manter o extrato consistente.");
    if (row.event.sourceImport?.historical)
      throw Error("Este torneio histórico importado preserva os resultados e as posições de origem. Está disponível para consulta, ranking e geração de imagens.");
    await change(row.event);
    validateEvent(row.event);
    const save = () => request(saveEvent, store, row);
    await save();
    return { ok: true };
  }
  async function dispatch(b) {
    if (closed) throw Error("O banco foi fechado. Reinicie o aplicativo.");
    const store = typeof b.store === "string" ? b.store : "";
    const month = b.month || new Date().toISOString().slice(0, 7),
      game = b.game || "yugioh";
    if (["player-profile", "save-player-profile"].includes(b.command)) {
      if (!store) throw Error("Selecione uma loja.");
      await request(league, store);
      const key = typeof b.playerKey === "string" ? b.playerKey.trim().toUpperCase() : "";
      if (!/^[A-Z0-9_:-]{1,180}$/.test(key)) throw Error("ID do jogador inválido.");
      if (b.command === "save-player-profile") {
        const validImage = (value) => {
          if (value === "") return value;
          if (typeof value !== "string" || value.length > 2800000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw Error("Imagem inválida ou muito grande.");
          const bytes=Buffer.from(value.slice(value.indexOf(',')+1),'base64');
          if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw Error("A imagem precisa ser JPEG.");
          return value;
        };
        const name=typeof b.name==='string'?b.name.trim().slice(0,120):'';
        if(!name)throw Error("Informe o nome do jogador.");
        sqlite.prepare("INSERT INTO desktop_player_profiles(store,player_key,name,photo,cover) VALUES(?,?,?,?,?) ON CONFLICT(store,player_key) DO UPDATE SET name=excluded.name,photo=excluded.photo,cover=excluded.cover").run(store,key,name,validImage(b.photo),validImage(b.cover));
      }
      return {profile:sqlite.prepare("SELECT name,photo,cover FROM desktop_player_profiles WHERE store=? AND player_key=?").get(store,key)||{name:"",photo:"",cover:""}};
    }
    if (["cloud-preview","cloud-push","cloud-pull"].includes(b.command)) {
      await request(league,store);
      const config=b.connection||{};
      const remote=await remoteRequest(config,"GET");
      if(!remote.storeId||!Number.isSafeInteger(remote.revision)||remote.revision<0) throw Error("Resposta online incompatível.");
      const local=readSnapshot(sqlite,store), fingerprint=digest(local);
      const state=sqlite.prepare("SELECT * FROM desktop_cloud_state WHERE store=?").get(store);
      const bound=state&&state.origin===new URL(config.url).origin&&state.remote_store===remote.storeId;
      const changed=bound&&state.fingerprint!==fingerprint;
      if(b.command==="cloud-preview") return {remoteStore:remote.storeName,revision:remote.revision,linked:!!bound,localChanged:!!changed,
        localEvents:local.tables.tournaments.length,localProducts:local.tables.shop_products.length,
        remoteEvents:remote.snapshot?.tables?.tournaments?.length||0,remoteProducts:remote.snapshot?.tables?.shop_products?.length||0};
      let revision;
      if(b.command==="cloud-push") {
        if(remote.snapshot&&digest(remote.snapshot)===fingerprint) {
          sqlite.prepare("INSERT INTO desktop_cloud_state VALUES(?,?,?,?,?) ON CONFLICT(store) DO UPDATE SET origin=excluded.origin,remote_store=excluded.remote_store,revision=excluded.revision,fingerprint=excluded.fingerprint")
            .run(store,new URL(config.url).origin,remote.storeId,remote.revision,fingerprint);
          return {ok:true,revision:remote.revision,direction:"já enviado"};
        }
        if((!bound&&remote.revision!==0)||(bound&&remote.revision!==state.revision)) throw Error("O site tem alterações ainda não recebidas. Resolva a sincronização antes de enviar; nada foi sobrescrito.");
        validateSnapshot(local);
        const result=await remoteRequest(config,"PUT",{expectedRevision:remote.revision,requestId:randomUUID(),snapshot:local});
        revision=result.revision;
        if(!Number.isSafeInteger(revision)||revision!==remote.revision+1)throw Error("Confirmação online inválida. Consulte a conexão antes de tentar novamente.");
        sqlite.prepare("INSERT INTO desktop_cloud_state VALUES(?,?,?,?,?) ON CONFLICT(store) DO UPDATE SET origin=excluded.origin,remote_store=excluded.remote_store,revision=excluded.revision,fingerprint=excluded.fingerprint")
          .run(store,new URL(config.url).origin,remote.storeId,revision,fingerprint);
        return {ok:true,revision,direction:"enviado"};
      }
      if(!bound)throw Error("No primeiro uso, envie a loja deste computador para vincular os dados. Não há substituição automática de uma loja por outra.");
      if(changed)throw Error("Há alterações locais desde a última sincronização. Envie-as primeiro. Se o site também mudou, preserve os dois backups e resolva o conflito.");
      if(remote.revision===state.revision)return {ok:true,revision:state.revision,direction:"já atualizado"};
      if(remote.revision<state.revision)throw Error("A revisão do servidor é anterior à conhecida. Recebimento bloqueado.");
      const snapshot=validateSnapshot(remote.snapshot);
      const previous=filename+".antes-nuvem-"+Date.now()+".sqlite";
      await backup(sqlite,previous);
      applySnapshot(sqlite,store,snapshot);
      sqlite.prepare("UPDATE desktop_cloud_state SET revision=?,fingerprint=? WHERE store=?")
        .run(remote.revision,digest(readSnapshot(sqlite,store)),store);
      return {ok:true,revision:remote.revision,direction:"recebido",backup:previous};
    }
    if (b.command === "info")
      return {
        version: "2.20.0",
        database: filename,
        games: GAMES,
        mode: "local",
      };
    if (b.command === "stores") return request(league, "");
    if (b.command === "create-store")
      return request(league, "", { action: "create-store", name: b.name });
    if (b.command === "prize-plan" || b.command === "award-prize") {
      throw Error("O modo de premiação X–1 foi removido. Use os créditos de clientes para lançamentos manuais.");
    }
    if (b.command === "allocation-settings" || b.command === "save-allocation-settings") {
      if (!store) throw Error("Selecione uma loja para configurar a divisão.");
      await request(league, store);
      if (b.command === "save-allocation-settings") {
        const settings = { judge: b.judge, storeShare: b.storeShare, prize: b.prize, gross: b.gross };
        calculateAllocation(settings);
        sqlite.prepare("INSERT INTO desktop_allocation_settings(store,judge,store_share,prize,gross) VALUES(?,?,?,?,?) ON CONFLICT(store) DO UPDATE SET judge=excluded.judge,store_share=excluded.store_share,prize=excluded.prize,gross=excluded.gross")
          .run(store, settings.judge, settings.storeShare, settings.prize, settings.gross);
      }
      const row = sqlite.prepare("SELECT judge,store_share AS storeShare,prize,gross FROM desktop_allocation_settings WHERE store=?").get(store);
      const settings = row || { ...DEFAULT_ALLOCATION };
      return { settings, amounts: calculateAllocation(settings), isDefault: !row };
    }
    if (b.command === "product-catalog") return catalog;
    if (b.command === "import-product-catalog") {
      // Reusa a verificação de associação/gerência do serviço comercial.
      const access = await request(shop, store);
      if (!["owner", "staff"].includes(access.role)) throw Error("Apenas a gerência pode importar produtos.");
      return importCatalog(sqlite, store, b.ids);
    }
    if (b.command === "shop") {
      const result = await request(shop, store, b.body || null, b.query || "");
      return result.products ? catalogProducts(sqlite,store,result) : result;
    }
    if (b.command === "league")
      return request(
        league,
        store,
        b.body || null,
        "&game=" + game + "&month=" + month,
      );
    if (b.command === "match-history") {
      const data = await request(getEvents, store);
      return headToHead(data.events.map(row=>row.event),{game,player:b.player||'',opponent:b.opponent||'',page:b.page??1,pageSize:b.pageSize??25});
    }
    if (b.command === "events") {
      const data = await request(getEvents, store);
      return {
        events: data.events.filter((r) => !b.game || gameOf(r.event) === game),
      };
    }
    if (b.command === "ranking")
      return request(
        getRanking,
        store,
        null,
        "&game=" + game + "&month=" + month,
      );
    if (b.command === "event-detail") {
      const row = await readEvent(store, b.id),
        e = row.event;
      let standings =
        gameOf(e) === "yugioh"
          ? yugiContext.calculateStandings(e)
          : swissStandings(e);
      if (e.sourceImport?.format === "pokemon-tdf") {
        const placements = new Map(e.sourceImport.placements.map(p => [p.id, p]));
        standings = standings.map(p => ({...p, rank: placements.get(p.id).place, sourceCategory: placements.get(p.id).category}));
        const order = new Map(e.sourceImport.placements.map((p,i) => [p.id,i]));
        standings.sort((a,b) => order.get(a.id)-order.get(b.id));
      }
      return { ...row, standings, champion: champion(e) };
    }
    if (b.command === "create-event") {
      const e = {
        id: crypto.randomUUID(),
        game,
        name: b.name,
        location: b.location,
        date: b.date,
        time: "14:00",
        capacity: b.capacity,
        rounds: b.rounds,
        roundMinutes: b.minutes || GAMES[game]?.minutes || 50,
        format: b.format || GAMES[game]?.formats[0],
        ...(["magic","riftbound","gundam"].includes(game) ? {rulesReference:b.rulesReference,percentageModel:b.percentageModel,stopAtUndefeated:b.stopAtUndefeated} : {}),
        structure: b.cutSize > 0 ? "swiss-cut" : "swiss",
        status: "open",
        players: [],
        matches: [],
      };
      if (b.cutSize > 0) {
        e.cutPlan = {
          profile: "event",
          expectedPlayers: b.expectedPlayers,
          size: b.cutSize,
          minutes: b.cutMinutes,
          finalMinutes: b.finalMinutes,
          reference: b.reference,
        };
        checkCutPlan(e);
      }
      validateEvent(e);
      await request(saveEvent, store, { event: e, revision: 0 });
      return { id: e.id };
    }
    if (b.command === "add-player")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "open")
          throw Error("Adicione jogadores antes de iniciar.");
        if (!b.name?.trim()) throw Error("Informe o nome do jogador.");
        e.players.push({
          id: crypto.randomUUID(),
          name: b.name.trim(),
          rankingId: (b.rankingId || "").trim().toUpperCase(),
        });
      });
    if (b.command === "add-players")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "open")
          throw Error("Adicione jogadores antes de iniciar.");
        if (!Array.isArray(b.players) || b.players.length > 2048)
          throw Error("Lista inválida.");
        for (const p of b.players)
          e.players.push({
            id: crypto.randomUUID(),
            name: p.name.trim(),
            rankingId: (p.rankingId || "").trim().toUpperCase(),
          });
      });
    if (b.command === "remove-player")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "open")
          throw Error("Remova jogadores antes de iniciar.");
        e.players = e.players.filter((p) => p.id !== b.player);
      });
    if (b.command === "start-event")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "open" || e.players.length < 4)
          throw Error("Cadastre pelo menos quatro jogadores antes de iniciar.");
        if (hasCut(e) && e.players.length !== e.cutPlan.expectedPlayers)
          throw Error(
            "A quantidade de jogadores deve corresponder ao plano anunciado.",
          );
        e.status = "live";
      });
    if (b.command === "manual-pair")
      return editEvent(store, b.id, (e) => {
        e.matches.push(
          manualSwissMatch(e, { a: b.a, b: b.b || null, round: b.round }),
        );
      });
    if (b.command === "next-round")
      return editEvent(store, b.id, (e) => {
        // A geração automática também pode montar o suíço de Yu-Gi-Oh! local.
        // O núcleo já permite esse fluxo quando a modalidade inclui corte.
        e.matches.push(...nextSwissRound(e));
      });
    if (b.command === "result")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "live")
          throw Error("O torneio deve estar em andamento.");
        const m = e.matches.find(
          (m) => m.round === b.round && m.table === b.table,
        );
        if (!m || m.result === "bye" || m.result === "void")
          throw Error("Selecione uma mesa com dois jogadores.");
        if (e.matches.some((x) => x.round > m.round))
          throw Error("Não altere uma rodada após gerar a seguinte.");
        delete e.tieOrder; delete e.tieDecisions; delete e.tieApprovedAt;
        m.result = b.result;
        if (["magic","riftbound"].includes(gameOf(e))) { m.gamesA=b.gamesA; m.gamesB=b.gamesB; m.gameDraws=b.gameDraws; }
      });
    if (b.command === "resolve-final-ties") return editEvent(store,b.id,e=>{
      if(!["riftbound","gundam"].includes(e.game)||!swissComplete(e)||cutMatches(e).length)throw Error("Conclua o suíço de Riftbound/Gundam antes de resolver os empates, sem iniciar o corte.");
      if(e.tieOrder)throw Error("Os empates já foram homologados e salvos.");
      const rows=swissStandings(e), groups=new Map();
      for(const p of rows){if(!groups.has(p.key))groups.set(p.key,[]);groups.get(p.key).push(p.id);}
      const decisions=[];
      for(const [key,ids] of groups){
        if(ids.length<2)continue;
        const headToHead=e.game==="gundam"&&ids.length===2?e.matches.find(m=>m.phase!=="cut"&&ids.includes(m.a)&&ids.includes(m.b)&&["a","b"].includes(m.result)):null;
        if(headToHead){const winner=headToHead[headToHead.result];ids.sort((a,b)=>a===winner?-1:b===winner?1:0);}
        else for(let i=ids.length-1;i>0;i--){const j=randomInt(i+1);[ids[i],ids[j]]=[ids[j],ids[i]];}
        decisions.push({method:headToHead?"Confronto direto":"Sorteio de posição (não altera partidas)",players:[...ids]});
      }
      if(!decisions.length)throw Error("Não há empates completos a resolver.");
      e.tieOrder=[...groups.values()].flat();e.tieDecisions=decisions;e.tieApprovedAt=new Date().toISOString();
    });
    if (b.command === "open-cut")
      return editEvent(store, b.id, (e) => {
        const matches = firstCutRound(e, b.seeds);
        e.cutSeeds = b.seeds;
        e.cutApproval = b.approval;
        e.matches.push(...matches);
      });
    if (b.command === "advance-cut")
      return editEvent(store, b.id, (e) => e.matches.push(...nextCutRound(e)));
    if (b.command === "reopen-event")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "done")
          throw Error("Somente torneios encerrados podem ser reabertos.");
        e.status = "live";
      });
    if (b.command === "finish-event")
      return editEvent(store, b.id, (e) => {
        if (e.status !== "live" || !swissComplete(e))
          throw Error("Conclua todas as rodadas suíças antes de encerrar.");
        if (hasCut(e) && !cutComplete(e))
          throw Error("Conclua o Top Cut antes de encerrar.");
        if(e.game === "gundam") e.completedSwissRounds = Math.max(0,...e.matches.filter(m=>m.phase!=="cut").map(m=>m.round));
        e.status = "done";
      });
    if (b.command === "ranking-publication-data") {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith("0000")) throw Error("Mês inválido para divulgação.");
      if (!Object.hasOwn(GAMES, game)) throw Error("Jogo inválido.");
      const monthly = await request(getRanking, store, null, "&game=" + game + "&month=" + month);
      const leagueData = await request(league, store);
      return { monthlyOnly: true, event: { date: month + "-01", game, name: "Ranking mensal" },
        monthly, storeName: leagueData.store?.name || "Minha loja", gameName: GAMES[game].name };
    }
    if (b.command === "publication-data") {
      const detail = await dispatch({ command: "event-detail", store, id: b.id });
      const e = detail.event;
      if (e.status !== "done") throw Error("Encerre o torneio antes de gerar as imagens oficiais.");
      const eventGame = gameOf(e), eventMonth = e.date.slice(0, 7);
      const monthly = await request(getRanking, store, null, "&game=" + eventGame + "&month=" + eventMonth);
      const leagueData = await request(league, store);
      return { event: e, eventStandings: detail.standings, monthly,
        storeName: leagueData.store?.name || "Minha loja", gameName: GAMES[eventGame].name,
        championName: e.players.find(p => p.id === detail.champion)?.name || "" };
    }
    if (b.command === "export-events") {
      const data = await request(getEvents, store);
      return { version: 1, events: data.events.map((r) => r.event) };
    }
    if (b.command === "preview-tdf" || b.command === "import-tdf") {
      const { event, warnings } = convertTdf(b.tree, game);
      if (b.doublePoints !== undefined && typeof b.doublePoints !== "boolean") throw Error("Opção de pontos inválida.");
      event.monthlyPointsMultiplier = b.doublePoints ? 2 : 1;
      if (b.command === "preview-tdf") {
        const current = (await request(getEvents, store)).events.find(r => r.event.id === event.id);
        if (current) throw Error("Já existe um torneio com este ID nesta loja. Nenhum dado foi alterado.");
        const names = new Map(event.players.map(p => [p.id, p.name]));
        const labels = { a: "Vitória A", b: "Vitória B", double: "Derrota dupla", draw: "Empate", bye: "Bye", void: "Sem participantes", "": "Pendente" };
        const preview = [
          event.name, "Jogo: " + GAMES[event.game].name, "Local: " + event.location,
          "Data: " + event.date + " " + event.time, "ID: " + event.id,
          "Ranking mensal: " + multiplier(event) + "x · Resultados e classificação do torneio permanecem originais.",
          "Formato: " + event.format, "Modalidade: " + event.structure,
          "Situação: " + ({open:"Inscrições abertas",live:"Em andamento",done:"Encerrado"})[event.status] + " · Rodadas suíças: " + event.rounds,
          "Participantes: " + event.players.length + " · Partidas: " + event.matches.length,
          "", ...warnings,
          ...(event.cutPlan ? ["", "TOP CUT", "Tamanho: " + event.cutPlan.size + " · Previstos: " + event.cutPlan.expectedPlayers, "Tempo: " + event.cutPlan.minutes + " min · Final: " + event.cutPlan.finalMinutes + " min", "Regulamento: " + event.cutPlan.reference, "Classificados: " + (event.cutSeeds || []).map(id => names.get(id)).join("; "), "Homologação: " + (event.cutApproval || "Corte ainda não iniciado")] : []), "", "PARTICIPANTES",
          ...event.players.map(p => p.id + " · " + p.name + " · " + (p.rankingId || "Sem ID do ranking")),
          ...(event.sourceImport ? ["", "CLASSIFICAÇÃO ORIGINAL POR CATEGORIA", ...event.sourceImport.placements.map(p => "Categoria " + p.category + " · " + p.place + "º · " + names.get(p.id)), "", "DESISTÊNCIAS", ...event.sourceImport.drops.map(p => names.get(p.id) + " · Rodada registrada na origem: " + p.round)] : []),
          "", "PARTIDAS",
          ...event.matches.map(m => (m.phase === "cut" ? "Top Cut" : "Suíço") + " · R" + m.round + " / M" + m.table + " · " + (names.get(m.a) || "—") + " × " + (names.get(m.b) || "—") + " · " + labels[m.result]),
          "", "Somente torneios encerrados contribuem para o ranking mensal."
        ].join("\r\n");
        return { preview, id: event.id };
      }
      const result = await dispatch({ command: "import-events", store, json: JSON.stringify({version: 1, events: [event]}) });
      return { ...result, id: event.id };
    }
    if (b.command === "import-events") {
      const data = JSON.parse(b.json);
      if (b.doublePoints !== undefined && typeof b.doublePoints !== "boolean") throw Error("Opção de pontos inválida.");
      if (
        data.version !== 1 ||
        !Array.isArray(data.events) ||
        data.events.length > 2000
      )
        throw Error("Backup de torneios inválido.");
      const seen = new Set();
      for (const e of data.events) {
        if (b.doublePoints) e.monthlyPointsMultiplier = 2;
        multiplier(e); validateEvent(e);
        if (seen.has(e.id)) throw Error("Torneio repetido no arquivo.");
        seen.add(e.id);
      }
      const exists = new Set(
        (await request(getEvents, store)).events.map((r) => r.event.id),
      );
      // Um único batch evita importar somente metade do arquivo em caso de falha.
      await request(getEvents, store);
      const fresh = data.events.filter((e) => !exists.has(e.id));
      await db.batch(
        fresh.map((e) =>
          db
            .prepare(
              `INSERT INTO tournaments(owner_id,id,name,event_date,status,data,revision,updated_at)
        VALUES(?,?,?,?,?,?,1,?)`,
            )
            .bind(
              store || user,
              e.id,
              e.name,
              e.date,
              e.status,
              JSON.stringify(e),
              new Date().toISOString(),
            ),
        ),
      );
      return {
        imported: fresh.length,
        skipped: data.events.length - fresh.length,
      };
    }
    if (b.command === "backup") {
      const destination = path.resolve(b.path);
      if (destination === path.resolve(filename))
        throw Error("Escolha outro arquivo para o backup.");
      if (fs.existsSync(destination))
        throw Error(
          "Escolha um nome novo; backups existentes não são substituídos.",
        );
      await backup(sqlite, destination);
      return { ok: true, path: destination };
    }
    if (b.command === "restore") {
      const source = path.resolve(b.path);
      if (source === path.resolve(filename))
        throw Error("Selecione um backup externo.");
      const candidate = new DatabaseSync(source, { readOnly: true });
      try {
        const check = candidate.prepare("PRAGMA integrity_check").get();
        if (Object.values(check)[0] !== "ok") throw Error("Backup danificado.");
        for (const name of [
          "stores",
          "tournaments",
          "shop_products",
          "shop_wallets",
          "shop_movements",
          "desktop_migrations",
        ])
          if (
            !candidate
              .prepare(
                "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
              )
              .get(name)
          )
            throw Error(
              "Este arquivo não é um backup completo do Avalon local.",
            );
        const supported = new Set(
          fs
            .readdirSync(path.join(root, "migrations"))
            .filter((n) => n.endsWith(".sql")),
        );
        if (
          candidate
            .prepare("SELECT name FROM desktop_migrations")
            .all()
            .some((r) => !supported.has(r.name))
        )
          throw Error("Este backup exige uma versão mais nova do aplicativo.");
      } finally {
        candidate.close();
      }
      const previous =
        filename + ".antes-restauracao-" + Date.now() + ".sqlite";
      await backup(sqlite, previous);
      sqlite.close();
      closed = true;
      try {
        fs.copyFileSync(source, filename);
      } catch (error) {
        fs.copyFileSync(previous, filename);
        throw Error(
          "Não foi possível restaurar. O banco anterior foi preservado. Reinicie o aplicativo.",
        );
      }
      return { ok: true, previous, restart: true };
    }
    throw Error("Comando desconhecido.");
  }
  return {
    dispatch,
    close() {
      if (!closed) {
        sqlite.close();
        closed = true;
      }
    },
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const app = createDesktop(process.argv[2]);
    const input = readline.createInterface({
      input: process.stdin,
      crlfDelay: Infinity,
    });
    // A fila serializa comandos e impede transações SQLite sobrepostas.
    let queue = Promise.resolve();
    input.on("line", (line) => {
      queue = queue.then(async () => {
        try {
          const data = await app.dispatch(JSON.parse(line));
          process.stdout.write(JSON.stringify({ ok: true, data }) + "\n");
        } catch (error) {
          process.stdout.write(
            JSON.stringify({ ok: false, error: error.message }) + "\n",
          );
        }
      });
    });
    input.on("close", () => {
      queue.finally(() => app.close());
    });
  } catch (error) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: "Falha ao abrir o banco: " + error.message,
      }) + "\n",
    );
    process.exitCode = 1;
  }
}
