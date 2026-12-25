// How the server and the session workers start `vibe-acp`.
import { accessSync, constants, lstatSync, statSync } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** The path from Settings, else an executable regular file in Vibe's usual install place, else a PATH lookup. */
export function vibeCommand(configured = ""): string {
  if (configured !== "") {
    return configured;
  }
  const installed = join(homedir(), ".local", "bin", "vibe-acp");
  if (lstatSync(installed, { throwIfNoEntry: false }) === undefined) {
    return "vibe-acp";
  }
  if (!isProgramSync(installed)) {
    throw new Error(
      `andornaut.pi-roam-vibe-acp: ${installed} is not an executable regular file`,
    );
  }
  return installed;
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

/** Whether `path` is a file this account may run, checked synchronously. */
function isProgramSync(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
