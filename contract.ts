// The Mistral Vibe model provider kind. Data only: every facet imports it.
import { obj } from "@earendil-works/pi-roam/v1";
import {
  ModelProvider,
  type ProviderTypeId,
} from "@earendil-works/pi-roam/v1/providers";

import { vibePlugin } from "./plugin.ts";

/** The pi-ai provider id shared by the models this plugin defines. */
export const VIBE_PROVIDER = "vibe" as ProviderTypeId;

/** The provider of the models `vibe-acp` offers. */
export const VibeModels = vibePlugin.thing("models", {
  implements: ModelProvider,
  version: 1,
  ticks: {},
  input: obj({}),
  seed: { name: "Mistral Vibe", input: {} },
});
