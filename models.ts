// The models `vibe-acp` offers, and the provider that offers them to agents.
import { tmpdir } from "node:os";

import {
  BACKGROUND_CONTEXT,
  type Context,
  epochOf,
  type FacetHost,
  invalid,
  method,
  type Model,
  obj,
  type PiRoamPrincipal,
  reportError,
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
  CheckSchedule,
  modelDefinition,
  modelInfo,
  ModelRows,
  modelRows,
  setPromptCache,
} from "@earendil-works/pi-roam/v1/server/providers";
import { discoverVibeModels } from "@juanbenjumea/pi-vibe-acp/models";

import { VIBE_PROVIDER, VibeModels } from "./contract.ts";
import { vibeArgs, vibeCommand } from "./environment.ts";
import { messages } from "./messages.ts";
import { vibePlugin } from "./plugin.ts";

type ChatModel = Model<"vibe-acp">;

/** How long after a failure Vibe is asked again. */
const CATALOG_RETRY_MS = 60 * 1000;
/** Vibe's start can take half a minute on a slow network. */
const CATALOG_TIMEOUT_MS = 90 * 1000;

/** The offered catalog, one for the whole Pi. */
export const VibeModelsOffered = vibePlugin.local("models-offered", {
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
    const listing = self.writable<Listing>(INITIAL);
    const schedule = new CheckSchedule();
    schedule.dueAt(0);
    self.onLive((ctx) =>
      schedule.run(async (context) => {
        try {
          await refresh(listing, false, context);
          schedule.dueAt(Number.POSITIVE_INFINITY);
        } catch (error) {
          if (context.abortSignal?.aborted === true) {
            throw error;
          }
          schedule.dueIn(CATALOG_RETRY_MS);
          reportError(
            "andornaut.vibe: the model catalog was not refreshed",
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
        await refresh(listing, true, BACKGROUND_CONTEXT);
        return null;
      },
    };
  });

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
        // Vibe signs in for itself: no key passes through Pi Roam.
        authorize: async () => ({
          auth: { apiKey: "external-process" },
          source: "Mistral Vibe",
        }),
        signInAgain: async () => {
          throw invalid("args", "andornaut.vibe: sign in with `vibe --setup`");
        },
        modelsRefreshedAt: self.derive([offered.refreshedAt], ([at]) => at),
        refreshModels: (_args, ctx) => offered.refresh({}, ctx),
        promptCache: promptCache.value,
        setPromptCache: (change, ctx) =>
          setPromptCache(promptCache, change, ctx),
      };
    },
  });
}

/** Asks `vibe-acp` for its models. A failure keeps the last list. */
async function refresh(
  listing: Writable<Listing>,
  fresh: boolean,
  context: Context,
): Promise<void> {
  const signals = [AbortSignal.timeout(CATALOG_TIMEOUT_MS)];
  if (context.abortSignal !== undefined) {
    signals.push(context.abortSignal);
  }
  const args = vibeArgs();
  try {
    const models = await discoverVibeModels({
      cwd: tmpdir(),
      command: vibeCommand(),
      env: { ...process.env },
      fresh,
      signal: AbortSignal.any(signals),
      ...(args === undefined ? {} : { args }),
    });
    listing.set({
      models: models as unknown as readonly ChatModel[],
      catalog: { kind: "listed" },
      refreshedAt: { kind: "refreshed", at: epochOf(Date.now()) },
    });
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
