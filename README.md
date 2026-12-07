# Global Innovation Index (GII) Explorer

An **independent, 100% self-contained academic & research web application** for querying, visualizing, and exporting harmonized **World Intellectual Property Organization (WIPO) Global Innovation Index (GII)** parameters across **144 economies** and **6 annual editions (2021–2026)**.

- **Author:** P. Jarrín-V. ([PJV-Ecu](https://github.com/PJV-Ecu))
- **Repository:** [github.com/PJV-Ecu/Global-Innovation-Index-Explorer](https://github.com/PJV-Ecu/Global-Innovation-Index-Explorer)
- **Live Webpage:** [pjv-ecu.github.io/Global-Innovation-Index-Explorer](https://pjv-ecu.github.io/Global-Innovation-Index-Explorer/)

[![Global Innovation Index Explorer — 15s Feature Tour](./assets/gii_explorer_demo.gif)](https://pjv-ecu.github.io/Global-Innovation-Index-Explorer/)

*Click the preview above to open the live web app · Full HD 1080p social media video available at [`assets/gii_explorer_promo.mp4`](./assets/gii_explorer_promo.mp4).*

Designed to deploy directly from a GitHub repository onto **GitHub Pages** without any backend server, Node/npm build pipeline, or external API keys.

> **Intended Use & Non-Affiliation Notice:** This project is provided **solely for non-commercial academic and research purposes**. It is an independent adaptation of open WIPO datasets and is **not affiliated with or endorsed by WIPO**.

---

## Citation

If you use this application or its harmonized multi-year dataset workflow in academic, policy, or educational work, please cite both the software tool and the underlying WIPO datasets:

### 1. Citing This Software / Repository
**APA Format:**
```text
Jarrín-V., P. (2026). Global Innovation Index (GII) Explorer: Cross-Country & Longitudinal Parameter Workbench [Computer software]. GitHub. https://github.com/PJV-Ecu/Global-Innovation-Index-Explorer
```

**BibTeX:**
```bibtex
@software{jarrin_v_2026_gii_explorer,
  author    = {Jarr{\'i}n-V., P.},
  title     = {{Global Innovation Index (GII) Explorer: Cross-Country \& Longitudinal Parameter Workbench}},
  year      = {2026},
  publisher = {GitHub},
  url       = {https://github.com/PJV-Ecu/Global-Innovation-Index-Explorer}
}
```

### 2. Citing the Underlying WIPO Datasets
**APA Format:**
```text
World Intellectual Property Organization (WIPO). (2021–2026). Global Innovation Index Datasets (2021–2026 Editions) [Data set]. WIPO Knowledge Repository. https://doi.org/10.34667/tind.60635 (and editions 10.34667/tind.58882, 10.34667/tind.50205, 10.34667/tind.49356, 10.34667/tind.50141, 10.34667/tind.49355). Licensed under CC BY 4.0.
```

**BibTeX:**
```bibtex
@misc{wipo_gii_datasets_2021_2026,
  author    = {{World Intellectual Property Organization (WIPO)}},
  title     = {Global Innovation Index Datasets (2021--2026 Editions)},
  year      = {2026},
  publisher = {WIPO Knowledge Repository},
  doi       = {10.34667/tind.60635},
  url       = {https://doi.org/10.34667/tind.60635},
  note      = {Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Additional editions: 10.34667/tind.58882, 10.34667/tind.50205, 10.34667/tind.49356, 10.34667/tind.50141, 10.34667/tind.49355}
}
```

---

## Copyright, Licensing & Terms of Use

### 1. Dual Software & Data Licensing
- **Application Source Code (`index.html`, `css/`, `js/`, `scripts/`, `.github/`):** Licensed under the **MIT License** (see [LICENSE](./LICENSE), Part I).
- **Bundled GII Dataset (`data/gii_dataset.json`, `data/gii_dataset.js`):** Composite scores, rankings, and WIPO-compiled metrics are adapted from WIPO under **[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)** (see [LICENSE](./LICENSE), Part II and [NOTICE.md](./NOTICE.md)).

### 2. WIPO Adaptation Disclaimer
> *“This is an independent adaptation of an original work by WIPO. Views and opinions expressed in the adaptation are the sole responsibility of the author(s) of the adaptation and are not endorsed by WIPO. The Secretariat of WIPO assumes no liability or responsibility with regard to the transformation or translation of the original content.”*

### 3. Third-Party Raw Indicator Values (Academic/Research Use Only)
WIPO's CC BY 4.0 license covers WIPO-owned composite indices, normalized scores (`0–100`), and rankings, and **excludes** third-party content or underlying raw indicator values sourced from external or commercial providers (such as Clarivate, PitchBook, CBInsights, Brand Finance, Moody's Orbis, FT fDi Markets, Sensor Tower, WEF, IEA, etc.).
- Underlying `Raw Value` figures are retained here **solely for non-commercial academic and research analysis**.
- Every CSV table and figure export automatically includes the original `Indicator_Source` attribution and usage notice. Commercial reuse or redistribution of third-party raw data requires prior written permission from the respective rightsholders.

---

## Do You Need an API Key?

**No API key is needed.** WIPO publishes complete annual GII datasets openly via the **WIPO Knowledge Repository (`tind.wipo.int`)**:

| Edition | WIPO TIND Record | Official DOI |
| :--- | :--- | :--- |
| **GII 2026** | `60635` | `10.34667/tind.60635` |
| **GII 2025** | `58882` | `10.34667/tind.58882` |
| **GII 2024** | `50205` | `10.34667/tind.50205` |
| **GII 2023** | `49356` | `10.34667/tind.49356` |
| **GII 2022** | `50141` | `10.34667/tind.50141` |
| **GII 2021** | `49355` | `10.34667/tind.49355` |

All **82,113 observations** across **128 harmonized parameters** are pre-compiled into `data/gii_dataset.js` and `data/gii_dataset.json`.

---

## Features & Analytical Modules

1. **Multi-Year Trends & Trajectories (2021–2026):** Compare any cohort of countries over time by **Normalized Score (0–100)**, **Global Rank (#1 at top bump chart)**, or **Raw Indicator Value**, with benchmark overlays.
2. **Cross-Country Rankings & Baseline Shifts:** Ranked horizontal bar charts with optional baseline comparison markers, regional/income cohort filtering, and sortable tables.
3. **Pillar & Sub-Pillar Structural Radar:** Overlay up to 6 countries across the **7 Core Pillars** or **21 Sub-Pillars**, or track one country's structural evolution across years.
4. **Correlation & Innovation Frontier Lab:** Bivariate scatter/bubble explorer with **Log10 GDP per capita (PPP$)** expectation frontiers, **Pearson $r$**, **Spearman $\rho$**, **OLS $R^2$**, and residuals.
5. **Multi-Parameter Heatmap & Custom Query Builder:** Build custom parameter × economy matrices, visualize heatmaps, and export tidy multi-year panel datasets for R, Python, Stata, or Excel.
6. **Country Scorecard & Parameter Dictionary:** Executive KPI cards, official WIPO **Strengths (`S`) & Weaknesses (`W`)**, inline 2021–2026 sparklines, and full definitions/sources.
7. **Publication-Grade Exports:**
   - **Tables (`CSV`):** UTF-8 (with BOM) in Wide Matrix and Tidy Long Panel formats, including `Indicator_Source` and `License_Usage_Note`.
   - **Graphs (`PNG`, `EPS`, `SVG`):** 300-DPI `PNG`, standalone `SVG`, and native vector PostScript **`EPS` (`%!PS-Adobe-3.0 EPSF-3.0`)** for LaTeX/journals—all carrying source attribution and adaptation notices.

---

## Deploying Directly to GitHub Pages

1. Initialize Git (if not already initialized) and push this folder to a GitHub repository:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Initial commit: GII Explorer (academic/research adaptation)"
   git remote add origin https://github.com/PJV-Ecu/Global-Innovation-Index-Explorer.git
   git push -u origin main
   ```
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **Deploy from a branch**, choose **`main`** and **`/ (root)`**, and click **Save**.
4. Within ~30–60 seconds, your app will be live at `https://pjv-ecu.github.io/Global-Innovation-Index-Explorer/`.

---

## Running Locally & Updating Future Editions

```bash
# Preview locally over HTTP
python3 -m http.server 8000

# Rebuild data from official WIPO TIND Excel files (Python 3 stdlib only)
python3 scripts/build_gii_data.py --download
```
