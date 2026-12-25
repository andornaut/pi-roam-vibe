import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os, { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";

import { vibeCommand } from "../environment.ts";

const originalHomedir = os.homedir;
let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "vibe-environment-"));
  os.homedir = () => home;
  syncBuiltinESMExports();
});

afterEach(async () => {
  os.homedir = originalHomedir;
  syncBuiltinESMExports();
  await rm(home, { recursive: true, force: true });
});

function fallback(): string {
  return join(home, ".local", "bin", "vibe-acp");
}

async function writeFallback(mode: number): Promise<string> {
  const path = fallback();
  await mkdir(join(home, ".local", "bin"), { recursive: true });
  await writeFile(path, "", { mode });
  return path;
}

it("prefers the path from Settings", () => {
  assert.equal(vibeCommand("/srv/vibe-acp"), "/srv/vibe-acp");
});

it("uses PATH when the fallback is absent", () => {
  assert.equal(vibeCommand(""), "vibe-acp");
});

it("uses an executable fallback when Settings is blank", async () => {
  const path = await writeFallback(0o755);
  assert.equal(vibeCommand(""), path);
});

it("rejects a fallback that is not an executable regular file", async () => {
  const path = await writeFallback(0o644);
  const message = `andornaut.pi-roam-vibe-acp: ${path} is not an executable regular file`;
  assert.throws(() => vibeCommand(""), { message });
  await rm(path);
  await mkdir(path);
  assert.throws(() => vibeCommand(""), { message });
  await rm(path, { recursive: true });
  await symlink(join(home, "missing"), path);
  assert.throws(() => vibeCommand(""), { message });
});
