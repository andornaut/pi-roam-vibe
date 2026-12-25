// The provider's Settings part as Plugin settings finds it: registered in ThingPages, drawn by ThingPart, with
// the access of the person who reads it.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";

import {
  BACKGROUND_CONTEXT as context,
  PI_WORKSPACE,
} from "@earendil-works/pi-roam/v1";
import { DEFAULT_PROMPT_CACHE } from "@earendil-works/pi-roam/v1/providers";
import { ModelRows } from "@earendil-works/pi-roam/v1/server/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
  type PageStandIns,
  pageStandIns,
  standIn,
  standInRows,
  standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import {
  ThingPart,
  useRegistry,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { ThingPages } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";

import {
  DEFAULT_SETTINGS,
  VIBE_PROVIDER,
  VibeModels,
  type VibeSettings,
} from "../contract.ts";
import { vibePlugin } from "../plugin.ts";
import web from "../web.tsx";

const provider = ids.thing("vibe", VibeModels);

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** Draws the Settings part of each thing whose kind registered one, as Plugin settings does. */
function Discovered({ readOnly }: { readonly readOnly: boolean }) {
  const pages = useRegistry(ThingPages);
  const listed = useThings(PI_WORKSPACE, { from: "here" });
  if (pages === undefined || listed.kind !== "ready") {
    return null;
  }
  return listed.rows
    .filter(({ kind }) => pages.get(kind)?.value.settings !== undefined)
    .map(({ thing }) => (
      <ThingPart
        key={thing}
        part="Settings"
        readOnly={readOnly}
        thing={thing}
        workspace={PI_WORKSPACE}
      />
    ));
}

async function opened(
  role: "admin" | "viewer",
  ticks: readonly string[],
  readOnly = false,
) {
  const settings = standInValue<VibeSettings>(DEFAULT_SETTINGS);
  const models = standInRows("models", ModelRows, []);
  page = await pageStandIns(
    {
      builtIns: ["things"],
      tree: {
        workspace: PI_WORKSPACE,
        kind: ids.kind("pi.things.pi"),
        name: "Root",
        role,
        things: [
          {
            thing: provider,
            kind: VibeModels.name,
            name: "Mistral Vibe",
            ticks,
          },
        ],
      },
      kinds: [VibeModels],
      facets: [{ name: vibePlugin.name, facet: web }],
      serve: [
        models,
        standIn(VibeModels, ({ answer, self }) => ({
          info: self.derive([settings.watch(self)], () => ({
            providerType: VIBE_PROVIDER,
            providerName: "Mistral Vibe",
            method: "api_key" as const,
            status: "signedIn" as const,
            catalog: { kind: "listed" as const },
          })),
          models: models.list(self, "models").value,
          modelsRefreshedAt: self.derive([settings.watch(self)], () => ({
            kind: "never" as const,
          })),
          commandPath: () =>
            self.derive([settings.watch(self)], ([now]) => now.command),
          promptCache: self.derive(
            [settings.watch(self)],
            () => DEFAULT_PROMPT_CACHE,
          ),
          settings: () => settings.watch(self),
          configure: async (change) => {
            settings.set({ ...settings.value, ...change });
            return settings.value;
          },
          authorize: (args, ctx) => answer("authorize", args, ctx),
          signInAgain: (args, ctx) => answer("signInAgain", args, ctx),
          refreshModels: (args, ctx) => answer("refreshModels", args, ctx),
          setPromptCache: (args, ctx) => answer("setPromptCache", args, ctx),
        })),
      ],
    },
    context,
  );
  page.render(<Discovered readOnly={readOnly} />);
  await page.screen.findByText("Auto approval");
  return { on: page, settings };
}

it("is discovered, and an Admin's change goes through the provider", async () => {
  const { on, settings } = await opened("admin", ["read", "manage", "edit"]);
  await on.user.click(on.screen.getByRole("switch", { name: /Auto approval/ }));
  await waitFor(() => assert.equal(settings.value.autoApprove, true));
  assert.deepEqual(
    on.log.calls
      .filter(({ method }) => method === "configure")
      .map(({ args }) => args),
    [{ autoApprove: true }],
  );
  assert.equal(on.screen.queryAllByRole("textbox").length, 2);
  assert.deepEqual(on.errors, []);
});

it("offers a kept provider no edit or manage control", async () => {
  const { on } = await opened("admin", ["read", "manage", "edit"]);
  on.behavior.setKept(provider, {
    keeper: vibePlugin.name,
    layer: "pi",
    file: "vibe.json",
  });
  await waitFor(() => {
    assert.equal(on.screen.queryAllByRole("textbox").length, 0);
    assert.equal(on.screen.queryAllByRole("button").length, 0);
    assert.deepEqual(
      on.screen
        .queryAllByRole("switch")
        .filter(
          (control) => !control.matches(":disabled, [aria-disabled=true]"),
        ),
      [],
    );
  });
  assert.deepEqual(on.errors, []);
});

const READERS = [
  {
    name: "offers a Viewer no control",
    role: "viewer",
    ticks: ["read", "readSettings"],
    readOnly: false,
  },
  {
    name: "offers an Admin no control where the part is read-only",
    role: "admin",
    ticks: ["read", "manage", "edit"],
    readOnly: true,
  },
] as const;

for (const { name, readOnly, role, ticks } of READERS) {
  it(name, async () => {
    const { on } = await opened(role, ticks, readOnly);
    assert.equal(on.screen.queryAllByRole("textbox").length, 0);
    assert.equal(on.screen.queryAllByRole("button").length, 0);
    assert.deepEqual(
      on.screen
        .queryAllByRole("switch")
        .filter(
          (control) => !control.matches(":disabled, [aria-disabled=true]"),
        ),
      [],
    );
    assert.deepEqual(on.errors, []);
  });
}
