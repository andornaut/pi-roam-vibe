// A real Pi Roam session on a Vibe model, with a scripted `vibe-acp`: its tool call runs in Pi Roam.
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os, { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import {
  BACKGROUND_CONTEXT as context,
  idOf,
  type SessionId,
  sessionOf,
  ThingsList,
  until,
  uuidv7,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
  AgentConversation,
  AgentKind,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  owner as machineOwner,
  type PagePerson,
  type TestServer,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FAKE = join(
  ROOT,
  "node_modules/@juanbenjumea/pi-vibe-acp/tests/fake-agent.mjs",
);

/** Packages the plugin's build does not need, Pi Roam itself first. */
const UNBUNDLED =
  /node_modules\/(@earendil-works\/pi-roam|@?typescript|@?eslint|prettier|\.bin|jsdom|@rolldown|@esbuild)/;

// The checks container runs as a user without a passwd entry.
os.userInfo = (() => ({
  uid: 1,
  gid: 1,
  username: "check",
  homedir: tmpdir(),
  shell: null,
})) as never;
syncBuiltinESMExports();

let t: TestServer;
let owner: PagePerson;
let scratch: string;
let deadline: number;

beforeEach(async () => {
  deadline = Date.now() + 40_000;
  scratch = await mkdtemp(join(tmpdir(), "vibe-test-"));
  process.env.VIBE_ACP_BIN = process.execPath;
  process.env.PI_ROAM_VIBE_ARGS = JSON.stringify([
    FAKE,
    "--behavior",
    "mcp-tool",
    "--spawn-log",
    join(scratch, "spawns"),
  ]);
  process.env.VIBE_HOME = join(scratch, "home");
  t = await testServer({ plugins: [await staged()] }, context);
  owner = await machineOwner(t, context);
});

afterEach(async () => {
  await t?.close(context);
  await rm(scratch, { recursive: true, force: true });
});

/** A copy of the plugin with its two dependencies: a plugin folder may not hold Pi Roam's own plugins. */
async function staged(): Promise<string> {
  const to = join(scratch, "plugin");
  await cp(ROOT, to, {
    recursive: true,
    filter: (path) =>
      !/^(node_modules|test|tests|docs|\.git)(\/|$)/.test(
        path.slice(ROOT.length),
      ),
  });
  await cp(join(ROOT, "node_modules"), join(to, "node_modules"), {
    recursive: true,
    filter: (path) => !UNBUNDLED.test(path.slice(ROOT.length)),
  });
  return to;
}

/** Asks `read` every quarter second until it answers something. */
async function poll<T>(
  read: () => Promise<T | undefined>,
  what: string,
): Promise<T> {
  const answer = await read();
  if (answer !== undefined) {
    return answer;
  }
  if (Date.now() > deadline) {
    throw new Error(`Waited too long for ${what}`);
  }
  await delay(250);
  return poll(read, what);
}

async function start(): Promise<SessionId> {
  return t.host.root(async (ctx) => {
    const things = await ctx.get(Things, {});
    const pi = await things.pi({}, ctx);
    const models = withTicks(
      await ctx.get(SessionModels, { workspace: pi, agents: "new" }),
      "worker",
    )!;
    await until(models.complete, Boolean, within("the models", ctx));
    const row = await poll(
      async () =>
        (await models.list({}, ctx)).find((each) => each.models.length > 0),
      "the Vibe models",
    );
    assert.deepEqual(
      row.models.map(({ model }) => model),
      ["fake-one", "fake-two"],
    );
    const { workspace } = await makeWorkspace(
      things,
      SessionWorkspace,
      {
        workspace: pi,
        name: "Vibe",
        input: {
          model: {
            provider: row.provider,
            model: row.models[0]!.model,
            thinking: "off",
          },
        } as never,
        by: { kind: "person", person: owner.person },
      },
      ctx,
    );
    return sessionOf(workspace);
  }, context);
}

function textOf(entry: EntryRecord | undefined): string {
  const message = entry?.model?.[0];
  return message?.role === "assistant"
    ? message.content.map((p) => (p.type === "text" ? p.text : "")).join("")
    : "";
}

/** Sends `text` and answers the entries it led to, up to the final reply. */
async function say(session: SessionId, text: string): Promise<EntryRecord[]> {
  return (await t.client(owner, context)).root(async (ctx) => {
    const things = await ctx.get(ThingsList, {
      workspace: session,
      kind: AgentKind.name,
      from: "",
    } as never);
    const [row] = (
      await until(things.list, (l) => l.rows.length > 0, within("agent", ctx))
    ).rows;
    const agent = await ctx.get(AgentKind.contract, {
      workspace: session,
      thing: idOf(AgentKind, row!)!,
    } as never);
    const main = await until(
      agent.main,
      (k) => k !== null,
      within("main", ctx),
    );
    const feed = await ctx.get(AgentConversation, {
      session,
      conversation: main!,
    });
    const read = withTicks(feed, "read")!;
    const entries = async () =>
      (await read.entries({ limit: 50, order: "ascending" }, ctx))
        .items as EntryRecord[];
    const before = (await entries()).length;
    await withTicks(feed, "send")!.submit(
      { parts: [text], whenBusy: "steer", requestId: uuidv7() },
      ctx,
    );
    return poll(async () => {
      const now = (await entries()).slice(before);
      const message = now.at(-1)?.model?.[0];
      return message?.role === "assistant" &&
        !message.content.some((part) => part.type === "toolCall")
        ? now
        : undefined;
    }, "the reply");
  }, context);
}

/** The process ids of the agents started for conversations and for the catalog, oldest first. */
async function started(): Promise<number[]> {
  const lines = (await readFile(join(scratch, "spawns"), "utf8")).trim();
  return lines
    .split("\n")
    .map((line) => (JSON.parse(line) as { pid: number }).pid);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function gone(pids: readonly number[]): Promise<void> {
  await poll(
    async () => (pids.some(alive) ? undefined : true),
    "Vibe's processes to end",
  );
}

const RESULT = /^mcp-result:Script completed[^]*42$/;

it("runs the model's tool calls in Pi Roam and keeps one Vibe session across turns", async () => {
  const session = await start();
  const listed = await started();
  const first = await say(session, "first");
  assert.deepEqual(
    first.map(({ kind }) => kind).filter((kind) => kind !== "pi.system"),
    ["pi.harness.input", "pi.assistant", "pi.tool-result", "pi.assistant"],
  );
  assert.match(textOf(first.at(-1)), RESULT);
  assert.match(textOf((await say(session, "second")).at(-1)), RESULT);
  const conversation = (await started()).slice(listed.length);
  assert.equal(conversation.length, 1);
  assert.equal(alive(conversation[0]!), true);
  await t.close(context);
  await gone(await started());
});

it("continues a conversation after Pi Roam restarts", async () => {
  const session = await start();
  assert.match(textOf((await say(session, "first")).at(-1)), RESULT);
  const before = await started();
  // eslint-disable-next-line require-atomic-updates -- Cases run one at a time.
  t = await t.restart(context);
  await gone(before);
  assert.match(textOf((await say(session, "second")).at(-1)), RESULT);
  assert.ok((await started()).length > before.length);
});
