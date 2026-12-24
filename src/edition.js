"use strict";
// Which features this copy of the plugin includes. This file is the personal (development)
// edition, with everything on. `npm run release` replaces it in the dist folder for the
// public build; see EDITIONS in scripts/build-release.js.
module.exports = {
  name: "personal",
  omitSources: [],   // provider keys from src/providers.js to leave out
  omitModels: [],    // cutout model keys from src/cutout.js to leave out
  supportUrl: ""     // Ko-fi page shown under Settings; empty hides the link
};
