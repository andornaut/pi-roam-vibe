// Text shown by the provider's page and catalog failures.
import { vibePlugin } from "./plugin.ts";

export const messages = vibePlugin.messages({
  en: {
    modelsTitle: "Mistral Vibe",
    modelsStatus: "Uses this machine's Vibe sign-in",
    catalogFailed: "Couldn't list Mistral Vibe models",
    tickEdit: "Change the Mistral Vibe settings",
    tickReadSettings: "Read the Mistral Vibe settings",
    ownTools: "Vibe's own tools",
    ownToolsHint:
      "Let Vibe use its own file and shell tools beside Pi Roam's. They run on the Pi Roam machine, " +
      "outside the project folder, and Pi Roam does not show or check them.",
    autoApprove: "Auto approval",
    autoApproveHint:
      "Approve Vibe's requests to use its own tools without asking. When off, they are refused.",
    autoApproveIdle:
      "No effect while Vibe's own tools are off. Pi Roam's tools never ask.",
    command: "vibe-acp path",
    commandHint:
      "Full path of the program. Leave blank to find it automatically.",
    commandInvalid: "Enter a full path, such as /usr/local/bin/vibe-acp.",
    commandMissing: "No program that can be run was found at this path.",
    idleMinutes: "Close unused sessions after (minutes)",
    idleMinutesHint:
      "The next message then opens a new Vibe session with the whole conversation.",
    idleMinutesInvalid: "Enter a whole number from 1 to 1440.",
    sessionFields: "Session",
  },
});
