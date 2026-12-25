// The Settings form on Pi Roam's page stand-ins: switches, blur-saved fields, refused values and read-only display.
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

import {
  DEFAULT_SETTINGS,
  type VibeSettings,
  type VibeSettingsChange,
} from "../contract.ts";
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

type Edit = ComponentProps<typeof VibeOptions>["edit"];

const edit = {
  configure: async (change: VibeSettingsChange) => {
    sent.push(change);
    return { ...DEFAULT_SETTINGS, ...change };
  },
} as unknown as Edit;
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
  await page.user.click(command);
  await page.user.tab();
  assert.deepEqual(sent, []);
  assert.deepEqual(page.errors, []);
});

it("groups the text fields by their legend and has no Save buttons", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={edit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const command = await page.screen.findByLabelText("vibe-acp path");
  const idle = page.screen.getByLabelText(
    "Close unused sessions after (minutes)",
  );
  const group = page.screen.getByRole("group", { name: "Session" });
  assert.ok(group.contains(command));
  assert.ok(group.contains(idle));
  assert.equal(page.screen.queryByRole("button", { name: /Save/ }), null);
  assert.deepEqual(page.errors, []);
});

it("saves a valid path and idle time on blur, and holds back wrong ones", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={edit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const command = await page.screen.findByLabelText("vibe-acp path");
  await page.user.type(command, "vibe-acp");
  await page.user.tab();
  await page.screen.findByText(/Enter a full path/);
  assert.deepEqual(sent, []);
  await page.user.clear(command);
  await page.user.type(command, "/opt/vibe-acp{Enter}");
  assert.deepEqual(sent, []);
  await page.user.tab();
  await waitFor(() => assert.deepEqual(sent, [{ command: "/opt/vibe-acp" }]));

  const idle = page.screen.getByLabelText(
    "Close unused sessions after (minutes)",
  );
  await page.user.clear(idle);
  await page.user.type(idle, "0");
  await page.user.tab();
  await page.screen.findByText(/whole number from 1 to 1440/);
  assert.equal(sent.length, 1);
  await page.user.clear(idle);
  await page.user.type(idle, "30{Enter}");
  assert.equal(sent.length, 1);
  await page.user.tab();
  await waitFor(() => assert.deepEqual(sent.at(-1), { idleMinutes: 30 }));
  assert.equal(sent.length, 2);
  assert.deepEqual(page.errors, []);
});

it("writes nothing when a draft returns to its saved value", async () => {
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={edit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const idle = await page.screen.findByLabelText(
    "Close unused sessions after (minutes)",
  );
  await page.user.clear(idle);
  await page.user.type(idle, String(DEFAULT_SETTINGS.idleMinutes));
  await page.user.tab();
  assert.deepEqual(sent, []);
  assert.deepEqual(page.errors, []);
});

it("keeps a failed draft available to retry on the next blur", async () => {
  const flakyEdit = {
    configure: async (change: VibeSettingsChange) => {
      sent.push(change);
      if (sent.length === 1) {
        throw new Error("command refused");
      }
      return { ...DEFAULT_SETTINGS, ...change };
    },
  } as unknown as Edit;
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={flakyEdit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const command = await page.screen.findByLabelText("vibe-acp path");
  await page.user.type(command, "/opt/vibe-acp");
  await page.user.tab();
  await page.screen.findByText(/command refused/);
  assert.equal((command as HTMLInputElement).value, "/opt/vibe-acp");
  assert.deepEqual(sent, [{ command: "/opt/vibe-acp" }]);

  await page.user.click(command);
  await page.user.tab();
  await waitFor(() =>
    assert.deepEqual(sent, [
      { command: "/opt/vibe-acp" },
      { command: "/opt/vibe-acp" },
    ]),
  );
  assert.deepEqual(page.errors, []);
});

it("keeps a pending field editable and preserves its newer draft", async () => {
  const first = Promise.withResolvers<VibeSettings>();
  const pendingEdit = {
    configure: async (change: VibeSettingsChange) => {
      sent.push(change);
      if (sent.length === 1) {
        return first.promise;
      }
      return { ...DEFAULT_SETTINGS, ...change };
    },
  } as unknown as Edit;
  const saved = {
    ...DEFAULT_SETTINGS,
    command: "/opt/one",
    idleMinutes: 30,
  };
  page.render(
    <VibeOptions
      commandPath={COMMAND_PATH}
      edit={pendingEdit}
      settings={DEFAULT_SETTINGS}
    />,
  );
  const command = await page.screen.findByLabelText("vibe-acp path");
  const idle = page.screen.getByLabelText(
    "Close unused sessions after (minutes)",
  );
  try {
    await page.user.type(command, "/opt/one");
    await page.user.tab();
    await waitFor(() => assert.deepEqual(sent, [{ command: "/opt/one" }]));
    assert.equal((command as HTMLInputElement).disabled, false);
    assert.equal((command as HTMLInputElement).readOnly, false);

    await page.user.clear(command);
    await page.user.type(command, "/opt/two");
    await page.user.tab();
    assert.deepEqual(sent, [{ command: "/opt/one" }]);

    await page.user.clear(idle);
    await page.user.type(idle, "30");
    await page.user.tab();
    await waitFor(() =>
      assert.deepEqual(sent, [{ command: "/opt/one" }, { idleMinutes: 30 }]),
    );

    page.render(
      <VibeOptions
        commandPath={COMMAND_PATH}
        edit={pendingEdit}
        settings={saved}
      />,
    );
    first.resolve(saved);
    await waitFor(() =>
      assert.equal((command as HTMLInputElement).value, "/opt/two"),
    );

    await page.user.click(command);
    await page.user.tab();
    await waitFor(() =>
      assert.deepEqual(sent, [
        { command: "/opt/one" },
        { idleMinutes: 30 },
        { command: "/opt/two" },
      ]),
    );
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.warnings, []);
  } finally {
    first.resolve(saved);
  }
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
  assert.equal(page.screen.queryByRole("button", { name: /Save/ }), null);
  assert.deepEqual(page.errors, []);
});
