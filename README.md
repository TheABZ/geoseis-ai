# GeoSeis AI

**[Open the live interactive workbench](https://theabz.github.io/geoseis-ai/)**

GeoSeis AI pairs a browser workbench for electrical sounding and seismic travel-time modeling with a Python benchmark for acoustic wave propagation and receiver-trace anomaly screening. Both include synthetic models. The browser also accepts measured VES data and seismic first-arrival picks. The workbench runs entirely in the browser, and the Python benchmark runs locally.

## Interactive browser workbench

The workbench uses native JavaScript ES modules, SVG plots, and a Web Worker. GitHub Pages serves `docs/` from `main`. It requires no backend, npm install, or build step. [Workbench source](docs/) · [Ranked improvements and sources](IMPROVEMENTS.md)

### 1D Vertical Electrical Sounding (VES) Forward & Inversion Lab

Choose a synthetic sounding or paste field data, then adjust the resistivity and thickness of a trial model with two to four horizontal layers. The bottom layer is an infinite half-space. The log–log plot compares predicted apparent resistivity with the observations against the selected electrode spacing. Choose **Schlumberger** for current-electrode half-spacing $AB/2$, or **Wenner α** for equal adjacent spacing $a$ in the A–M–N–B arrangement. Synthetic observations use seeded Gaussian noise with a standard deviation of 2.5% of the modeled response. **Reveal True Model** shows the model and noiseless curve used to generate the observations. [Synthetic sounding presets](docs/js/ves/presets.mjs)

For field measurements, choose **Inversion Sandbox → Sounding source → Custom Field Data**. Replace the example with comma- or tab-separated readings, one per line. Enter $AB/2$ or $a$ in metres and apparent resistivity in Ω·m, using positive finite values and at least two distinct spacings. Choose **Apply data** to keep the current trial layers and update the plot. Adjust the layers manually or run auto-inversion. Repeated spacings are retained. Changing the array regenerates synthetic data. For field data it reinterprets the spacing column in place, so select the geometry used in the survey. The true model overlay is available only for synthetic data.

The forward model uses the Pekeris–Koefoed resistivity-transform recursion and a 19-point Schlumberger linear filter in the small potential-electrode spacing limit, $MN/AB \to 0$. For Wenner, the potential difference between $a$ and $2a$ gives $\rho_W(a)=2a\int_a^{2a}\rho_S(r)/r^2\,dr$, where $\rho_S$ is the ideal Schlumberger response. The solver evaluates this integral with six-point Gauss–Legendre quadrature in reciprocal distance. Both arrays assume horizontal, isotropic layers.

The depth-scaled geological column shows the trial layers, and the diagnostics report the curve type and Dar Zarrouk parameters. For layer thickness $h_i$ and resistivity $\rho_i$, longitudinal conductance is $S = \sum_i h_i/\rho_i$ in siemens and transverse resistance is $T = \sum_i h_i\rho_i$ in $\Omega\,\mathrm{m}^2$. Both sums include only finite layers. [Forward model](docs/js/ves/forward.mjs) · [Filter coefficients and references](docs/js/ves/schlumberger-filter.mjs)

By default, manual fitting and automatic inversion use the same log-RMS misfit. With two columns, each reading has equal weight.

$$
\mathrm{RMS}_{\log} = \sqrt{\frac{1}{N}\sum_{j=1}^{N}
\left[\log_{10}\!\left(\frac{\rho_{a,j}^{\mathrm{pred}}}{\rho_{a,j}^{\mathrm{obs}}}\right)\right]^2}
$$

To weight a survey, add a third column of positive relative standard uncertainties in percent to every row. For example, `10,129,3` means 129 Ω·m at 10 m half-spacing with 3% uncertainty. An optional header is `AB_half_m,observed_ohm_m,uncertainty_pct`. Use `wenner_a_m` as the first column for Wenner. The weighted log RMS is $\sqrt{\sum_j w_j r_j^2 / \sum_j w_j}$, with $w_j = 1/\sigma_j^2$ for each percentage $\sigma_j$. This approximates inverse-variance weighting in log space for small relative errors. **Signed residuals** plots the unweighted $r_j = \log_{10}(\rho_{a,j}^{\mathrm{pred}}/\rho_{a,j}^{\mathrm{obs}})$ and identifies the largest absolute error. Positive values indicate overprediction.

Choose **Huber · robust** to limit the influence of large residuals. The displayed score is the square root of the weighted mean of $r^2$ for $|r|\leq\delta$ and $2\delta |r|-\delta^2$ otherwise, with $\delta=0.05$ in log₁₀ units. The threshold is the same for all readings. The ordinary or uncertainty-weighted log RMS, signed residuals and CSV remain available alongside the robust score.

Use **Hold** beside any resistivity or thickness to keep it fixed during inversion. Held values remain manually editable. Leave at least one parameter free. Resetting the model, changing layer count or selecting a synthetic preset clears the holds.

Automatic inversion runs bounded Nelder–Mead in a Web Worker, starting from the chosen trial model. Set **Starting models → Compare four** to include three deterministic variations of the free parameters. Segment 04 lists the initial and fitted layers in order of the final objective. Select a result to inspect its curve, column and convergence history. The convergence plot tracks the best score at each iteration. Different layer models can fit the same sounding, even at low misfit. The approximate filter is tested against two-layer image-source solutions. The pointwise relative tolerances are 0.01% for the resistive half-space fixture and 0.05% for the conductive half-space test. Accuracy can vary with layer contrast and spacing. [Inversion code](docs/js/ves/inversion.mjs) · [Reference fixture](tests/web/fixtures/ves-two-layer.json)

Open **Parameter sensitivity** in Segment 04 and choose a resistivity or thickness. The graph estimates $\partial\ln\rho_a/\partial\ln p$ at each spacing using symmetric steps of $10^{-4}$ in $\ln p$. A value near zero means this response changes little under a small change to that parameter alone. It gives no confidence interval. [Sensitivity and starting models](docs/js/ves/analysis.mjs)

### 2D Seismic Refraction & Ray Tracer

Adjust the upper and lower P-wave velocities, interface depth, and receiver spread for two horizontal layers with a surface source and receivers. Select a receiver in either the ray cross-section or the travel-time plot to see the corresponding paths and arrivals. The plot shows direct, reflected, and critically refracted head waves where they exist, along with the first-arrival envelope. The default preset uses 1,800 m/s above 2,500 m/s, a 550 m interface depth, and a 3,200 m receiver spread. [Ray tracer](docs/js/seismic/rays.mjs) · [Velocity presets](docs/js/seismic/presets.mjs)

Choose **Geophones** to distribute 6, 12, 24, 36 or 48 receivers evenly from one spacing past the line origin to the last geophone coordinate. The default is 24. The coverage count includes only receivers strictly beyond crossover.

Enter comma-separated **Shot positions x (m)**, such as `0, 150, 300`, and choose **Apply shots**. **Active shot** switches the source without moving the receivers. The ray section uses line coordinates. The time–distance plot uses the absolute shot–receiver separation, so stations at equal offsets on opposite sides coincide. The receiver menu distinguishes them.

Open **Compare first-arrival picks** below the time–distance plot. For a shot at zero, paste nonnegative offset (m) and picked time (ms) pairs separated by commas or tabs, optionally headed `offset_m,first_arrival_ms`. For multiple shots, include the header `shot_m,receiver_m,first_arrival_ms` followed by shot and receiver coordinates in metres and the picked time in milliseconds. Coordinates may be negative. Choose **Apply picks**. Imported shots join the active shot menu until the picks are cleared. The plot marks the observations with rings and extends to include picks outside the synthetic spread. The per-shot RMS compares predictions at the measured offsets with the picked times. Adjust velocities and depth manually to compare models. **Export comparison CSV** saves all shots’ picks, predictions and residuals (predicted minus picked) in milliseconds. [Survey calculations](docs/js/seismic/survey.mjs)

A head wave exists when the lower layer is faster. Its branch begins at the critical distance $x_{\mathrm{crit}}$. The crossover distance $x_{\mathrm{cross}}$ is where the head-wave and direct travel times are equal. Beyond that offset, the head wave is the first arrival. The intercept time is the zero-offset extrapolation of the head-wave line. These calculations describe ray geometry and travel times for a flat interface. The separate Python benchmark computes pressure waveforms.

### Export figures, data and model links

- **PNG** downloads a 2,400-pixel-wide figure. **SVG** downloads an editable vector figure. Both use a white background with embedded styling. The convergence plot becomes available after inversion.
- **Export CSV** writes a model comment starting with `#`, followed by the column names and one row per measurement or shot–geophone pair. The VES residual is $\log_{10}(\rho_\mathrm{pred}/\rho_\mathrm{obs})$. Weighted VES exports include `uncertainty_pct`. Forward-only exports leave observations and residuals blank. Multi-shot arrivals include both coordinates and the absolute offset. Seismic travel times are in milliseconds, with empty cells for absent head waves.
- **Copy Model Link** captures the selected lab and current model, including VES array, loss, start count and holds, or the planned shots, active planned shot and receiver settings. Imported shot positions are excluded unless also entered in the shot list. Field measurements remain in the tab and are lost on reload. Links to VES field fits open in Forward Modeling with the fitted layers. Save your measurements separately.

### Run the workbench locally

From the repository root, serve the static files over HTTP so the JavaScript modules and inversion worker can load.

```sh
python -m http.server 3000 --directory docs
```

Open [http://localhost:3000/](http://localhost:3000/).

## Python acoustic benchmark

The Python solver advances the 2D constant-density acoustic pressure equation with centered second-order finite differences. The default run uses a 160 × 100 grid at 10 m spacing, a 1.5 ms time step, and a 15 Hz Ricker source. It applies a pressure-release top boundary and sponge damping along the sides and bottom. The default model has 1,800 and 2,500 m/s layers and a 1,350 m/s elliptical inclusion. The solver records pressure at 50 receivers at source depth and accumulates squared pressure over time on the grid. [Solver](geoseis/model.py)

The benchmark compares the inclusion model with a matched baseline that omits the inclusion. For each receiver, it divides the RMS and peak absolute amplitudes of the residual trace by the corresponding baseline amplitudes, then uses Isolation Forest to rank the resulting two-feature vectors. The default 650-step run has a Courant number of 0.375 and a relative L2 gather difference of about 14.0%. The highest score is at receiver $x = 1{,}460$ m, while the inclusion is centered at $x = 960$ m. The scores rank statistical atypicality within the synthetic gather. Calibrated probabilities and target localization fall outside the benchmark’s scope. [Benchmark metrics](examples/metrics.json) · [Technical report](GeoSeis_AI_Technical_Report.pdf)

The benchmark assumes an exactly known, noiseless baseline and a constant-density acoustic medium. Numerical dispersion depends on the grid spacing and wavelength. The accumulated squared-pressure image represents simulated illumination.

### Run the benchmark and Streamlit app

Use Python 3.11 for the same version as GitHub Actions. From the repository root, create and activate a virtual environment.

```sh
python -m venv .venv
source .venv/bin/activate
```

On Windows PowerShell, use `.\.venv\Scripts\Activate.ps1` instead of the activation line above.

```sh
python -m pip install -r requirements.txt
python -m geoseis.demo --output benchmark-output
```

The CLI writes a benchmark figure, an NPZ archive, and JSON metrics to the specified directory. The committed examples include the four-panel figure, the metrics, and named NumPy arrays for the velocity grids, time samples, receiver indices, gathers, illumination, screening features, and scores. [Example files](examples/)

To open the optional local dashboard, run the command below. It lets you vary the source frequency and toggle the inclusion, then displays the velocity grid, shot gather, and receiver scores.

```sh
python -m streamlit run app.py
```

## Numerical tests

Run both suites from the repository root. GitHub Actions runs the Python suite with Python 3.11 and the JavaScript suite with Node.js 24 on pushes and pull requests.

```sh
python -m pytest -q
node --test tests/web/*.test.mjs
```

The Python tests cover CFL rejection, repeatability, wavefield symmetry, the response to the inclusion, and screening of identical gathers. The JavaScript tests cover seismic arrivals and their distance thresholds, VES response limits, curve types, Dar Zarrouk parameters, filter accuracy on the reference fixture, reduction of inversion misfit, weighted and constrained fits, signed residuals, receiver coverage, seismic picks, field input validation and CSV formatting. [Python tests](tests/test_model.py) · [JavaScript tests](tests/web/) · [CI workflows](.github/workflows/)

The [array and survey tests](tests/web/analysis.test.mjs) compare Wenner predictions and both arrays’ sensitivity estimates against two-layer image-source calculations. They also check recovery after an isolated outlier, fixed parameters across starting models and reciprocal ray paths.

[Workbench browser checks](.github/workflows/pages-smoke.yml) tests the proposed site on workbench pull requests. To verify the published GitHub Pages site, choose **Actions → Workbench browser checks → Run workflow** on `main`. Chromium exercises the workbench at 1440 px and emulates touch at 390 and 320 px. The checks include field-data calculations, held values, fit comparisons, both arrays, sensitivity, receiver coverage, multiple shots, model links and downloads.

For local Chromium checks, serve `docs/` on port 3000 as above. Run these commands in a separate terminal with Python Playwright installed. Set `CHROMIUM_PATH` to use an existing Chromium executable instead of installing a browser.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/web/browser_smoke.py http://127.0.0.1:3000/
```

## Author

Gabriel Chiazor Unomah (B.Sc. Physics, University of Lagos) developed GeoSeis AI under THEABZBRAND. [Live workbench](https://theabz.github.io/geoseis-ai/) · [GitHub](https://github.com/TheABZ) · [LinkedIn](https://www.linkedin.com/in/gabriel-unomah-56730023a/)

## Repository map

| Path | Contents |
| --- | --- |
| [`docs/`](docs/) | Static workbench, SVG plotting, JavaScript solvers, and VES inversion worker |
| [`geoseis/`](geoseis/) | Python acoustic solver, trace screening, and benchmark CLI |
| [`app.py`](app.py) | Optional local Streamlit dashboard |
| [`examples/`](examples/) | Generated benchmark figure, metrics, and synthetic arrays |
| [`tests/`](tests/) | Python and JavaScript numerical tests and the VES reference fixture |
| [`GeoSeis_AI_Technical_Report.pdf`](GeoSeis_AI_Technical_Report.pdf) | Methods, results, and limitations of the Python benchmark |
| [`LINKEDIN.md`](LINKEDIN.md) | Draft announcement for the workbench and Python benchmark |
