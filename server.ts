// The plugin's server facet: the live provider and its model definitions.
import { defineFacet, type JsonValue } from "@earendil-works/pi-roam/v1";
import { ModelDefinitions } from "@earendil-works/pi-roam/v1/server/providers";

import { VibeModels } from "./contract.ts";
import { serveVibeModels, VibeModelsOffered } from "./models.ts";

export default defineFacet((host, self) => {
  serveVibeModels(host);
  self.contribute(ModelDefinitions, [
    {
      kind: VibeModels.name,
      definition: async (_thing, model, ctx) => {
        const offered = await ctx.get(VibeModelsOffered, {});
        return ((await offered.definition({ model }, ctx)) ?? undefined) as
          JsonValue | undefined;
      },
    },
  ]);
});
