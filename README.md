# noya12138.github.io

A self-contained 2D homepage and accelerated miniature 3D ecological sandbox.

- **Atmosphere:** evolving regional fronts and a coarse spatial pressure, wind-vector, temperature, humidity and cloud field. Seasonal limits are preserved; local interventions overlap and decay.
- **Hydrology and terrain:** conservative water, dissolved nitrogen and sediment accounting; hydraulic-head runoff, infiltration, phase change, roof interception/drainage and erosion/deposition. The committed terrain height field is shared by the rendered surface and Rapier collider.
- **Life:** aquatic nitrogen pools and water-quality response (oxygen, pH, turbidity, temperature); varied plant species, distributed roots, root oxygen, fruit and seed cycles; animal needs, core-temperature approximation, environmental memory, terrain-aware route costs and autonomous choices.
- **Transport and land heat:** donor-limited synchronized surface fluxes at 0.10 model-second substeps; a two-layer effective soil heat budget with explicit sensible, radiative, latent phase-change, evaporation, external and lateral conductive exchanges. Coefficients are accelerated and not calibrated; this is not a full shallow-water momentum or thermodynamic model.
- **Water cycle:** saturated subsurface reservoir with recharge, capillary rise, hydraulic-head lateral flow, pond seepage/baseflow and dissolved nitrogen; local vapor inventories with conservative wind transport and dew/frost deposition; two-layer pond with conservative liquid heat and dissolved oxygen exchange, wind-driven mixing, rain/runoff mixing and cooling-before-freezing. External forcing/reservoirs are tracked; this is an accelerated two-box model, not full 3-D hydrodynamics or atmospheric CFD.
- **Biology:** explicit terrestrial carbon stocks and fluxes (air, soil, herb/tree organs, litter and animal gut/reserve/body), photosynthesis, respiration, carbon-limited nitrogen growth, allocation and fruit transfer. Duck senses nearby objects with light/weather-limited vision and occlusion, remembers last-seen food sites, chooses among competing needs and digests actual food carbon. The carbon budget covers terrestrial pools and external exchange, not aquatic carbon chemistry or a calibrated metabolic model.
- **Materials:** wet organic objects exchange water with the water ledger and change physical mass; mineral wear releases sediment; building wall/interior thermal exchange, roof stores, drainage, freeze/thaw and ageing affect local conditions.
- **Persistence:** local versioned checksummed checkpoints, backup recovery and competing-tab protection. Existing v1–v4 checkpoints are migrated to v5; older clients cannot overwrite a newer format.

The models are deliberately reduced-order and accelerated, not calibrated CFD, laboratory water chemistry, structural engineering, or biological forecasts. Water, nitrogen and sediment accounting and deterministic replay are regression-tested. Aquatic life uses population biomass, with visible fish representing that population. No user command directly controls the 3D duck.

Run tests with Node.js: `node --test tests/*.test.mjs`.

Site JavaScript modules live in `js/`, tests in `tests/`, and third-party rendering and physics dependencies in `vendor/`. Open through a local HTTP server or GitHub Pages; no backend or CDN is required.
