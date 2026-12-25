// Mistral Vibe on a session's worker: each conversation keeps one `vibe-acp` session. Unless the settings turn on
// Vibe's own tools, the model acts only through the session's tools, which Pi Roam runs and shows.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  BACKGROUND_CONTEXT,
  contribute,
  defineFacet,
  type Provider,
  reportError,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  againWhen,
  SessionHarness,
  thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { createVibeProvider } from "@juanbenjumea/pi-vibe-acp/provider";
import { VibeSessionPool } from "@juanbenjumea/pi-vibe-acp/session";

import { DEFAULT_SETTINGS, VibeModels, type VibeSettings } from "./contract.ts";
import { vibeCommand } from "./environment.ts";
import { vibePlugin } from "./plugin.ts";

/** The bridge-only profile allows only Pi Roam's tools, so later Vibe tools stay disabled too. */
const AGENT_PROFILE = `display_name = "Pi Bridge"
description = "Pi Roam's tools only"
enabled_tools = ["pi_*", "mcp_pi.*"]
`;

/**
 * Vibe's subagents and background processes stay off, also beside its own tools. With either, Vibe has a `wait` tool
 * that ends on new input, and Pi Roam delivers input only once the turn ends: each would wait for the other.
 */
const NO_WAIT = {
  VIBE_ENABLE_SUBAGENTS: "false",
  VIBE_ENABLE_BACKGROUND_PROCESSES: "false",
};

type Vibe = {
  readonly provider: Provider;
  configure(settings: VibeSettings): void;
  /** Ends every Vibe session, each running turn too unless `finishTurns`. */
  close(finishTurns: boolean): Promise<void>;
};

export default defineFacet((host) => {
  contribute(host, vibePlugin.id("sessions"), (part) => {
    const harness = part.registry(SessionHarness);
    const vibe = part.open(openVibe, async (opened) => {
      if (harness.value?.closing !== false) {
        await opened.close(false);
        return;
      }
      // The plugin is being replaced while the session goes on: a running turn finishes on this version. Not awaited,
      // because the new version starts only once this one is closed.
      opened.close(true).catch((error: unknown) => {
        reportError(
          "andornaut.pi-roam-vibe-acp: replaced Vibe sessions were not closed",
          error,
          BACKGROUND_CONTEXT,
        );
      });
    });
    part.contribute(ModelProviderCode, [
      { kind: VibeModels.name, load: async () => vibe.value.provider },
    ]);
    thingHarness(part, VibeModels, (things) => {
      const read = withTicks(things.at(-1)?.ref, "readSettings");
      if (read === undefined) {
        return {};
      }
      vibe.value.configure(read.settings.value);
      return { again: againWhen([read.settings], (value) => value) };
    });
  });
});

/** The worker's Vibe sessions start in an empty temporary folder. */
async function openVibe(): Promise<Vibe> {
  const folder = await mkdtemp(join(tmpdir(), "pi-roam-vibe-acp-"));
  try {
    await writeFile(join(folder, "pi-bridge.toml"), AGENT_PROFILE);
    const cwd = await mkdtemp(join(folder, "work-"));
    let settings = DEFAULT_SETTINGS;
    const pool = new VibeSessionPool({ idleReapMs: idleMs(settings) });
    const provider = createVibeProvider({
      pool,
      getCwd: () => cwd,
      getSettings: () => ({
        bridge: true,
        bridgeOnly: !settings.ownTools,
        permission:
          settings.ownTools && settings.autoApprove ? "approve" : "deny",
      }),
      agentDir: folder,
    });
    provider.setEnv({
      ...NO_WAIT,
      VIBE_ACP_BIN: vibeCommand(settings.command),
    });
    return {
      provider: provider as unknown as Provider,
      // Applies from each conversation's next request.
      configure: (next) => {
        settings = next;
        pool.setIdleReapMs(idleMs(next));
        provider.setEnv({
          ...NO_WAIT,
          VIBE_ACP_BIN: vibeCommand(next.command),
        });
      },
      close: async (finishTurns) => {
        await (finishTurns ? pool.drain() : pool.reset());
        await rm(folder, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

const idleMs = ({ idleMinutes }: VibeSettings) => idleMinutes * 60 * 1000;
