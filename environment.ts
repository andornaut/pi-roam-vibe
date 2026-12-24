// How the server and the session workers start `vibe-acp`.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** `VIBE_ACP_BIN`, else Vibe's usual install place, which a service's `PATH` often lacks, else a `PATH` lookup. */
export function vibeCommand(env: NodeJS.ProcessEnv = process.env): string {
  if (env.VIBE_ACP_BIN) {
    return env.VIBE_ACP_BIN;
  }
  const installed = join(homedir(), ".local", "bin", "vibe-acp");
  return existsSync(installed) ? installed : "vibe-acp";
}

/** Extra arguments of the command, as a JSON list. Tests start their fake agent with it. */
export function vibeArgs(
  env: NodeJS.ProcessEnv = process.env,
): string[] | undefined {
  return env.PI_ROAM_VIBE_ARGS === undefined
    ? undefined
    : (JSON.parse(env.PI_ROAM_VIBE_ARGS) as string[]);
}
