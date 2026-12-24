// The provider's page facet: its title and status.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ComputerIcon, thingPage } from "@earendil-works/pi-roam/v1/web";

import { VibeModels } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
  thingPage(self, VibeModels, {
    title: messages.message("modelsTitle"),
    icon: ComputerIcon,
    views: [],
  });
  self.contribute(Translations, messages.translations);
});
