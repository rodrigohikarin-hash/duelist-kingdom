import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { createDesktop } from "./test-desktop.mjs";

test("Aplicativo local: torneios dos cinco jogos, SQLite persistente, estoque, créditos e restauração", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "avalon-native-test-"));
  const database = path.join(folder, "avalon.sqlite");
  let app = createDesktop(database);
  let store;
  const call = (b) =>
    app.dispatch({ store, game: "pokemon", month: "2026-11", ...b });
  try {
    store = (
      await call({ command: "create-store", name: "Loja local de teste" })
    ).id;
    for (const game of [
      "yugioh",
      "pokemon",
      "onepiece",
      "lorcana",
      "digimon",
    ]) {
      const id = (
        await call({
          command: "create-event",
          game,
          name: "Copa " + game,
          location: "Loja local",
          date: "2026-11-25",
          capacity: 4,
          rounds: 2,
          minutes: 50,
          cutSize: 2,
          expectedPlayers: 4,
          cutMinutes: 50,
          finalMinutes: game === "yugioh" ? 0 : 50,
          reference: "Regulamento do evento de teste",
        })
      ).id;
      const event = (b) => call({ id, game, ...b });
      await event({
        command: "add-players",
        players: ["Ana", "Bia", "Caio", "Dani"].map((name, i) => ({
          name,
          rankingId: "P-" + i,
        })),
      });
      await assert.rejects(
        event({ command: "add-player", name: "Outra", rankingId: "P-0" }),
      );
      await event({ command: "start-event" });
      await assert.rejects(
        event({ command: "add-player", name: "Tarde", rankingId: "P-8" }),
      );
      let detail = await event({ command: "event-detail" });
      assert.equal(detail.event.players.length, 4);
      const players = detail.event.players.map((p) => p.id);
      for (const [round, pairs] of [
        [
          1,
          [
            [0, 1],
            [2, 3],
          ],
        ],
        [
          2,
          [
            [0, 2],
            [1, 3],
          ],
        ],
      ]) {
        for (const [a, b] of pairs)
          await event({
            command: "manual-pair",
            round,
            a: players[a],
            b: players[b],
          });
        await assert.rejects(event({ command: "finish-event" }));
        await event({
          command: "result",
          round,
          table: 1,
          result: round === 1 ? (game === "yugioh" ? "double" : "draw") : "a",
        });
        if (game !== "yugioh")
          await assert.rejects(
            event({ command: "result", round, table: 2, result: "double" }),
          );
        await event({ command: "result", round, table: 2, result: "a" });
      }
      detail = await event({ command: "event-detail" });
      await event({
        command: "open-cut",
        seeds: detail.standings.slice(0, 2).map((p) => p.id),
        approval: "Classificação revisada pelo organizador de teste.",
      });
      await assert.rejects(
        event({
          command: "manual-pair",
          round: 2,
          a: players[0],
          b: players[1],
        }),
      );
      await assert.rejects(
        event({ command: "result", round: 3, table: 1, result: "draw" }),
      );
      await event({ command: "result", round: 3, table: 1, result: "a" });
      await event({ command: "finish-event" });
      await event({ command: "reopen-event" });
      assert.equal((await call({ command: "ranking", game })).eventCount, 0);
      await event({ command: "finish-event" });
      const ranking = await call({ command: "ranking", game });
      assert.equal(ranking.eventCount, 1);
      assert.equal(ranking.standings.length, 4);
      assert.equal(
        ranking.standings.reduce((sum, p) => sum + p.points, 0),
        game === "yugioh" ? 9 : 11,
      );
    }
    const stock = {
      action: "save-product",
      id: "product-1",
      revision: 0,
      sku: "BOOST-1",
      name: "Booster",
      game: "pokemon",
      category: "Booster",
      cost: 1000,
      price: 2000,
      minimum: 2,
      active: true,
    };
    await call({ command: "shop", body: stock });
    const entry = {
      action: "stock",
      entity: "product-1",
      delta: 20,
      reason: "Compra",
      requestId: crypto.randomUUID(),
    };
    await call({ command: "shop", body: entry });
    await call({ command: "shop", body: entry });
    await assert.rejects(
      call({
        command: "shop",
        body: { ...entry, requestId: crypto.randomUUID(), delta: -21 },
      }),
    );
    await call({
      command: "shop",
      body: {
        action: "save-customer",
        id: "customer-1",
        revision: 0,
        name: "Ana",
        user: "",
      },
    });
    await call({
      command: "shop",
      body: {
        action: "credit",
        unit: "brl",
        entity: "customer-1",
        delta: 1000,
        reason: "Saldo inicial",
        requestId: crypto.randomUUID(),
      },
    });
    await call({
      command: "shop",
      body: {
        action: "credit",
        unit: "event",
        delta: 5,
        reason: "Pacote local",
        requestId: crypto.randomUUID(),
      },
    });
    let shop = await call({ command: "shop" });
    assert.equal(shop.products[0].stock, 20);
    assert.equal(shop.customers[0].balance, 1000);
    assert.equal(shop.system.balance, 5);
    const exported = await call({ command: "export-events" });
    assert.equal(exported.events.length, 5);
    const other = (
      await call({ command: "create-store", name: "Outra loja local" })
    ).id;
    assert.equal(
      (
        await call({
          command: "import-events",
          store: other,
          json: JSON.stringify(exported),
        })
      ).imported,
      5,
    );
    assert.equal(
      (
        await call({
          command: "import-events",
          store: other,
          json: JSON.stringify(exported),
        })
      ).skipped,
      5,
    );
    assert.equal(
      (await call({ command: "shop", store: other })).products.length,
      0,
    );
    const copy = path.join(folder, "backup.sqlite");
    await call({ command: "backup", path: copy });
    await call({
      command: "shop",
      body: {
        action: "credit",
        unit: "brl",
        entity: "customer-1",
        delta: 500,
        reason: "Depois do backup",
        requestId: crypto.randomUUID(),
      },
    });
    const bad = path.join(folder, "invalid.sqlite");
    fs.writeFileSync(bad, "não é um banco");
    await assert.rejects(call({ command: "restore", path: bad }));
    assert.equal((await call({ command: "shop" })).customers[0].balance, 1500);
    await call({ command: "restore", path: copy });
    app.close();
    app = createDesktop(database);
    assert.equal((await call({ command: "shop" })).customers[0].balance, 1000);
    assert.equal((await call({ command: "events" })).events.length, 1);
  } finally {
    app.close();
    assert(
      path
        .resolve(folder)
        .startsWith(
          path.resolve(os.tmpdir()) + path.sep + "avalon-native-test-",
        ),
    );
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("Protocolo do executável: Unicode, falhas recuperáveis e encerramento limpo", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "avalon-native-test-"));
  const child = spawn(
    process.execPath,
    [
      "build/Avalon Tournament Store Manager/backend.mjs",
      path.join(folder, "app.sqlite"),
    ],
    {
      env: { ...process.env, NODE_NO_WARNINGS: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  const lines = readline.createInterface({ input: child.stdout });
  const next = () =>
    new Promise((resolve) =>
      lines.once("line", (line) => resolve(JSON.parse(line))),
    );
  async function send(b) {
    const wait = next();
    child.stdin.write(JSON.stringify(b) + "\n");
    return wait;
  }
  assert.equal(
    (await send({ command: "create-store", name: "São João — Pokémon" })).ok,
    true,
  );
  assert.equal((await send({ command: "invalid" })).ok, false);
  const stores = await send({ command: "stores" });
  assert.equal(stores.data.stores[0].name, "São João — Pokémon");
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.stdin.end();
  await exited;
  assert.equal(child.exitCode, 0);
  assert(
    path
      .resolve(folder)
      .startsWith(path.resolve(os.tmpdir()) + path.sep + "avalon-native-test-"),
  );
  fs.rmSync(folder, { recursive: true, force: true });
});
