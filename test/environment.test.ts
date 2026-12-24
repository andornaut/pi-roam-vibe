import assert from "node:assert/strict";
import { it } from "node:test";

import { vibeArgs, vibeCommand } from "../environment.ts";

it("starts the command the environment names", () => {
  assert.equal(
    vibeCommand("", { VIBE_ACP_BIN: "/opt/vibe-acp" }),
    "/opt/vibe-acp",
  );
  assert.match(vibeCommand("", {}), /vibe-acp$/);
});

it("prefers the path from Settings", () => {
  assert.equal(
    vibeCommand("/srv/vibe-acp", { VIBE_ACP_BIN: "/opt/vibe-acp" }),
    "/srv/vibe-acp",
  );
});

it("reads extra arguments only when they are set", () => {
  assert.equal(vibeArgs({}), undefined);
  assert.deepEqual(vibeArgs({ PI_ROAM_VIBE_ACP_ARGS: '["a"]' }), ["a"]);
});
