// The models `vibe-acp` offers, and the provider that offers them to agents.
import { tmpdir } from "node:os";
import { isAbsolute } from "node:path";

import {
  BACKGROUND_CONTEXT,
  type Context,
  epochOf,
  evolve,
  type FacetHost,
  invalid,
  json,
  method,
  type Model,
  nul,
  obj,
  type PiRoamPrincipal,
  reportError,
  str,
  unknown,
  type Writable,
} from "@earendil-works/pi-roam/v1";
import {
  DEFAULT_PROMPT_CACHE,
  ModelCatalog,
  ModelId,
  type ModelProviderInfo,
  ModelsRefreshedAt,
  PromptCache,
} from "@earendil-works/pi-roam/v1/providers";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import {
  AccountCatalog,
  CheckSchedule,
  modelDefinition,
  modelInfo,
  ModelRows,
  modelRows,
  setPromptCache,
  usableModels,
} from "@earendil-works/pi-roam/v1/server/providers";
import { discoverVibeModels } from "@juanbenjumea/pi-vibe-acp/models";

import {
  DEFAULT_SETTINGS,
  VIBE_PROVIDER,
  VibeModels,
  VibeSettings,
  VibeSettingsChange,
} from "./contract.ts";
import { isProgram, vibeCommand } from "./environment.ts";
import { messages } from "./messages.ts";
import { vibePlugin } from "./plugin.ts";

type ChatModel = Model<"vibe-acp">;

/** How long after a failure Vibe is asked again. */
const CATALOG_RETRY_MS = 60 * 1000;
/** Maximum time allowed for a catalog discovery attempt. */
const CATALOG_TIMEOUT_MS = 90 * 1000;

/** The settings, one row for the whole Pi. */
const Settings = vibePlugin.table("settings", {
  version: 1,
  columns: { id: str(), settings: json(VibeSettings, { version: 1 }) },
  key: ["id"],
});
const SETTINGS_ID = "pi";

/** The last list Vibe gave, one row. A start offers it at once, before Vibe answers. */
const Lists = vibePlugin.table("models-list", {
  version: 1,
  columns: { id: str(), entry: json(AccountCatalog, { version: 1 }) },
  key: ["id"],
});
const LIST_ID = "pi";

/** Version 1 of the offered catalog, before settings. */
const VibeModelsOfferedV1 = vibePlugin.local("models-offered", {
  version: 1,
  params: {},
  members: {
    rows: ModelRows,
    catalog: ModelCatalog,
    refreshedAt: ModelsRefreshedAt,
    definition: method(obj({ model: ModelId }), unknown()),
    refresh: method(obj({})),
  },
});

/** The offered catalog and the settings it is read with, one for the whole Pi. */
export const VibeModelsOffered = evolve(VibeModelsOfferedV1, (e) =>
  e
    .addState("settings", VibeSettings)
    .addMethod("configure", VibeSettingsChange, VibeSettings)
    .addMethod("remove", obj({}), nul()),
);

const PromptCacheValue = vibePlugin.thingValue(VibeModels, "prompt-cache", {
  version: 1,
  schema: PromptCache,
  empty: DEFAULT_PROMPT_CACHE,
});

type Listing = {
  readonly models: readonly ChatModel[];
  readonly catalog: ModelCatalog;
  readonly refreshedAt: ModelsRefreshedAt;
};

const INITIAL: Listing = {
  models: [],
  catalog: { kind: "listed" },
  refreshedAt: { kind: "never" },
};

/** Serves the catalog and the seeded model provider on `host`. */
export function serveVibeModels(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(VibeModelsOffered, (_params, self) => {
    const table = self.table(Settings);
    const settings = self.writable<VibeSettings>(DEFAULT_SETTINGS);
    const lists = self.table(Lists);
    const listing = self.writable<Listing>(INITIAL);
    const save = (entry: AccountCatalog, ctx: Context) =>
      self.tx(async (tx) => {
        tx.put(lists, { id: LIST_ID, entry });
        return null;
      }, ctx);
    const schedule = new CheckSchedule();
    schedule.dueAt(Number.POSITIVE_INFINITY);
    self.open(
      async (ctx) => {
        const [row, list] = await self.tx(
          async (tx) => [
            await tx.get(table, { id: SETTINGS_ID }),
            await tx.get(lists, { id: LIST_ID }),
          ],
          ctx,
        );
        settings.set(row?.settings ?? DEFAULT_SETTINGS);
        if (list !== undefined) {
          listing.set(listed(list.entry));
        }
        schedule.dueAt(0);
      },
      () => {},
    );
    self.onLive((ctx) =>
      schedule.run(async (context) => {
        const command = settings.value.command;
        try {
          await refresh(listing, save, command, false, context);
          if (settings.value.command === command) {
            schedule.dueAt(Number.POSITIVE_INFINITY);
          }
        } catch (error) {
          if (context.abortSignal?.aborted === true) {
            throw error;
          }
          if (settings.value.command === command) {
            schedule.dueIn(CATALOG_RETRY_MS);
          }
          reportError(
            "andornaut.pi-roam-vibe-acp: the model catalog was not refreshed",
            error,
            context,
          );
        }
      }, ctx),
    );
    return {
      rows: modelRows(
        self,
        self.derive([listing], ([state]) => state.models.map(modelInfo)),
      ),
      catalog: self.derive([listing], ([state]) => state.catalog),
      refreshedAt: self.derive([listing], ([state]) => state.refreshedAt),
      definition: async ({ model }) => {
        const found = listing.value.models.find(({ id }) => id === model);
        return found === undefined ? null : modelDefinition(found);
      },
      refresh: async () => {
        await refresh(
          listing,
          save,
          settings.value.command,
          true,
          BACKGROUND_CONTEXT,
        );
        return null;
      },
      settings: self.derive([settings], ([now]) => now),
      configure: async (change, ctx) => {
        const command = change.command?.trim();
        if (command !== undefined) {
          await checkCommand(command);
        }
        const before = settings.value.command;
        const next = await self.tx(async (tx) => {
          const row = await tx.get(table, { id: SETTINGS_ID });
          const now = row?.settings ?? DEFAULT_SETTINGS;
          const written: VibeSettings = {
            command: command ?? now.command,
            idleMinutes: change.idleMinutes ?? now.idleMinutes,
            ownTools: change.ownTools ?? now.ownTools,
            autoApprove: change.autoApprove ?? now.autoApprove,
          };
          tx.put(table, { id: SETTINGS_ID, settings: written });
          return written;
        }, ctx);
        settings.set(next);
        if (next.command !== before) {
          schedule.dueAt(0);
        }
        return next;
      },
      remove: async (_args, ctx) => {
        await self.tx(async (tx) => {
          tx.delete(table, { id: SETTINGS_ID });
          tx.delete(lists, { id: LIST_ID });
          return null;
        }, ctx);
        settings.set(DEFAULT_SETTINGS);
        return null;
      },
    };
  });

  serveVibeProvider(host);
}

/** Serves the seeded model provider on `host`. */
function serveVibeProvider(host: FacetHost<PiRoamPrincipal>): void {
  thingServer(host, VibeModels, {
    values: [PromptCacheValue],
    implement: ({ self, thing }) => {
      const offered = self.get(VibeModelsOffered, {});
      const promptCache = PromptCacheValue.at(self, thing);
      return {
        info: self.derive(
          [offered.catalog],
          ([catalog]): ModelProviderInfo => ({
            providerType: VIBE_PROVIDER,
            providerName: "Mistral Vibe",
            method: "api_key",
            status: "signedIn",
            catalog,
          }),
        ),
        models: self.list("models", offered.rows).value,
        // Vibe signs in for itself: Pi Roam passes only a placeholder API key.
        authorize: async () => ({
          auth: { apiKey: "external-process" },
          source: "Mistral Vibe",
        }),
        signInAgain: async () => {
          throw invalid(
            "args",
            "andornaut.pi-roam-vibe-acp: sign in with `vibe --setup`",
          );
        },
        modelsRefreshedAt: self.derive([offered.refreshedAt], ([at]) => at),
        refreshModels: (_args, ctx) => offered.refresh({}, ctx),
        promptCache: promptCache.value,
        setPromptCache: (change, ctx) =>
          setPromptCache(promptCache, change, ctx),
        commandPath: () =>
          self.derive([offered.settings], ([now]) => vibeCommand(now.command)),
        settings: () => offered.settings,
        configure: (change, ctx) => offered.configure(change, ctx),
      };
    },
    deleted: async (_thing, ctx) => {
      const offered = await ctx.get(VibeModelsOffered, {});
      await offered.remove({}, ctx);
    },
  });
}

/** Refuses a path that is not a full path of a program. Empty is allowed: the program is then looked for. */
async function checkCommand(command: string): Promise<void> {
  if (command === "") {
    return;
  }
  if (!isAbsolute(command)) {
    throw invalid(
      "args",
      "andornaut.pi-roam-vibe-acp: the path is not a full path",
      {
        message: messages.message("commandInvalid"),
      },
    );
  }
  if (!(await isProgram(command))) {
    throw invalid(
      "args",
      "andornaut.pi-roam-vibe-acp: the path is not a program",
      {
        message: messages.message("commandMissing"),
      },
    );
  }
}

/** A stored list as it is offered. */
function listed({ checkedAt, models }: AccountCatalog): Listing {
  return {
    // Checked by `usableModels` before they were stored.
    models: models as readonly ChatModel[],
    catalog: { kind: "listed" },
    refreshedAt: { kind: "refreshed", at: epochOf(checkedAt) },
  };
}

/** Asks `vibe-acp` for its models and saves them. A failure or an empty answer keeps the last list. */
async function refresh(
  listing: Writable<Listing>,
  save: (entry: AccountCatalog, context: Context) => Promise<unknown>,
  configured: string,
  fresh: boolean,
  context: Context,
): Promise<void> {
  const signals = [AbortSignal.timeout(CATALOG_TIMEOUT_MS)];
  if (context.abortSignal !== undefined) {
    signals.push(context.abortSignal);
  }
  try {
    const found = await discoverVibeModels({
      cwd: tmpdir(),
      command: vibeCommand(configured),
      env: { ...process.env },
      fresh,
      signal: AbortSignal.any(signals),
    });
    const models = usableModels(found, "Mistral Vibe's list");
    if (models.length === 0) {
      throw new Error("andornaut.pi-roam-vibe-acp: vibe-acp listed no models");
    }
    const entry: AccountCatalog = {
      models: models.map(modelDefinition),
      checkedAt: Date.now(),
    };
    await save(entry, context);
    listing.set(listed(entry));
  } catch (error) {
    if (listing.value.refreshedAt.kind === "never") {
      listing.set({
        ...listing.value,
        catalog: {
          kind: "failed",
          message: messages.message("catalogFailed"),
          details: error instanceof Error ? error.message : String(error),
        },
      });
    }
    throw error;
  }
}
