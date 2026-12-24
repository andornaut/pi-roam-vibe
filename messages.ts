// Text shown by the provider's page and catalog failures.
import { vibePlugin } from "./plugin.ts";

export const messages = vibePlugin.messages({
  en: {
    modelsTitle: "Mistral Vibe",
    modelsStatus: "Uses this machine's Vibe sign-in",
    catalogFailed: "Couldn't list Mistral Vibe models",
  },
});
