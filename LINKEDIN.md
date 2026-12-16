# GeoSeis AI

GeoSeis AI pairs a browser workbench for geophysical modeling with a local Python benchmark. Both use synthetic models.

Built by Gabriel Chiazor Unomah · THEABZBRAND

**Live workbench on GitHub Pages**

https://theabz.github.io/geoseis-ai/

- **1D Vertical Electrical Sounding (VES) Forward & Inversion Lab.** Model Schlumberger apparent resistivity for two to four horizontal layers, inspect the geological column and Dar Zarrouk parameters, and fit a synthetic sounding by minimizing log-RMS misfit.
- **2D Seismic Refraction & Ray Tracer.** Explore direct, reflected, and critically refracted arrivals in a two-layer velocity model. Both the ray paths and travel-time curves update as you change the model or select a receiver.

The **Python acoustic benchmark** uses a 2D finite-difference solver to compare synthetic shot gathers with and without a low-velocity inclusion. The default case produces a 14.0% relative L2 difference between the gathers. Isolation Forest ranks receiver-trace differences against the matched baseline.

**Source code and documentation**

https://github.com/TheABZ/geoseis-ai

https://www.linkedin.com/in/gabriel-unomah-56730023a/
