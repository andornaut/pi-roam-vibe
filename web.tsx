// The provider's page facet: its title, status and Settings face.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ComputerIcon, thingPage } from "@earendil-works/pi-roam/v1/web";

import { VibeModels } from "./contract.ts";
import { messages } from "./messages.ts";
import {
  SETTINGS_READ,
  STATUS_READ,
  VibeModelsSettings,
  VibeModelsStatus,
} from "./vibe-settings.tsx";

export default defineFacet((_host, self) => {
  thingPage(self, VibeModels, {
    title: messages.message("modelsTitle"),
    icon: ComputerIcon,
    views: [],
    settings: { component: VibeModelsSettings, read: SETTINGS_READ },
    status: { component: VibeModelsStatus, read: STATUS_READ },
  });
  self.contribute(Translations, messages.translations);
});
