# GeoSeis workbench improvements

The first five address field interpretation with the existing Schlumberger and two-layer seismic solvers. They run locally in the browser and have numerical tests. The remaining five need additional physics, validation data or interpretation safeguards.

## Implemented

| Rank | Improvement | Practical use |
| --- | --- | --- |
| 1 | Compare seismic first-arrival picks | Paste measured times at their actual offsets, inspect the overlay and RMS in milliseconds, and export the signed errors. No resampling to a synthetic receiver is required. |
| 2 | Weight VES readings by uncertainty | Give a less precise reading less influence on both the manual fit and automatic inversion. Two-column surveys keep equal weights. |
| 3 | Hold VES layer parameters fixed | Use a known thickness or resistivity to reduce the number of unknowns. The solver searches only the remaining parameters. |
| 4 | Inspect signed VES residuals | Locate the largest mismatch and distinguish systematic overprediction from underprediction across spacings, even for a low overall RMS. |
| 5 | Adjust the geophone layout | Change the receiver count for a given spread and check how many receivers lie beyond crossover before collecting data. |

See the [workbench instructions](README.md#interactive-browser-workbench) and [numerical checks](tests/web/survey.test.mjs).

## Proposed next

| Rank | Improvement | What to validate first |
| --- | --- | --- |
| 6 | Compare VES fits from several starting models | Show distinct models with similar misfit and verify that fixed values remain identical across runs. |
| 7 | Plot VES parameter sensitivity | Check numerical derivatives of log apparent resistivity against two-layer reference responses before interpreting parameter trade-offs. |
| 8 | Offer a robust loss for outliers | Compare recovery on seeded noisy surveys with and without isolated bad readings. Report the original residuals alongside the robust objective. |
| 9 | Support multiple seismic shots | Preserve shot and receiver coordinates, then test reciprocal travel times on a flat interface before considering dipping layers. |
| 10 | Add a Wenner array option | Implement a separate forward response and compare it against independent reference data, including the homogeneous half-space limit. |

## Research basis

[Firecrawl Local](https://github.com/firecrawl/firecrawl/tree/main/apps/local) extracted the SimPEG tutorials and pyGIMLi documentation and examples from local copies of the public GitHub sources. The ranking reflects the scope of GeoSeis. The implementations use its own solvers.

- SimPEG’s [1D DC inversion tutorial](https://github.com/simpeg/user-tutorials/blob/main/notebooks/05-dcr/inv_dcr_1d.ipynb) covers percentage uncertainties and fixed thicknesses. Its [forward modeling tutorial](https://github.com/simpeg/user-tutorials/blob/main/notebooks/05-dcr/fwd_dcr_1d.ipynb) uses Wenner geometry.
- The pyGIMLi [inversion guide](https://github.com/gimli-org/gimli/blob/main/doc/user-guide/inversion.md) describes data errors, residuals, sensitivities and robust fitting. Its [VES constraints example](https://github.com/gimli-org/gimli/blob/main/doc/examples/6_inversion/plot_2_additionalConstraintsVES.py) illustrates how independent observations can constrain a model. GeoSeis holds individual parameters exactly.
- The pyGIMLi [refraction example](https://github.com/gimli-org/gimli/blob/main/doc/examples/2_seismics/plot_01_refraction_manager.py) defines geophone positions and a shot scheme. The [Koenigsee example](https://github.com/gimli-org/gimli/blob/main/doc/examples/2_seismics/plot_04_koenigsee.py) compares measured and modeled arrival times. The [travel-time importer](https://github.com/gimli-org/gimli/blob/main/pygimli/physics/traveltime/importData.py) illustrates how field formats encode positions and picks.
