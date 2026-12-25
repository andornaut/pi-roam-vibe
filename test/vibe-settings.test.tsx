// The Settings form on Pi Roam's page stand-ins: switches, saved fields, refused values and read-only display.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";

import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
  type PageStandIns,
  pageStandIns,
} from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import type { ComponentProps } from "react";

import { DEFAULT_SETTINGS, type VibeSettingsChange } from "../contract.ts";
import { VibeOptions } from "../vibe-settings.tsx";

let page: PageStandIns;
let sent: VibeSettingsChange[];

beforeEach(async () => {
  sent = [];
  page = await pageStandIns(
    {
      tree: {
        workspace: ids.workspace("pi"),
        kind: ids.kind("pi.things.pi"),
        name: "Root",
        things: [],
      },
      builtIns: ["things"],
      facets: [],
    },
    context,
  );
});
afterEach(() => page.close(context));

const edit = {
  configure: async (change: VibeSettingsChange) => {
    sent.push(change);
    return { ...DEFAULT_SETTINGS, ...change };
  },
} as unknown as ComponentProps<typeof VibeOptions>["edit"];
const COMMAND_PATH = "/opt/vibe-acp";

it("turns on auto approval and says when it has no effect", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={edit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  await page.screen.findByText(/No effect while Vibe's own tools are off/);
  await page.user.click(
    page.screen.getByRole("switch", { name: /Auto approval/ }),
  );
  await waitFor(() => assert.deepEqual(sent, [{ autoApprove: true }]));
  assert.deepEqual(page.errors, []);
});

it("shows the effective command path as a placeholder without saving it", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={edit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const command = await page.screen.findByLabelText("vibe-acp path");
  assert.equal(command.getAttribute("placeholder"), COMMAND_PATH);
  assert.equal((command as HTMLInputElement).value, "");
  assert.deepEqual(sent, []);
  assert.deepEqual(page.errors, []);
});

it("saves a valid path and idle time, and holds back wrong ones", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={edit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const command = await page.screen.findByLabelText("vibe-acp path");
  await page.user.type(command, "vibe-acp{Enter}");
  await page.screen.findByText(/Enter a full path/);
  await page.user.clear(command);
  await page.user.type(command, "/opt/vibe-acp{Enter}");
  await waitFor(() => assert.deepEqual(sent, [{ command: "/opt/vibe-acp" }]));

  const idle = page.screen.getByLabelText(
    "Close unused sessions after (minutes)",
  );
  await page.user.clear(idle);
  await page.user.type(idle, "0{Enter}");
  await page.screen.findByText(/whole number from 1 to 1440/);
  await page.user.clear(idle);
  await page.user.type(idle, "30{Enter}");
  await waitFor(() => assert.deepEqual(sent.at(-1), { idleMinutes: 30 }));
  assert.equal(sent.length, 2);
  assert.deepEqual(page.errors, []);
});

it("shows the settings without fields to a person who may not edit them", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={undefined}
      settings={DEFAULT_SETTINGS}
    />,
  );
  await page.screen.findByText("Auto approval");
  assert.equal(page.screen.queryAllByRole("textbox").length, 0);
  assert.deepEqual(page.errors, []);
});
