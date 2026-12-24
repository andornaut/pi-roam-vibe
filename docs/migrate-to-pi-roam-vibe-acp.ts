// One-time migration from the previous plugin identity. Run with Node.js 26:
// node docs/migrate-to-pi-roam-vibe-acp.ts --backup BACKUP.sqlite STORE.sqlite
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const OLD = "andornaut.vibe";
const NEW = "andornaut.pi-roam-vibe-acp";

type Row = Record<string, unknown>;

const quote = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const rows = (db: DatabaseSync, sql: string, ...params: string[]): Row[] =>
  db.prepare(sql).all(...params) as Row[];
const row = (
  db: DatabaseSync,
  sql: string,
  ...params: string[]
): Row | undefined => db.prepare(sql).get(...params) as Row | undefined;
const replace = (value: string): string => value.replaceAll(OLD, NEW);
const like = (value: string): string => `%${value}%`;

/** Backs up and migrates one server store. Existing backups and conflicting new data are refused. */
export async function migrateStore(
  databasePath: string,
  backupPath: string,
): Promise<{ tables: number; providers: number; documents: number }> {
  const database = resolve(databasePath);
  const backupFile = resolve(backupPath);
  if (database === backupFile) {
    throw new Error("the backup must be a different file from the store");
  }
  if (existsSync(backupFile)) {
    throw new Error(`backup already exists: ${backupFile}`);
  }
  if (!existsSync(database)) {
    throw new Error(`store does not exist: ${database}`);
  }

  const db = new DatabaseSync(database);
  try {
    await backup(db, backupFile);
    db.exec("PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;");
    try {
      const pending = row(
        db,
        "SELECT seq FROM chord_outbox WHERE writes LIKE ? LIMIT 1",
        like(OLD),
      );
      if (pending !== undefined) {
        throw new Error(
          "the store has pending writes for the old plugin; stop Pi and quiesce it first",
        );
      }

      const oldProvider = row(
        db,
        'SELECT thing FROM "pi.things.store:pi.things.things" WHERE kind LIKE ? LIMIT 1',
        `${OLD}.%`,
      );
      const newProvider = row(
        db,
        'SELECT thing FROM "pi.things.store:pi.things.things" WHERE kind LIKE ? LIMIT 1',
        `${NEW}.%`,
      );
      if (oldProvider !== undefined && newProvider !== undefined) {
        throw new Error(
          "old and new provider things both exist; migrate before installing the new plugin",
        );
      }

      const oldTables = rows(
        db,
        "SELECT name, definition FROM chord_tables WHERE name LIKE ? ORDER BY name",
        like(OLD),
      );
      for (const oldTable of oldTables) {
        const oldName = oldTable.name as string;
        const newName = replace(oldName);
        const oldSql = row(
          db,
          "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
          oldName,
        )?.sql as string | undefined;
        if (oldSql === undefined) {
          throw new Error(`chord table is missing its SQL table: ${oldName}`);
        }
        const newSql = row(
          db,
          "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
          newName,
        )?.sql as string | undefined;
        if (newSql === undefined) {
          db.exec(oldSql.replaceAll(OLD, NEW));
          db.exec(
            `INSERT OR REPLACE INTO ${quote(newName)} SELECT * FROM ${quote(oldName)}`,
          );
        } else {
          const oldColumns = rows(db, `PRAGMA table_info(${quote(oldName)})`);
          const newColumns = rows(db, `PRAGMA table_info(${quote(newName)})`);
          if (JSON.stringify(oldColumns) !== JSON.stringify(newColumns)) {
            throw new Error(`old and new table schemas differ: ${oldName}`);
          }
          const oldOnly = row(
            db,
            `SELECT * FROM ${quote(oldName)} EXCEPT SELECT * FROM ${quote(newName)} LIMIT 1`,
          );
          const newOnly = row(
            db,
            `SELECT * FROM ${quote(newName)} EXCEPT SELECT * FROM ${quote(oldName)} LIMIT 1`,
          );
          if (oldOnly !== undefined && newOnly !== undefined) {
            throw new Error(
              `old and new tables contain different rows: ${oldName}`,
            );
          }
          if (oldOnly !== undefined) {
            db.exec(
              `INSERT OR REPLACE INTO ${quote(newName)} SELECT * FROM ${quote(oldName)}`,
            );
          }
        }

        const oldDefinition = oldTable.definition as string;
        const expectedDefinition = replace(oldDefinition);
        const newDefinition = row(
          db,
          "SELECT definition FROM chord_tables WHERE name = ?",
          newName,
        )?.definition;
        if (
          newDefinition !== undefined &&
          newDefinition !== expectedDefinition
        ) {
          throw new Error(`old and new chord definitions differ: ${oldName}`);
        }
        if (newDefinition === undefined) {
          db.prepare(
            "INSERT INTO chord_tables (name, definition) VALUES (?, ?)",
          ).run(newName, expectedDefinition);
        }
        db.exec(`DROP TABLE ${quote(oldName)}`);
        db.prepare("DELETE FROM chord_tables WHERE name = ?").run(oldName);
      }

      const oldKinds = rows(
        db,
        'SELECT kind, version, fingerprint, ticks FROM "pi.things.store:pi.things.kind-forms" WHERE kind LIKE ?',
        `${OLD}.%`,
      );
      for (const oldKind of oldKinds) {
        const newKind = replace(oldKind.kind as string);
        const existing = row(
          db,
          'SELECT version, fingerprint, ticks FROM "pi.things.store:pi.things.kind-forms" WHERE kind = ?',
          newKind,
        );
        if (existing !== undefined) {
          for (const column of ["version", "fingerprint", "ticks"]) {
            if (existing[column] !== oldKind[column]) {
              throw new Error(`old and new kind forms differ: ${oldKind.kind}`);
            }
          }
          db.prepare(
            'DELETE FROM "pi.things.store:pi.things.kind-forms" WHERE kind = ?',
          ).run(oldKind.kind as string);
        } else {
          db.prepare(
            'UPDATE "pi.things.store:pi.things.kind-forms" SET kind = ? WHERE kind = ?',
          ).run(newKind, oldKind.kind as string);
        }
      }

      const providers = db
        .prepare(
          'UPDATE "pi.things.store:pi.things.things" SET ' +
            "kind = REPLACE(kind, ?, ?), madeBy = REPLACE(madeBy, ?, ?), " +
            "madeByKey = REPLACE(madeByKey, ?, ?) " +
            "WHERE kind LIKE ? OR madeBy LIKE ? OR madeByKey LIKE ?",
        )
        .run(
          OLD,
          NEW,
          OLD,
          NEW,
          OLD,
          NEW,
          `${OLD}.%`,
          like(OLD),
          like(OLD),
        ).changes;
      db.prepare(
        'UPDATE "pi.things.store:pi.things.places" SET kind = REPLACE(kind, ?, ?) WHERE kind LIKE ?',
      ).run(OLD, NEW, `${OLD}.%`);
      const documents = db
        .prepare(
          "UPDATE chord_documents SET owner = REPLACE(owner, ?, ?), " +
            "kind = REPLACE(kind, ?, ?), meta = REPLACE(meta, ?, ?) " +
            "WHERE owner LIKE ? OR kind LIKE ? OR meta LIKE ?",
        )
        .run(
          OLD,
          NEW,
          OLD,
          NEW,
          OLD,
          NEW,
          like(OLD),
          like(OLD),
          like(OLD),
        ).changes;

      const remaining = row(
        db,
        "SELECT name FROM chord_tables WHERE name LIKE ? LIMIT 1",
        like(OLD),
      );
      if (remaining !== undefined) {
        throw new Error(`an old chord table remains: ${remaining.name}`);
      }
      const integrity = row(db, "PRAGMA integrity_check")?.integrity_check;
      if (integrity !== "ok") {
        throw new Error(`store integrity check failed: ${String(integrity)}`);
      }
      db.exec("COMMIT;");
      return {
        tables: oldTables.length,
        providers: Number(providers),
        documents: Number(documents),
      };
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  } finally {
    db.close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 3 || args[0] !== "--backup") {
    throw new Error(
      "usage: node docs/migrate-to-pi-roam-vibe-acp.ts --backup BACKUP.sqlite STORE.sqlite",
    );
  }
  const result = await migrateStore(args[2]!, args[1]!);
  console.log(
    JSON.stringify({
      status: "migrated",
      backup: resolve(args[1]!),
      ...result,
    }),
  );
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  await main();
}
