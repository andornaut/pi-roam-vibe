import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { it, type TestContext } from "node:test";

import { migrateStore } from "../docs/migrate-to-pi-roam-vibe-acp.ts";

const OLD = "andornaut.vibe";
const NEW = "andornaut.pi-roam-vibe-acp";
const OLD_TABLE = `${OLD}.models-offered:${OLD}.settings`;
const NEW_TABLE = `${NEW}.models-offered:${NEW}.settings`;

const SCHEMA = `
  CREATE TABLE chord_outbox (seq INTEGER PRIMARY KEY, writes TEXT NOT NULL);
  CREATE TABLE chord_tables (name TEXT PRIMARY KEY, definition TEXT NOT NULL);
  CREATE TABLE chord_documents (
    id INTEGER PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, meta TEXT
  );
  CREATE TABLE chord_revisions (
    document_id INTEGER NOT NULL, seq INTEGER NOT NULL, content TEXT NOT NULL,
    PRIMARY KEY (document_id, seq)
  );
  CREATE TABLE "pi.things.store:pi.things.things" (
    thing TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
    madeBy TEXT NOT NULL, madeByKey TEXT NOT NULL
  );
  CREATE TABLE "pi.things.store:pi.things.places" (
    thing TEXT NOT NULL, workspace TEXT NOT NULL, kind TEXT NOT NULL,
    PRIMARY KEY (thing, workspace)
  );
  CREATE TABLE "pi.things.store:pi.things.kind-forms" (
    kind TEXT PRIMARY KEY, version INTEGER NOT NULL,
    fingerprint TEXT NOT NULL, ticks TEXT NOT NULL
  );
`;

async function scratch(t: TestContext): Promise<{
  store: string;
  backup: string;
  folder: string;
}> {
  const folder = await mkdtemp(join(tmpdir(), "vibe-acp-migrate-test-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return {
    folder,
    store: join(folder, "store.sqlite"),
    backup: join(folder, "backup.sqlite"),
  };
}

function seed(store: string): void {
  const db = new DatabaseSync(store);
  db.exec(SCHEMA);
  db.exec(
    `CREATE TABLE "${OLD_TABLE}" (
      id TEXT NOT NULL, settings TEXT NOT NULL, "settings$v" INTEGER NOT NULL,
      "$v" INTEGER NOT NULL, PRIMARY KEY (id)
    ) STRICT, WITHOUT ROWID`,
  );
  const definition = JSON.stringify({ table: OLD_TABLE, version: 1 });
  db.prepare("INSERT INTO chord_tables (name, definition) VALUES (?, ?)").run(
    OLD_TABLE,
    definition,
  );
  db.prepare(`INSERT INTO "${OLD_TABLE}" VALUES (?, ?, ?, ?)`).run(
    "pi",
    JSON.stringify({
      command: "",
      idleMinutes: 15,
      ownTools: false,
      autoApprove: true,
    }),
    1,
    1,
  );
  for (const id of ["provider-1", "provider-2"]) {
    db.prepare(
      'INSERT INTO "pi.things.store:pi.things.things" VALUES (?, ?, ?, ?, ?)',
    ).run(
      id,
      `${OLD}.models`,
      "Mistral Vibe",
      JSON.stringify({ kind: "plugin", plugin: OLD }),
      `plugin/${OLD}`,
    );
    db.prepare(
      'INSERT INTO "pi.things.store:pi.things.places" VALUES (?, ?, ?)',
    ).run(id, "root", `${OLD}.models`);
  }
  db.prepare(
    'INSERT INTO "pi.things.store:pi.things.kind-forms" VALUES (?, ?, ?, ?)',
  ).run(`${OLD}.models`, 0, "", '{"version":2,"ticks":[]}');
  db.prepare("INSERT INTO chord_documents VALUES (?, ?, ?, ?)").run(
    7,
    `${OLD}.prompt-cache`,
    `${OLD}.prompt-cache`,
    JSON.stringify({ owner: OLD }),
  );
  db.prepare("INSERT INTO chord_revisions VALUES (?, ?, ?)").run(
    7,
    1,
    JSON.stringify({ value: { previous: OLD } }),
  );
  db.close();
}

it("preserves providers, settings and prompt cache, and is safe to rerun", async (t) => {
  const { backup, folder, store } = await scratch(t);
  seed(store);

  assert.deepEqual(await migrateStore(store, backup), {
    tables: 1,
    providers: 2,
    documents: 1,
  });

  const before = new DatabaseSync(backup, { readOnly: true });
  assert.equal(
    before.prepare(`SELECT settings FROM "${OLD_TABLE}"`).get()?.settings,
    JSON.stringify({
      command: "",
      idleMinutes: 15,
      ownTools: false,
      autoApprove: true,
    }),
  );
  assert.equal(
    before
      .prepare(
        'SELECT kind FROM "pi.things.store:pi.things.things" WHERE thing = ?',
      )
      .get("provider-1")?.kind,
    `${OLD}.models`,
  );
  before.close();

  const db = new DatabaseSync(store, { readOnly: true });
  const settings = db.prepare(`SELECT settings FROM "${NEW_TABLE}"`).get()
    ?.settings as string;
  assert.deepEqual(JSON.parse(settings), {
    command: "",
    idleMinutes: 15,
    ownTools: false,
    autoApprove: true,
  });
  assert.equal(
    db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(OLD_TABLE),
    undefined,
  );
  assert.deepEqual(
    db
      .prepare(
        'SELECT thing, kind, name FROM "pi.things.store:pi.things.things" ORDER BY thing',
      )
      .all()
      .map((row) => ({ ...row })),
    ["provider-1", "provider-2"].map((thing) => ({
      thing,
      kind: `${NEW}.models`,
      name: "Mistral Vibe",
    })),
  );
  assert.equal(
    db.prepare("SELECT owner, meta FROM chord_documents WHERE id = 7").get()
      ?.owner,
    `${NEW}.prompt-cache`,
  );
  assert.equal(
    db
      .prepare("SELECT content FROM chord_revisions WHERE document_id = 7")
      .get()?.content,
    JSON.stringify({ value: { previous: OLD } }),
  );
  assert.equal(
    db.prepare("PRAGMA integrity_check").get()?.integrity_check,
    "ok",
  );
  db.close();

  assert.deepEqual(
    await migrateStore(store, join(folder, "second-backup.sqlite")),
    { tables: 0, providers: 0, documents: 0 },
  );
});

it("fills empty new tables without replacing their definitions", async (t) => {
  const { backup, store } = await scratch(t);
  seed(store);
  const db = new DatabaseSync(store);
  db.exec(
    `CREATE TABLE "${NEW_TABLE}" (
      id TEXT NOT NULL, settings TEXT NOT NULL, "settings$v" INTEGER NOT NULL,
      "$v" INTEGER NOT NULL, PRIMARY KEY (id)
    ) STRICT, WITHOUT ROWID`,
  );
  db.prepare("INSERT INTO chord_tables (name, definition) VALUES (?, ?)").run(
    NEW_TABLE,
    JSON.stringify({ table: NEW_TABLE, version: 1 }),
  );
  db.prepare(
    'INSERT INTO "pi.things.store:pi.things.kind-forms" VALUES (?, ?, ?, ?)',
  ).run(`${NEW}.models`, 0, "", '{"version":2,"ticks":[]}');
  db.close();

  assert.deepEqual(await migrateStore(store, backup), {
    tables: 1,
    providers: 2,
    documents: 1,
  });

  const migrated = new DatabaseSync(store, { readOnly: true });
  assert.equal(
    migrated.prepare(`SELECT settings FROM "${NEW_TABLE}"`).get()?.settings,
    JSON.stringify({
      command: "",
      idleMinutes: 15,
      ownTools: false,
      autoApprove: true,
    }),
  );
  assert.equal(
    migrated
      .prepare(
        'SELECT kind FROM "pi.things.store:pi.things.kind-forms" WHERE kind = ?',
      )
      .get(`${NEW}.models`)?.kind,
    `${NEW}.models`,
  );
  migrated.close();
});

it("refuses to choose between old and new provider things", async (t) => {
  const { backup, store } = await scratch(t);
  seed(store);
  const db = new DatabaseSync(store);
  db.prepare(
    'INSERT INTO "pi.things.store:pi.things.things" VALUES (?, ?, ?, ?, ?)',
  ).run(
    "new-provider",
    `${NEW}.models`,
    "Mistral Vibe",
    JSON.stringify({ kind: "plugin", plugin: NEW }),
    `plugin/${NEW}`,
  );
  db.close();

  await assert.rejects(migrateStore(store, backup), /both exist/);

  const unchanged = new DatabaseSync(store, { readOnly: true });
  assert.deepEqual(
    unchanged
      .prepare(
        'SELECT thing, kind FROM "pi.things.store:pi.things.things" ORDER BY thing',
      )
      .all()
      .map((row) => ({ ...row })),
    [
      { thing: "new-provider", kind: `${NEW}.models` },
      { thing: "provider-1", kind: `${OLD}.models` },
      { thing: "provider-2", kind: `${OLD}.models` },
    ],
  );
  unchanged.close();
});

it("refuses conflicting old and new rows without changing either", async (t) => {
  const { backup, store } = await scratch(t);
  seed(store);
  const db = new DatabaseSync(store);
  db.exec(
    `CREATE TABLE "${NEW_TABLE}" (
      id TEXT NOT NULL, settings TEXT NOT NULL, "settings$v" INTEGER NOT NULL,
      "$v" INTEGER NOT NULL, PRIMARY KEY (id)
    ) STRICT, WITHOUT ROWID`,
  );
  db.prepare(`INSERT INTO "${NEW_TABLE}" VALUES (?, ?, ?, ?)`).run(
    "pi",
    JSON.stringify({
      command: "/new",
      idleMinutes: 30,
      ownTools: true,
      autoApprove: false,
    }),
    1,
    1,
  );
  db.prepare("INSERT INTO chord_tables (name, definition) VALUES (?, ?)").run(
    NEW_TABLE,
    JSON.stringify({ table: NEW_TABLE, version: 1 }),
  );
  db.close();

  await assert.rejects(migrateStore(store, backup), /contain different rows/);

  const unchanged = new DatabaseSync(store, { readOnly: true });
  assert.equal(
    unchanged.prepare(`SELECT settings FROM "${OLD_TABLE}"`).get()?.settings,
    JSON.stringify({
      command: "",
      idleMinutes: 15,
      ownTools: false,
      autoApprove: true,
    }),
  );
  assert.equal(
    unchanged
      .prepare(
        'SELECT kind FROM "pi.things.store:pi.things.things" WHERE thing = ?',
      )
      .get("provider-1")?.kind,
    `${OLD}.models`,
  );
  unchanged.close();
});
