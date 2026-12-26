# GeoSeis workbench improvements

All ten improvements run in the static workbench. Measurements stay in the browser.

## Implemented

| Rank | Improvement | Practical use |
| --- | --- | --- |
| 1 | Compare seismic first-arrival picks | Paste measured times at their actual offsets, inspect the overlay and RMS in milliseconds, and export the signed errors. No resampling to a synthetic receiver is required. |
| 2 | Weight VES readings by uncertainty | Give a less precise reading less influence on both the manual fit and automatic inversion. Two-column surveys keep equal weights. |
| 3 | Hold VES layer parameters fixed | Use a known thickness or resistivity to reduce the number of unknowns. The solver searches only the remaining parameters. |
| 4 | Inspect signed VES residuals | Locate the largest mismatch and distinguish systematic overprediction from underprediction across spacings, even for a low overall RMS. |
| 5 | Adjust the geophone layout | Change the receiver count for a given spread and check how many receivers lie beyond crossover before collecting data. |
| 6 | Compare VES starting models | Run four bounded fits with the same held parameters and compare the layer values, scores and convergence histories. |
| 7 | Plot VES parameter sensitivity | Inspect how a small fractional change in one layer parameter changes apparent resistivity at each spacing. |
| 8 | Use Huber loss | Reduce the influence of isolated large residuals while retaining the original signed errors and log RMS. |
| 9 | Model multiple seismic shots | Switch source positions on a fixed line, compare coordinate-based picks and export all shot–receiver pairs. The interface remains horizontal. |
| 10 | Model Wenner α soundings | Use equal adjacent spacing for forward modeling, field fitting, inversion and sensitivity analysis. |

See the [workbench instructions](README.md#interactive-browser-workbench), [survey tests](tests/web/survey.test.mjs), [array and inversion checks](tests/web/analysis.test.mjs) and [browser smoke test](tests/web/browser_smoke.py).

## Research basis

[Firecrawl Local](https://github.com/firecrawl/firecrawl/tree/main/apps/local) extracted the SimPEG tutorials and pyGIMLi documentation and examples from local copies of the public GitHub sources. The ranking reflects the scope of GeoSeis. The implementations use its own solvers.

- SimPEG’s [1D DC inversion tutorial](https://github.com/simpeg/user-tutorials/blob/main/notebooks/05-dcr/inv_dcr_1d.ipynb) covers percentage uncertainties and fixed thicknesses. Its [forward modeling tutorial](https://github.com/simpeg/user-tutorials/blob/main/notebooks/05-dcr/fwd_dcr_1d.ipynb) uses Wenner geometry.
- The pyGIMLi [inversion guide](https://github.com/gimli-org/gimli/blob/main/doc/user-guide/inversion.md) describes data errors, residuals, sensitivities and robust fitting. Its [VES constraints example](https://github.com/gimli-org/gimli/blob/main/doc/examples/6_inversion/plot_2_additionalConstraintsVES.py) illustrates how independent observations can constrain a model. GeoSeis holds individual parameters exactly.
- The pyGIMLi [refraction example](https://github.com/gimli-org/gimli/blob/main/doc/examples/2_seismics/plot_01_refraction_manager.py) defines geophone positions and a shot scheme. The [Koenigsee example](https://github.com/gimli-org/gimli/blob/main/doc/examples/2_seismics/plot_04_koenigsee.py) compares measured and modeled arrival times. The [travel-time importer](https://github.com/gimli-org/gimli/blob/main/pygimli/physics/traveltime/importData.py) illustrates how field formats encode positions and picks.
