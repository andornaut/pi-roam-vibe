// The Mistral Vibe model provider kind. Data only: every facet imports it.
import {
  admin,
  bool,
  int,
  obj,
  opt,
  type Static,
  str,
  viewer,
} from "@earendil-works/pi-roam/v1";
import {
  ModelProvider,
  type ProviderTypeId,
} from "@earendil-works/pi-roam/v1/providers";

import { messages } from "./messages.ts";
import { vibePlugin } from "./plugin.ts";

/** The pi-ai provider id shared by the models this plugin defines. */
export const VIBE_PROVIDER = "vibe" as ProviderTypeId;

/** A full path of `vibe-acp`, or empty to look for it. */
const Command = str({ max: 4096 });
/** How many minutes an unused Vibe session stays open. */
export const MAX_IDLE_MINUTES = 24 * 60;
const IdleMinutes = int({ min: 1, max: MAX_IDLE_MINUTES });

/** What an Admin sets for the whole Pi. */
export const VibeSettings = obj({
  command: Command,
  idleMinutes: IdleMinutes,
  /** Vibe may use its own file and shell tools beside Pi Roam's. */
  ownTools: bool(),
  /** Vibe's requests to use its own tools are approved without asking; otherwise they are refused. */
  autoApprove: bool(),
});
export type VibeSettings = Static<typeof VibeSettings>;

/** A change of some settings; the others are kept. */
export const VibeSettingsChange = obj({
  command: opt(Command),
  idleMinutes: opt(IdleMinutes),
  ownTools: opt(bool()),
  autoApprove: opt(bool()),
});
export type VibeSettingsChange = Static<typeof VibeSettingsChange>;

export const DEFAULT_SETTINGS: VibeSettings = {
  command: "",
  idleMinutes: 15,
  ownTools: false,
  autoApprove: false,
};

/** Version 1: the provider without settings, kept so existing providers evolve. */
export const VibeModelsV1 = vibePlugin.thing("models", {
  implements: ModelProvider,
  version: 1,
  ticks: {},
  input: obj({}),
  seed: { name: "Mistral Vibe", input: {} },
});

/** The provider of the models `vibe-acp` offers. Only an Admin edits it: `command` names a program to run. */
export const VibeModels = VibeModelsV1.evolve(
  (e) =>
    e
      .addState("settings", VibeSettings)
      .addMethod("configure", VibeSettingsChange, VibeSettings)
      .addTick("edit", {
        label: messages.message("tickEdit"),
        gives: ["read", "settings", "configure"],
      })
      .addTick("readSettings", {
        label: messages.message("tickReadSettings"),
        gives: ["settings"],
      }),
  {
    for: { edit: "people" },
    atLeast: { edit: admin, readSettings: viewer },
    input: obj({}),
  },
);
