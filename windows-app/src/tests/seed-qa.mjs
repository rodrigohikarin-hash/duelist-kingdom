// Dados exclusivamente para conferir a renderização da interface nativa.
import path from "node:path";
import { createDesktop } from "./test-desktop.mjs";
const app = createDesktop(path.resolve("qa/native-self-test.sqlite"));
try {
  const stores = (await app.dispatch({ command: "stores" })).stores;
  let store = stores.find(
    (s) => s.name === "Avalon — loja de demonstração",
  )?.id;
  if (!store)
    store = (
      await app.dispatch({
        command: "create-store",
        name: "Avalon — loja de demonstração",
      })
    ).id;
  const call = (b) => app.dispatch({ store, game: "yugioh", ...b });
  if ((await call({ command: "events" })).events.length) process.exitCode = 0;
  else {
    const id = (
      await call({
        command: "create-event",
        name: "Copa Avalon de novembro",
        location: "Loja Avalon",
        date: "2026-11-25",
        capacity: 8,
        rounds: 3,
        minutes: 50,
        cutSize: 4,
        expectedPlayers: 8,
        cutMinutes: 50,
        finalMinutes: 0,
        reference: "Regulamento local anunciado pela organização",
      })
    ).id;
    await call({
      command: "add-players",
      id,
      players: [
        "Ana Souza",
        "Bruno Lima",
        "Carla Dias",
        "Diego Silva",
        "Elisa Costa",
        "Felipe Reis",
        "Giovana Luz",
        "Henrique Alves",
      ].map((name, i) => ({
        name,
        rankingId: "AV-" + (i + 1).toString().padStart(3, "0"),
      })),
    });
    await call({ command: "start-event", id });
    await call({ command: "next-round", id });
    await call({ command: "result", id, round: 1, table: 1, result: "a" });
    await call({ command: "result", id, round: 1, table: 2, result: "double" });
    await call({
      command: "shop",
      body: {
        action: "save-product",
        id: "qa-sleeves",
        revision: 0,
        sku: "SLV-001",
        name: "Sleeves premium — pacote 100",
        game: "other",
        category: "Acessório",
        cost: 1800,
        price: 2990,
        minimum: 6,
        active: true,
      },
    });
    await call({
      command: "shop",
      body: {
        action: "stock",
        entity: "qa-sleeves",
        delta: 24,
        reason: "Entrada do fornecedor",
        requestId: crypto.randomUUID(),
      },
    });
    await call({
      command: "shop",
      body: {
        action: "save-product",
        id: "qa-booster",
        revision: 0,
        sku: "BST-001",
        name: "Booster Yu-Gi-Oh!",
        game: "yugioh",
        category: "Booster",
        cost: 1200,
        price: 1990,
        minimum: 5,
        active: true,
      },
    });
    await call({
      command: "shop",
      body: {
        action: "stock",
        entity: "qa-booster",
        delta: 3,
        reason: "Estoque inicial",
        requestId: crypto.randomUUID(),
      },
    });
    await call({
      command: "shop",
      body: {
        action: "save-customer",
        id: "qa-client",
        revision: 0,
        name: "Ana Souza",
        user: "",
      },
    });
    await call({
      command: "shop",
      body: {
        action: "credit",
        unit: "brl",
        entity: "qa-client",
        delta: 7500,
        reason: "Crédito em loja",
        requestId: crypto.randomUUID(),
      },
    });
    await call({
      command: "shop",
      body: {
        action: "credit",
        unit: "event",
        delta: 12,
        reason: "Pacote de eventos",
        requestId: crypto.randomUUID(),
      },
    });
  }
} finally {
  app.close();
}
