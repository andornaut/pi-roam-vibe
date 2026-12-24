// How the server and the session workers start `vibe-acp`.
import { constants, existsSync } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The path from Settings, else `VIBE_ACP_BIN`, else Vibe's usual install place, which a service's `PATH` often lacks,
 * else a `PATH` lookup.
 */
export function vibeCommand(
  configured = "",
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (configured !== "") {
    return configured;
  }
  if (env.VIBE_ACP_BIN) {
    return env.VIBE_ACP_BIN;
  }
  const installed = join(homedir(), ".local", "bin", "vibe-acp");
  return existsSync(installed) ? installed : "vibe-acp";
}

/** Whether `path` is a file this account may run. */
export async function isProgram(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Extra arguments of the command, as a JSON list. Tests start their fake agent with it. */
export function vibeArgs(
  env: NodeJS.ProcessEnv = process.env,
): string[] | undefined {
  return env.PI_ROAM_VIBE_ACP_ARGS === undefined
    ? undefined
    : (JSON.parse(env.PI_ROAM_VIBE_ACP_ARGS) as string[]);
}
