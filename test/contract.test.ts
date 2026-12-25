import assert from "node:assert/strict";
import { it } from "node:test";

import { VibeModels } from "../contract.ts";
import { messages } from "../messages.ts";

it("uses the vibe-acp plugin and provider names", () => {
  assert.equal(VibeModels.name, "andornaut.vibe-acp.models");
  assert.deepEqual(messages.message("modelsTitle"), {
    namespace: "andornaut.vibe-acp",
    key: "modelsTitle",
    params: [],
  });
});
