// Mistral Vibe on a session's worker: each conversation keeps one `vibe-acp` session. Vibe's own tools are off, so the
// model acts only through the session's tools, which Pi Roam runs, approves and shows.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  contribute,
  defineFacet,
  type Provider,
} from "@earendil-works/pi-roam/v1";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { createVibeProvider } from "@juanbenjumea/pi-vibe-acp/provider";
import { VibeSessionPool } from "@juanbenjumea/pi-vibe-acp/session";

import { VibeModels } from "./contract.ts";
import { vibeArgs, vibeCommand } from "./environment.ts";
import { vibePlugin } from "./plugin.ts";

/** Allows the session's bridged tools only, so Vibe's own tools stay off, also ones a later Vibe adds. */
const AGENT_PROFILE = `display_name = "Pi Bridge"
description = "Pi Roam's tools only"
enabled_tools = ["pi_*", "mcp_pi.*"]
`;

type Vibe = { readonly provider: Provider; close(): Promise<void> };

export default defineFacet((host, self) => {
  thingHarness(self, VibeModels);
  contribute(host, vibePlugin.id("sessions"), (part) => {
    const vibe = part.open(openVibe, (opened) => opened.close());
    part.contribute(ModelProviderCode, [
      { kind: VibeModels.name, load: async () => vibe.value.provider },
    ]);
  });
});

/** The worker's Vibe sessions. They run in an empty folder: the prompt already holds the project's instructions. */
async function openVibe(): Promise<Vibe> {
  const folder = await mkdtemp(join(tmpdir(), "pi-roam-vibe-"));
  await writeFile(join(folder, "pi-bridge.toml"), AGENT_PROFILE);
  const cwd = await mkdtemp(join(folder, "work-"));
  const pool = new VibeSessionPool();
  const args = vibeArgs();
  const provider = createVibeProvider({
    pool,
    getCwd: () => cwd,
    getSettings: () => ({ bridge: true, bridgeOnly: true, permission: "deny" }),
    agentDir: folder,
    ...(args === undefined ? {} : { args }),
  });
  provider.setEnv({ VIBE_ACP_BIN: vibeCommand() });
  return {
    provider: provider as unknown as Provider,
    close: async () => {
      await pool.reset();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
