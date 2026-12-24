import assert from "node:assert/strict";
import { it } from "node:test";

import { VibeModels } from "../contract.ts";
import { messages } from "../messages.ts";

it("uses the pi-roam-vibe-acp plugin and provider names", () => {
  assert.equal(VibeModels.name, "andornaut.pi-roam-vibe-acp.models");
  assert.deepEqual(messages.message("modelsTitle"), {
    namespace: "andornaut.pi-roam-vibe-acp",
    key: "modelsTitle",
    params: [],
  });
});
