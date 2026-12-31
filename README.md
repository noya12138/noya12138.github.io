# noya island — 0.0.1.0

A static personal homepage (2D duck included) and one interactive 3D terrestrial cutaway. Click 3D or open ?view=3d. There is only one 3D island: 109,991 square metres, 109,991 real 1 x 1 m control volumes, 219,219 shared faces. No former layout selector or alternate solver.

## Release policy
Use Major.Minor.Build.Revision (four unsigned integers), centralized in js/island-version.js. Major 0 is pre-release; Minor represents major subsystem evolution, Build an integrated feature build, Revision a fix. The exact application version selects the local checkpoint namespace and must match the checkpoint version. No old checkpoint migration or compatibility code while Major is 0; former browser databases are not erased automatically. Source history remains in Git, not in runtime files. Updating the version also updates module cache keys.

## Model
The single Worker advances explicit SI physical seconds and a deterministic Gregorian calendar. Conservative shared-face water, enthalpy, cloud/rain/snow, atmosphere, nutrients, structural/leaf/reserve tree biomass, food webs and ecology, elastic tree work, finite agent metabolism and local items use the same material/energy ledger. 32 functional taxa and 35 life-stage pools share actual food, light, oxygen, water, N/P and space. Dispersal, metamorphosis, mortality and limited symbiosis are actual transfers. Residents always remain on island; gardens, finite pantry stores and roof-fed cisterns are connected. Actual shortage is allowed. See REGIONAL-BIODIVERSITY.md for the food-web design and controlled scenario analysis.

The GPU scene independently plays verified chronological motion with proportional interval durations, actual <=10 s agent/contact/beam stages, no duplicate trail replay on configuration and no invented numerical state. Visual subgrid plant tip flex, cloud interpolation, rain/snow streaks, material normals and procedural species geometry do not modify the physical ledger. 64x zoom, pan/orbit, inspectable actual 1 m cells, and view-only focus for duck, village and selected cell expose details at physical size.

## Validation
Run node --test --test-concurrency=2 in the repository. There is no obsolete 3D runner or compatibility suite. The test graph checks the sole regional import closure, four-part checkpoint policy, 1 m terrain, physical conservation, lifecycle and ecological competition, real internal resident activity, cistern collection, and chronological playback. Actual hardware browser validation is separately recorded in REGION-UNIFIED.md.

## Scientific scope
The island is an open terrestrial cutaway with reduced-order physics; actual numerical conservation is not proof of calibrated field accuracy. The atmospheric model is not full pressure-resolving 3D CFD, the hydrology is not full shallow-water momentum or Richards flow, tree structures use reference elastic geometry, population cohorts are representative and not all organisms are individual 3D actors. Roof water is finite stored/collected water, but potable treatment and disease are not modeled. No synthetic equilibrium, extra resource regeneration or claim of long-horizon self-sufficiency. Earth surface deformation, full building mechanics, calibrated plant demography and detailed hydrodynamic optics remain scientific limitations, not hidden legacy compatibility.
