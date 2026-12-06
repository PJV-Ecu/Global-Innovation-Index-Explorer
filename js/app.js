/* ==========================================================================
   js/app.js — Main Application Controller for WIPO GII Explorer
   ========================================================================== */
(function () {
  "use strict";

  const {
    GIIDataStore,
    PALETTE_COLOR,
    PALETTE_MONO,
    DASH_PATTERNS,
    INCOME_COLORS,
    REGION_COLORS,
    COUNTRY_PRESETS,
    PILLAR_SHORT_NAMES,
    pearsonR,
    spearmanRho,
    olsRegression,
    formatNum,
    defaultState,
    encodeHashState,
    decodeHashState
  } = window.GII.State;

  const { downloadCSV, downloadSVG, downloadPNG, downloadEPS } = window.GII.Export;
  const {
    renderTimeSeriesChart,
    renderRankingsBarChart,
    renderRadarChart,
    renderScatterChart,
    renderHeatmapChart,
    buildSparklineHTML
  } = window.GII.Charts;

  let store = null;
  const state = JSON.parse(JSON.stringify(defaultState));
  let rankingSort = { col: "val", asc: false };
  let profileSearch = "";

  const MATRIX_PRESETS = {
    "Index + 7 Pillars": ["GII", "IN", "OUT", "IN.1", "IN.2", "IN.3", "IN.4", "IN.5", "OUT.6", "OUT.7"],
    "All 21 Sub-Pillars": [
      "IN.1.1", "IN.1.2", "IN.1.3",
      "IN.2.1", "IN.2.2", "IN.2.3",
      "IN.3.1", "IN.3.2", "IN.3.3",
      "IN.4.1", "IN.4.2", "IN.4.3",
      "IN.5.1", "IN.5.2", "IN.5.3",
      "OUT.6.1", "OUT.6.2", "OUT.6.3",
      "OUT.7.1", "OUT.7.2", "OUT.7.3"
    ],
    "R&D, Universities & Patents": [
      "IN.2.2.2", "IN.2.3.1", "IN.2.3.2", "IN.2.3.3", "IN.2.3.4",
      "IN.5.2.2", "OUT.6.1.1", "OUT.6.1.2", "OUT.6.1.4", "OUT.6.1.5"
    ],
    "VC, Tech & Digital": [
      "IN.3.1.1", "IN.3.1.2", "IN.4.2.2", "IN.4.2.4",
      "OUT.6.2.2", "OUT.6.2.3", "OUT.6.3.2", "OUT.7.3.2", "OUT.7.3.3"
    ]
  };

  function showToast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove("show"), 2400);
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function seriesPalette() {
    return state.figStyle === "mono" ? PALETTE_MONO : PALETTE_COLOR;
  }

  function seriesDash(idx) {
    return state.figStyle === "mono" ? DASH_PATTERNS[idx % DASH_PATTERNS.length] : "";
  }

  function metricLabel(metric) {
    if (metric === "rank") return "Global Rank (#1 = Best)";
    if (metric === "value") return "Raw Indicator Value";
    return "Normalized Score (0–100)";
  }

  function benchmarkName(code) {
    if (!code || code === "none") return "None";
    if (code === "median") return "Global Median";
    if (code === "mean") return "Global Mean";
    if (code.startsWith("INC:")) {
      const k = code.slice(4);
      return `${store.meta.income_groups?.[k] || k} Mean`;
    }
    if (code.startsWith("REG:")) {
      const k = code.slice(4);
      return `${store.meta.regions?.[k] || k} Mean`;
    }
    return code;
  }

  function syncUrlHash() {
    const hash = encodeHashState(state);
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", hash);
    }
  }

  /* ========================================================================
     Sidebar Initialization & Updates
     ======================================================================== */
  function populateStaticControls() {
    // Year dropdowns
    const yearSel = document.getElementById("year-select");
    const cmpSel = document.getElementById("compare-year-select");
    yearSel.innerHTML = store.years
      .slice()
      .reverse()
      .map((y) => `<option value="${y}" ${y === state.year ? "selected" : ""}>${y} Edition</option>`)
      .join("");

    cmpSel.innerHTML =
      `<option value="none" ${state.compareYear === "none" ? "selected" : ""}>None</option>` +
      store.years
        .map((y) => `<option value="${y}" ${y === state.compareYear ? "selected" : ""}>vs ${y}</option>`)
        .join("");

    // Pillar filter
    const pilSel = document.getElementById("pillar-filter");
    pilSel.innerHTML =
      `<option value="ALL">All Pillars</option>` +
      Object.entries(PILLAR_SHORT_NAMES)
        .map(([k, v]) => `<option value="${k}" ${state.pillarFilter === k ? "selected" : ""}>${v}</option>`)
        .join("");

    // Region & Income filters
    const regSel = document.getElementById("region-filter");
    regSel.innerHTML =
      `<option value="ALL">All UN Regions</option>` +
      Object.entries(store.meta.regions || {})
        .map(([k, v]) => `<option value="${k}" ${state.regionFilter === k ? "selected" : ""}>${v}</option>`)
        .join("");

    const incSel = document.getElementById("income-filter");
    incSel.innerHTML =
      `<option value="ALL">All Income Groups</option>` +
      ["HI", "UM", "LM", "LI"]
        .map((k) => `<option value="${k}" ${state.incomeFilter === k ? "selected" : ""}>${store.meta.income_groups?.[k] || k}</option>`)
        .join("");

    // Country preset buttons
    const presetContainer = document.getElementById("country-presets");
    presetContainer.innerHTML =
      Object.keys(COUNTRY_PRESETS)
        .map((name) => `<button type="button" class="preset-btn" data-preset="${escapeHtml(name)}">${escapeHtml(name)}</button>`)
        .join("") +
      `<button type="button" class="preset-btn" data-preset="CLEAR">Clear</button>`;

    presetContainer.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-preset");
        if (key === "CLEAR") {
          state.countries = [];
        } else if (COUNTRY_PRESETS[key]) {
          state.countries = COUNTRY_PRESETS[key].filter((iso) => store.econByIso[iso]);
          if (state.countries.length) state.focusCountry = state.countries[0];
        }
        renderCountrySidebar();
        renderWorkspace();
      });
    });

    // Header dataset stats badge
    const badge = document.getElementById("dataset-summary-badge");
    if (badge) {
      badge.textContent = `${store.economies.length} Economies · ${store.parameters.length} Parameters · ${store.firstYear}–${store.latestYear}`;
    }
  }

  function populateParameterSelect() {
    const searchVal = (document.getElementById("param-search").value || "").trim().toLowerCase();
    const lvl = state.levelFilter;
    const pil = state.pillarFilter;

    const filtered = store.parameters.filter((p) => {
      if (lvl === "TOP" && p.level !== "Index" && p.level !== "SubIndex") return false;
      if (lvl === "Pillar" && p.level !== "Pillar") return false;
      if (lvl === "SubPillar" && p.level !== "SubPillar") return false;
      if (lvl === "Indicator" && p.level !== "Indicator") return false;
      if (pil !== "ALL" && p.pillar !== pil) return false;
      if (searchVal) {
        const hay = `${p.code} ${p.name} ${p.description} ${p.source}`.toLowerCase();
        if (!hay.includes(searchVal)) return false;
      }
      return true;
    });

    const paramSel = document.getElementById("param-select");
    if (!filtered.length) {
      paramSel.innerHTML = `<option value="">No matching parameters</option>`;
      return;
    }

    if (!filtered.some((p) => p.id === state.paramId)) {
      state.paramId = filtered[0].id;
    }

    paramSel.innerHTML = filtered
      .map((p) => {
        const prefix = p.code === "GII" ? "[GII] " : `[${p.code}] `;
        const yrSpan =
          p.years.length < store.years.length
            ? ` (${p.years[0]}${p.years.length > 1 ? "–" + p.years[p.years.length - 1] : ""})`
            : "";
        return `<option value="${escapeHtml(p.id)}" ${p.id === state.paramId ? "selected" : ""}>${escapeHtml(prefix + p.name + yrSpan)}</option>`;
      })
      .join("");

    renderParameterInfoBox();
  }

  function renderParameterInfoBox() {
    const box = document.getElementById("param-info-box");
    const p = store.paramById[state.paramId];
    if (!p) {
      box.innerHTML = "";
      return;
    }
    const yrRange =
      p.years.length === 1 ? String(p.years[0]) : `${p.years[0]}–${p.years[p.years.length - 1]}`;
    const shortDesc =
      p.description && p.description.length > 210
        ? p.description.slice(0, 208) + "…"
        : p.description || "Official WIPO Global Innovation Index parameter.";

    box.innerHTML = `
      <div class="param-meta-line">
        <span class="badge badge-code">${escapeHtml(p.code)}</span>
        <span class="badge badge-level">${escapeHtml(p.level)}</span>
        <span class="badge badge-years">${escapeHtml(yrRange)}</span>
      </div>
      <div style="font-weight:700;color:var(--text-primary);margin-bottom:3px">${escapeHtml(p.name)}</div>
      <div style="line-height:1.42">${escapeHtml(shortDesc)}</div>
      ${p.source ? `<div style="margin-top:5px;font-size:11px;color:var(--text-muted)"><strong>Source:</strong> ${escapeHtml(p.source)}</div>` : ""}
    `;
  }

  function renderCountrySidebar() {
    const pal = seriesPalette();
    const chipsEl = document.getElementById("selected-chips");
    if (!state.countries.length) {
      chipsEl.innerHTML = `<span style="font-size:12px;color:var(--text-muted)">No countries pinned (select below)</span>`;
    } else {
      chipsEl.innerHTML = state.countries
        .map((iso, idx) => {
          const color = pal[idx % pal.length];
          return `<span class="chip" title="${escapeHtml(store.getEconomyName(iso))}">
            <span class="chip-swatch" style="background:${color}"></span>
            ${escapeHtml(iso)}
            <button type="button" class="chip-remove" data-remove-iso="${escapeHtml(iso)}" aria-label="Remove ${escapeHtml(iso)}">&times;</button>
          </span>`;
        })
        .join("");
      chipsEl.querySelectorAll("[data-remove-iso]").forEach((b) => {
        b.addEventListener("click", () => {
          const iso = b.getAttribute("data-remove-iso");
          state.countries = state.countries.filter((c) => c !== iso);
          renderCountrySidebar();
          renderWorkspace();
        });
      });
    }

    const q = (document.getElementById("country-search").value || "").trim().toLowerCase();
    const listEl = document.getElementById("country-checklist");
    const filteredEcons = store.economies.filter((e) => {
      if (state.regionFilter !== "ALL" && e.region !== state.regionFilter) return false;
      if (state.incomeFilter !== "ALL" && e.income !== state.incomeFilter) return false;
      if (q && !`${e.name} ${e.iso3}`.toLowerCase().includes(q)) return false;
      return true;
    });

    listEl.innerHTML = filteredEcons
      .map((e) => {
        const checked = state.countries.includes(e.iso3) ? "checked" : "";
        return `<label class="country-item">
          <span class="country-item-left">
            <input type="checkbox" value="${escapeHtml(e.iso3)}" ${checked} />
            <span class="country-item-name">${escapeHtml(e.name)}</span>
          </span>
          <span class="country-meta-tag">${escapeHtml(e.iso3)} · ${escapeHtml(e.income)}</span>
        </label>`;
      })
      .join("");

    listEl.querySelectorAll("input[type='checkbox']").forEach((cb) => {
      cb.addEventListener("change", () => {
        const iso = cb.value;
        if (cb.checked) {
          if (!state.countries.includes(iso)) state.countries.push(iso);
          state.focusCountry = iso;
        } else {
          state.countries = state.countries.filter((x) => x !== iso);
        }
        renderCountrySidebar();
        renderWorkspace();
      });
    });
  }

  /* ========================================================================
     Export Toolbar Helper
     ======================================================================== */
  function figureExportButtonsHTML(prefix) {
    return `
      <div class="export-group" role="group" aria-label="Download Graph">
        <span class="export-group-label">Graph</span>
        <button type="button" class="export-btn" data-fig-export="png" data-fig-id="${prefix}" title="Download 300-DPI PNG Image">PNG</button>
        <button type="button" class="export-btn" data-fig-export="eps" data-fig-id="${prefix}" title="Download Vector Encapsulated PostScript (.eps) for LaTeX/Journals">EPS</button>
        <button type="button" class="export-btn" data-fig-export="svg" data-fig-id="${prefix}" title="Download Vector SVG">SVG</button>
      </div>
    `;
  }

  function wireFigureExports(rootEl, svgGetter, baseFilename, meta) {
    rootEl.querySelectorAll("[data-fig-export]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fmt = btn.getAttribute("data-fig-export");
        const svgEl = svgGetter();
        if (!svgEl) {
          showToast("No chart available to export.");
          return;
        }
        if (fmt === "png") {
          downloadPNG(svgEl, baseFilename, meta, 3);
          showToast("Downloading 300-DPI PNG figure…");
        } else if (fmt === "eps") {
          downloadEPS(svgEl, baseFilename, meta);
          showToast("Downloading vector EPS figure…");
        } else if (fmt === "svg") {
          downloadSVG(svgEl, baseFilename, meta);
          showToast("Downloading vector SVG figure…");
        }
      });
    });
  }

  const CSV_LICENSE_NOTE =
    "Adapted from WIPO GII Datasets (2021-2026), CC BY 4.0 (independent adaptation not endorsed by WIPO). Solely for non-commercial academic/research use; third-party raw values subject to original providers' rights.";

  /* ========================================================================
     Workspace View Dispatcher
     ======================================================================== */
  function renderWorkspace() {
    syncUrlHash();

    // Sync active tab highlight
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === state.tab);
    });

    // Sync metric buttons & Raw Value academic/research notice
    document.querySelectorAll("[data-metric]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-metric") === state.metric);
    });
    const rawNotice = document.getElementById("raw-value-notice");
    if (rawNotice) {
      rawNotice.style.display = state.metric === "value" ? "block" : "none";
    }

    // Sync figure style buttons
    document.querySelectorAll("[data-fig-style]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-fig-style") === state.figStyle);
    });

    const ws = document.getElementById("workspace");
    if (state.tab === "trends") renderTrendsView(ws);
    else if (state.tab === "rankings") renderRankingsView(ws);
    else if (state.tab === "radar") renderRadarView(ws);
    else if (state.tab === "scatter") renderScatterView(ws);
    else if (state.tab === "matrix") renderMatrixView(ws);
    else if (state.tab === "profile") renderProfileView(ws);
  }

  /* ========================================================================
     TAB 1: Multi-Year Trends & Trajectories (2021–2026)
     ======================================================================== */
  function renderTrendsView(ws) {
    const param = store.paramById[state.paramId] || store.paramById["GII"];
    const pal = seriesPalette();

    ws.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>[${escapeHtml(param.code)}] ${escapeHtml(param.name)} — Longitudinal Trajectory (${store.firstYear}–${store.latestYear})</h2>
            <p>${escapeHtml(metricLabel(state.metric))} across ${state.countries.length} selected ${state.countries.length === 1 ? "economy" : "economies"}</p>
          </div>
          <div class="card-toolbar">
            ${figureExportButtonsHTML("trends")}
          </div>
        </div>
        <div class="chart-controls-bar">
          <div class="inline-controls">
            <label>Benchmark Overlay:
              <select id="trends-benchmark" class="select-field" style="width:auto;padding:4px 8px">
                <option value="none" ${state.benchmark === "none" ? "selected" : ""}>None</option>
                <option value="median" ${state.benchmark === "median" ? "selected" : ""}>Global Median</option>
                <option value="mean" ${state.benchmark === "mean" ? "selected" : ""}>Global Mean</option>
                <option value="INC:HI" ${state.benchmark === "INC:HI" ? "selected" : ""}>High-Income Mean</option>
                <option value="INC:UM" ${state.benchmark === "INC:UM" ? "selected" : ""}>Upper-Middle Mean</option>
                <option value="INC:LM" ${state.benchmark === "INC:LM" ? "selected" : ""}>Lower-Middle Mean</option>
                <option value="INC:LI" ${state.benchmark === "INC:LI" ? "selected" : ""}>Low-Income Mean</option>
              </select>
            </label>
            <label>
              <input type="checkbox" id="trends-labels" ${state.showLabels ? "checked" : ""} />
              Direct Country Labels
            </label>
          </div>
          <div style="color:var(--text-muted);font-size:12px">Hover data points for Score, Rank &amp; Raw Value</div>
        </div>
        <div class="card-body">
          <div id="trends-chart-stage" class="chart-stage"></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Multi-Year Panel Summary Table (${store.firstYear}–${store.latestYear})</h2>
            <p>Values shown: ${escapeHtml(metricLabel(state.metric))} · Export wide matrix or tidy panel CSV</p>
          </div>
          <div class="card-toolbar">
            <button type="button" class="btn btn-sm" id="btn-trends-csv-wide">Download Wide CSV</button>
            <button type="button" class="btn btn-sm btn-primary" id="btn-trends-csv-long">Download Tidy Panel CSV</button>
          </div>
        </div>
        <div class="card-body">
          <div id="trends-table-wrap" class="table-wrapper"></div>
        </div>
      </section>
    `;

    const series = state.countries.map((iso, idx) => ({
      iso3: iso,
      name: store.getEconomyName(iso),
      color: pal[idx % pal.length],
      dash: seriesDash(idx),
      points: store.years.map((yr) => {
        const obs = store.getObs(yr, iso, param.id);
        return { year: yr, val: store.getMetricValue(obs, state.metric), obs };
      })
    }));

    let benchmarkSeries = null;
    if (state.benchmark !== "none" && state.metric !== "rank") {
      benchmarkSeries = {
        label: benchmarkName(state.benchmark),
        points: store.years.map((yr) => ({
          year: yr,
          val: store.getBenchmarkValue(yr, param.id, state.metric, state.benchmark)
        }))
      };
    }

    const chartStage = document.getElementById("trends-chart-stage");
    let renderedSvg = renderTimeSeriesChart(chartStage, {
      years: store.years,
      series,
      benchmarkSeries,
      metric: state.metric,
      yAxisLabel: `${param.code} — ${metricLabel(state.metric)}`,
      showLabels: state.showLabels
    });

    wireFigureExports(
      ws,
      () => renderedSvg,
      `gii_trends_${param.code}_${state.metric}_${store.firstYear}_${store.latestYear}`,
      {
        title: `[${param.code}] ${param.name} (${store.firstYear}-${store.latestYear})`,
        subtitle: `${metricLabel(state.metric)} | Selected Economies`,
        indicatorSource: param.source || "WIPO Global Innovation Index"
      }
    );

    document.getElementById("trends-benchmark").addEventListener("change", (e) => {
      state.benchmark = e.target.value;
      renderTrendsView(ws);
    });
    document.getElementById("trends-labels").addEventListener("change", (e) => {
      state.showLabels = e.target.checked;
      renderTrendsView(ws);
    });

    // Build Longitudinal Summary Table
    const tblWrap = document.getElementById("trends-table-wrap");
    if (!series.length) {
      tblWrap.innerHTML = `<div class="empty-state">Select countries in the left panel to populate the multi-year table.</div>`;
    } else {
      const dec = state.metric === "rank" ? 0 : 2;
      const rowsHtml = series
        .map((s) => {
          const validVals = s.points.map((p) => p.val).filter((v) => v != null);
          const firstPt = s.points.find((p) => p.val != null);
          const lastPt = s.points.slice().reverse().find((p) => p.val != null);
          let deltaHtml = "—";
          if (firstPt && lastPt && firstPt !== lastPt) {
            const diff = lastPt.val - firstPt.val;
            const good = state.metric === "rank" ? diff <= 0 : diff >= 0;
            const cls = diff === 0 ? "" : good ? "delta-pos" : "delta-neg";
            const sign = diff > 0 ? "+" : "";
            deltaHtml = `<span class="${cls}">${sign}${formatNum(diff, dec)}</span>`;
          }
          const avg = validVals.length
            ? formatNum(validVals.reduce((a, b) => a + b, 0) / validVals.length, 2)
            : "—";

          return `<tr>
            <td><strong>${escapeHtml(s.name)}</strong> <span class="country-meta-tag">(${escapeHtml(s.iso3)})</span></td>
            ${s.points
              .map(
                (p) =>
                  `<td class="num">${
                    p.val != null ? (state.metric === "rank" ? "#" + p.val : formatNum(p.val, dec)) : "—"
                  }</td>`
              )
              .join("")}
            <td class="num">${deltaHtml}</td>
            <td class="num">${avg}</td>
          </tr>`;
        })
        .join("");

      tblWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Economy</th>
              ${store.years.map((y) => `<th class="num">${y}</th>`).join("")}
              <th class="num">Net Δ</th>
              <th class="num">Mean</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }

    // CSV Downloads
    document.getElementById("btn-trends-csv-wide").addEventListener("click", () => {
      const headers = ["ISO3", "Economy", "Income_Group", "UN_Region", "Parameter_Code", "Parameter_Name", "Metric", ...store.years, "Net_Change", "Indicator_Source", "License_Usage_Note"];
      const csvRows = series.map((s) => {
        const mac = store.getMacro(state.year, s.iso3);
        const firstPt = s.points.find((p) => p.val != null);
        const lastPt = s.points.slice().reverse().find((p) => p.val != null);
        const diff = firstPt && lastPt ? Number((lastPt.val - firstPt.val).toFixed(4)) : "";
        return [
          s.iso3,
          s.name,
          mac.income,
          mac.region,
          param.code,
          param.name,
          state.metric,
          ...s.points.map((p) => (p.val != null ? p.val : "")),
          diff,
          param.source || "WIPO Global Innovation Index",
          CSV_LICENSE_NOTE
        ];
      });
      downloadCSV(`gii_trends_wide_${param.code}_${state.metric}`, headers, csvRows);
      showToast("Downloaded Wide CSV table.");
    });

    document.getElementById("btn-trends-csv-long").addEventListener("click", () => {
      const headers = ["Year", "ISO3", "Economy", "Income_Group", "UN_Region", "Parameter_Code", "Parameter_Name", "Score", "Rank", "Raw_Value", "Observation_Year", "Global_Strength_Weakness", "Indicator_Source", "License_Usage_Note"];
      const csvRows = [];
      series.forEach((s) => {
        s.points.forEach((p) => {
          const mac = store.getMacro(p.year, s.iso3);
          const o = p.obs || {};
          csvRows.push([
            p.year,
            s.iso3,
            s.name,
            mac.income,
            mac.region,
            param.code,
            param.name,
            o.score ?? "",
            o.rank ?? "",
            o.value ?? "",
            o.dataYear ?? "",
            o.swGlobal || "",
            param.source || "WIPO Global Innovation Index",
            CSV_LICENSE_NOTE
          ]);
        });
      });
      downloadCSV(`gii_trends_panel_${param.code}`, headers, csvRows);
      showToast("Downloaded Tidy Panel CSV.");
    });
  }

  /* ========================================================================
     TAB 2: Cross-Country Rankings & Shifts
     ======================================================================== */
  function renderRankingsView(ws) {
    const param = store.paramById[state.paramId] || store.paramById["GII"];
    const yr = state.year;
    const cmpYr = state.compareYear;

    // Collect filtered economies for year
    const allRows = [];
    store.economies.forEach((ec) => {
      const mac = store.getMacro(yr, ec.iso3);
      if (state.regionFilter !== "ALL" && mac.region !== state.regionFilter) return;
      if (state.incomeFilter !== "ALL" && mac.income !== state.incomeFilter) return;
      const obs = store.getObs(yr, ec.iso3, param.id);
      const val = store.getMetricValue(obs, state.metric);
      if (val == null) return;

      const cmpObs = cmpYr !== "none" ? store.getObs(cmpYr, ec.iso3, param.id) : null;
      const cmpVal = cmpObs ? store.getMetricValue(cmpObs, state.metric) : null;
      const highlighted = state.countries.includes(ec.iso3);

      let color = "#2563eb";
      if (state.figStyle === "mono") {
        color = highlighted ? "#0f172a" : "#64748b";
      } else if (state.colorBy === "region") {
        color = REGION_COLORS[mac.region] || "#2563eb";
      } else {
        color = INCOME_COLORS[mac.income] || "#2563eb";
      }

      allRows.push({
        iso3: ec.iso3,
        name: ec.name,
        income: mac.income,
        region: mac.region,
        gdppc: mac.gdpPerCapita,
        val,
        rank: obs.rank,
        score: obs.score,
        rawVal: obs.value,
        obs,
        cmpVal,
        delta: cmpVal != null ? val - cmpVal : null,
        color,
        highlighted
      });
    });

    // Default chart order: best first
    const chartSorted = allRows.slice().sort((a, b) =>
      state.metric === "rank" ? a.val - b.val : b.val - a.val
    );

    let chartRows = chartSorted;
    if (state.rankLimit === "SELECTED") {
      chartRows = chartSorted.filter((r) => r.highlighted);
    } else if (state.rankLimit !== "ALL") {
      chartRows = chartSorted.slice(0, Number(state.rankLimit) || 35);
    }

    const bVal = state.metric !== "rank" && state.benchmark !== "none"
      ? store.getBenchmarkValue(yr, param.id, state.metric, state.benchmark)
      : null;

    ws.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>[${escapeHtml(param.code)}] ${escapeHtml(param.name)} — ${yr} Cross-Country Comparison</h2>
            <p>Showing ${chartRows.length} of ${allRows.length} available economies${cmpYr !== "none" && cmpYr !== yr ? ` · Baseline markers: ${cmpYr}` : ""}</p>
          </div>
          <div class="card-toolbar">
            ${figureExportButtonsHTML("rankings")}
          </div>
        </div>
        <div class="chart-controls-bar">
          <div class="inline-controls">
            <label>Chart Scope:
              <select id="rank-limit" class="select-field" style="width:auto;padding:4px 8px">
                <option value="25" ${state.rankLimit === "25" ? "selected" : ""}>Top 25</option>
                <option value="35" ${state.rankLimit === "35" ? "selected" : ""}>Top 35</option>
                <option value="50" ${state.rankLimit === "50" ? "selected" : ""}>Top 50</option>
                <option value="SELECTED" ${state.rankLimit === "SELECTED" ? "selected" : ""}>Pinned Countries Only (${state.countries.length})</option>
                <option value="ALL" ${state.rankLimit === "ALL" ? "selected" : ""}>All Filtered (${allRows.length})</option>
              </select>
            </label>
            <label>Color Bars By:
              <select id="rank-colorby" class="select-field" style="width:auto;padding:4px 8px">
                <option value="income" ${state.colorBy === "income" ? "selected" : ""}>Income Group</option>
                <option value="region" ${state.colorBy === "region" ? "selected" : ""}>UN Region</option>
              </select>
            </label>
          </div>
          <div style="font-size:12px;color:var(--text-muted)">* indicates WIPO Global Strength</div>
        </div>
        <div class="card-body">
          <div id="rankings-chart-stage" class="chart-stage"></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Complete Sortable Rankings Table — ${yr} (${allRows.length} Economies)</h2>
            <p>Click any column header to sort · Highlighted rows indicate pinned countries</p>
          </div>
          <div class="card-toolbar">
            <button type="button" class="btn btn-sm btn-primary" id="btn-rankings-csv">Download Rankings CSV</button>
          </div>
        </div>
        <div class="card-body">
          <div id="rankings-table-wrap" class="table-wrapper"></div>
        </div>
      </section>
    `;

    const stage = document.getElementById("rankings-chart-stage");
    const renderedSvg = renderRankingsBarChart(stage, {
      rows: chartRows,
      metric: state.metric,
      year: yr,
      compareYear: cmpYr,
      benchmarkVal: bVal,
      benchmarkLabel: benchmarkName(state.benchmark),
      xAxisLabel: `${param.code} ${param.name} — ${metricLabel(state.metric)} (${yr})`
    });

    wireFigureExports(
      ws,
      () => renderedSvg,
      `gii_rankings_${param.code}_${yr}`,
      {
        title: `[${param.code}] ${param.name} — ${yr} Rankings`,
        subtitle: `${metricLabel(state.metric)}${cmpYr !== "none" && cmpYr !== yr ? ` (with ${cmpYr} baseline markers)` : ""}`,
        indicatorSource: param.source || "WIPO Global Innovation Index"
      }
    );

    document.getElementById("rank-limit").addEventListener("change", (e) => {
      state.rankLimit = e.target.value;
      renderRankingsView(ws);
    });
    document.getElementById("rank-colorby").addEventListener("change", (e) => {
      state.colorBy = e.target.value;
      renderRankingsView(ws);
    });

    function renderSortableTable() {
      const sorted = allRows.slice().sort((a, b) => {
        const av = a[rankingSort.col];
        const bv = b[rankingSort.col];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        if (typeof av === "string") {
          return rankingSort.asc ? av.localeCompare(bv) : bv.localeCompare(av);
        }
        return rankingSort.asc ? av - bv : bv - av;
      });

      const wrap = document.getElementById("rankings-table-wrap");
      const cmpHeader = cmpYr !== "none" && cmpYr !== yr ? `<th class="num" data-sort="delta">Δ vs ${cmpYr}</th>` : "";
      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th class="num" data-sort="rank">Rank</th>
              <th data-sort="name">Economy</th>
              <th data-sort="income">Income</th>
              <th data-sort="region">Region</th>
              <th class="num" data-sort="score">Score (0–100)</th>
              <th class="num" data-sort="rawVal">Raw Value</th>
              ${cmpHeader}
              <th class="num" data-sort="gdppc">GDP/cap (PPP$)</th>
              <th>Flag</th>
            </tr>
          </thead>
          <tbody>
            ${sorted
              .map((r) => {
                const swBadge =
                  r.obs.swGlobal === "S"
                    ? `<span class="badge badge-s">Strength</span>`
                    : r.obs.swGlobal === "W"
                    ? `<span class="badge badge-w">Weakness</span>`
                    : "";
                let dCell = "";
                if (cmpYr !== "none" && cmpYr !== yr) {
                  if (r.delta == null) dCell = `<td class="num">—</td>`;
                  else {
                    const good = state.metric === "rank" ? r.delta <= 0 : r.delta >= 0;
                    const cls = r.delta === 0 ? "" : good ? "delta-pos" : "delta-neg";
                    dCell = `<td class="num"><span class="${cls}">${r.delta > 0 ? "+" : ""}${formatNum(r.delta, state.metric === "rank" ? 0 : 2)}</span></td>`;
                  }
                }
                return `<tr class="${r.highlighted ? "row-highlight" : ""}">
                  <td class="num">${r.rank != null ? "#" + r.rank : "—"}</td>
                  <td><strong>${escapeHtml(r.name)}</strong> <span class="country-meta-tag">(${escapeHtml(r.iso3)})</span></td>
                  <td>${escapeHtml(r.income)}</td>
                  <td>${escapeHtml(r.region)}</td>
                  <td class="num">${formatNum(r.score, 2)}</td>
                  <td class="num">${formatNum(r.rawVal, 2)}</td>
                  ${dCell}
                  <td class="num">${formatNum(r.gdppc, 0)}</td>
                  <td>${swBadge}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      `;

      wrap.querySelectorAll("th[data-sort]").forEach((th) => {
        th.addEventListener("click", () => {
          const col = th.getAttribute("data-sort");
          if (rankingSort.col === col) rankingSort.asc = !rankingSort.asc;
          else {
            rankingSort.col = col;
            rankingSort.asc = col === "rank" || col === "name" || col === "income" || col === "region";
          }
          renderSortableTable();
        });
      });
    }

    renderSortableTable();

    document.getElementById("btn-rankings-csv").addEventListener("click", () => {
      const headers = [
        "Year", "ISO3", "Economy", "Income_Group", "UN_Region",
        "Parameter_Code", "Parameter_Name", "Rank", "Score", "Raw_Value",
        "Data_Year", "Compare_Year", "Compare_Metric_Value", "Delta",
        "GDP_Per_Capita_PPP", "Global_Strength_Weakness", "IncomeGroup_Strength_Weakness",
        "Indicator_Source", "License_Usage_Note"
      ];
      const csvRows = chartSorted.map((r) => [
        yr, r.iso3, r.name, r.income, r.region,
        param.code, param.name, r.rank ?? "", r.score ?? "", r.rawVal ?? "",
        r.obs.dataYear ?? "", cmpYr, r.cmpVal ?? "",
        r.delta != null ? Number(r.delta.toFixed(4)) : "",
        r.gdppc ?? "", r.obs.swGlobal, r.obs.swIncome,
        param.source || "WIPO Global Innovation Index",
        CSV_LICENSE_NOTE
      ]);
      downloadCSV(`gii_rankings_${param.code}_${yr}`, headers, csvRows);
      showToast("Downloaded Rankings CSV.");
    });
  }

  /* ========================================================================
     TAB 3: Pillar & Sub-Pillar Structural Radar
     ======================================================================== */
  function renderRadarView(ws) {
    const pal = seriesPalette();
    const axesParams = store.parameters.filter((p) => p.level === state.radarLevel);
    const axes = axesParams.map((p) => ({
      id: p.id,
      code: p.code,
      label: state.radarLevel === "Pillar" ? PILLAR_SHORT_NAMES[p.id] || `${p.code} ${p.name}` : `${p.code} ${p.name.slice(0, 18)}`
    }));

    const polygons = [];
    if (state.radarMode === "countries") {
      state.countries.slice(0, 6).forEach((iso, idx) => {
        polygons.push({
          label: `${store.getEconomyName(iso)} (${state.year})`,
          color: pal[idx % pal.length],
          dash: seriesDash(idx),
          values: axes.map((ax) => store.getObs(state.year, iso, ax.id)?.score ?? null),
          isBenchmark: false
        });
      });
      if (state.benchmark !== "none") {
        polygons.push({
          label: benchmarkName(state.benchmark),
          color: "#64748b",
          dash: "5,4",
          values: axes.map((ax) => store.getBenchmarkValue(state.year, ax.id, "score", state.benchmark)),
          isBenchmark: true
        });
      }
    } else {
      const fIso = state.focusCountry || state.countries[0] || "CHE";
      state.radarYears.forEach((ry, idx) => {
        polygons.push({
          label: `${store.getEconomyName(fIso)} — ${ry}`,
          color: pal[idx % pal.length],
          dash: seriesDash(idx),
          values: axes.map((ax) => store.getObs(ry, fIso, ax.id)?.score ?? null),
          isBenchmark: false
        });
      });
    }

    ws.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Innovation Ecosystem Structural Radar — ${state.radarLevel === "Pillar" ? "7 Core Pillars" : "21 Sub-Pillars"}</h2>
            <p>Normalized Scores (0–100) · ${state.radarMode === "countries" ? `Cross-Country Overlay (${state.year})` : `Multi-Year Structural Evolution (${store.getEconomyName(state.focusCountry)})`}</p>
          </div>
          <div class="card-toolbar">
            ${figureExportButtonsHTML("radar")}
          </div>
        </div>
        <div class="chart-controls-bar">
          <div class="inline-controls">
            <label>Mode:
              <select id="radar-mode" class="select-field" style="width:auto;padding:4px 8px">
                <option value="countries" ${state.radarMode === "countries" ? "selected" : ""}>Compare Pinned Countries (${state.year})</option>
                <option value="years" ${state.radarMode === "years" ? "selected" : ""}>Compare Years for One Economy</option>
              </select>
            </label>
            <label>Granularity:
              <select id="radar-level" class="select-field" style="width:auto;padding:4px 8px">
                <option value="Pillar" ${state.radarLevel === "Pillar" ? "selected" : ""}>7 Core Pillars</option>
                <option value="SubPillar" ${state.radarLevel === "SubPillar" ? "selected" : ""}>21 Sub-Pillars</option>
              </select>
            </label>
            ${
              state.radarMode === "years"
                ? `<label>Economy:
                    <select id="radar-focus-econ" class="select-field" style="width:auto;padding:4px 8px">
                      ${store.economies
                        .map((e) => `<option value="${e.iso3}" ${e.iso3 === state.focusCountry ? "selected" : ""}>${escapeHtml(e.name)} (${e.iso3})</option>`)
                        .join("")}
                    </select>
                  </label>`
                : ""
            }
          </div>
        </div>
        <div class="card-body">
          <div id="radar-chart-stage" class="chart-stage"></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Structural Pillar / Sub-Pillar Comparison Table</h2>
            <p>Scores (0–100) for all ${axes.length} structural dimensions</p>
          </div>
          <div class="card-toolbar">
            <button type="button" class="btn btn-sm btn-primary" id="btn-radar-csv">Download Radar CSV</button>
          </div>
        </div>
        <div class="card-body">
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Dimension</th>
                  ${polygons.map((p) => `<th class="num">${escapeHtml(p.label)}</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${axesParams
                  .map(
                    (axP, i) => `<tr>
                      <td><span class="badge badge-code">${escapeHtml(axP.code)}</span></td>
                      <td><strong>${escapeHtml(axP.name)}</strong></td>
                      ${polygons.map((p) => `<td class="num">${formatNum(p.values[i], 2)}</td>`).join("")}
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `;

    const stage = document.getElementById("radar-chart-stage");
    const renderedSvg = renderRadarChart(stage, { axes, polygons });

    wireFigureExports(
      ws,
      () => renderedSvg,
      `gii_radar_${state.radarLevel.toLowerCase()}_${state.year}`,
      {
        title: `GII ${state.radarLevel === "Pillar" ? "7-Pillar" : "21-Sub-Pillar"} Structural Profile`,
        subtitle: state.radarMode === "countries" ? `Edition ${state.year} (Scores 0-100)` : `${store.getEconomyName(state.focusCountry)} Across Editions`
      }
    );

    document.getElementById("radar-mode").addEventListener("change", (e) => {
      state.radarMode = e.target.value;
      renderRadarView(ws);
    });
    document.getElementById("radar-level").addEventListener("change", (e) => {
      state.radarLevel = e.target.value;
      renderRadarView(ws);
    });
    const focusSel = document.getElementById("radar-focus-econ");
    if (focusSel) {
      focusSel.addEventListener("change", (e) => {
        state.focusCountry = e.target.value;
        renderRadarView(ws);
      });
    }

    document.getElementById("btn-radar-csv").addEventListener("click", () => {
      const headers = ["Code", "Dimension", ...polygons.map((p) => p.label), "Indicator_Source", "License_Usage_Note"];
      const rows = axesParams.map((axP, i) => [
        axP.code,
        axP.name,
        ...polygons.map((p) => (p.values[i] != null ? p.values[i] : "")),
        axP.source || "WIPO Global Innovation Index",
        CSV_LICENSE_NOTE
      ]);
      downloadCSV(`gii_radar_${state.radarLevel.toLowerCase()}_${state.year}`, headers, rows);
      showToast("Downloaded Radar CSV.");
    });
  }

  /* ========================================================================
     TAB 4: Correlation & Innovation Frontier Lab (Scatter / Bubble)
     ======================================================================== */
  function renderScatterView(ws) {
    const yr = state.year;
    const xOptions = [
      { id: "MACRO.PPPPC", label: "[Macro] GDP per capita, PPP$ (International $)" },
      { id: "MACRO.PPPGDP", label: "[Macro] Total GDP, PPP$ (Billions)" },
      { id: "MACRO.POP", label: "[Macro] Population (Thousands)" },
      ...store.parameters.map((p) => ({ id: p.id, label: `[${p.code}] ${p.name}` }))
    ];
    const yOptions = store.parameters.map((p) => ({ id: p.id, label: `[${p.code}] ${p.name}` }));

    const xMeta = xOptions.find((o) => o.id === state.scatterX) || xOptions[0];
    const yMeta = yOptions.find((o) => o.id === state.scatterY) || yOptions[0];

    const points = [];
    store.economies.forEach((ec) => {
      const mac = store.getMacro(yr, ec.iso3);
      if (state.regionFilter !== "ALL" && mac.region !== state.regionFilter) return;
      if (state.incomeFilter !== "ALL" && mac.income !== state.incomeFilter) return;

      const xObs = store.getObs(yr, ec.iso3, state.scatterX);
      const yObs = store.getObs(yr, ec.iso3, state.scatterY);
      const rawX = xObs ? (state.scatterX.startsWith("MACRO.") ? xObs.value : xObs.score ?? xObs.value) : null;
      const rawY = yObs ? (yObs.score ?? yObs.value) : null;
      if (rawX == null || rawY == null) return;
      if (state.scatterLogX && rawX <= 0) return;

      const xVal = state.scatterLogX ? Math.log10(rawX) : rawX;
      const sizeVal =
        state.scatterSize === "pop"
          ? mac.pop
          : state.scatterSize === "gdp"
          ? mac.gdpPpp
          : null;

      let color = "#2563eb";
      let groupLabel = "";
      if (state.figStyle === "mono") {
        color = state.countries.includes(ec.iso3) ? "#0f172a" : "#64748b";
        groupLabel = `${store.meta.income_groups?.[mac.income] || mac.income} · ${store.meta.regions?.[mac.region] || mac.region}`;
      } else if (state.colorBy === "region") {
        color = REGION_COLORS[mac.region] || "#2563eb";
        groupLabel = store.meta.regions?.[mac.region] || mac.region;
      } else {
        color = INCOME_COLORS[mac.income] || "#2563eb";
        groupLabel = store.meta.income_groups?.[mac.income] || mac.income;
      }

      points.push({
        iso3: ec.iso3,
        name: ec.name,
        income: mac.income,
        region: mac.region,
        rawX,
        x: xVal,
        y: rawY,
        sizeVal,
        color,
        groupLabel,
        highlighted: state.countries.includes(ec.iso3)
      });
    });

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const reg = olsRegression(xs, ys);
    const rPearson = pearsonR(xs, ys);
    const rSpearman = spearmanRho(points.map((p) => p.rawX), ys);

    const legendGroups =
      state.figStyle === "mono"
        ? [{ label: "Pinned Economies", color: "#0f172a" }, { label: "Other Economies", color: "#64748b" }]
        : state.colorBy === "region"
        ? Object.entries(REGION_COLORS).map(([k, c]) => ({ label: k, color: c }))
        : ["HI", "UM", "LM", "LI"].map((k) => ({ label: store.meta.income_groups?.[k] || k, color: INCOME_COLORS[k] }));

    ws.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Bivariate Correlation &amp; Innovation Frontier Lab (${yr})</h2>
            <p>Pinned countries in the sidebar are automatically highlighted and labeled on the scatter plot</p>
          </div>
          <div class="card-toolbar">
            ${figureExportButtonsHTML("scatter")}
          </div>
        </div>
        <div class="chart-controls-bar">
          <div class="inline-controls">
            <span style="font-weight:700;color:var(--text-muted)">Presets:</span>
            <button type="button" class="preset-btn" data-scat-preset="gdp-gii">GDP/cap vs GII Frontier</button>
            <button type="button" class="preset-btn" data-scat-preset="in-out">Inputs vs Outputs Efficiency</button>
            <button type="button" class="preset-btn" data-scat-preset="rd-pat">GERD (% GDP) vs PCT Patents</button>
          </div>
          <div class="inline-controls">
            <label>Bubble Size:
              <select id="scat-size" class="select-field" style="width:auto;padding:3px 7px">
                <option value="pop" ${state.scatterSize === "pop" ? "selected" : ""}>Population</option>
                <option value="gdp" ${state.scatterSize === "gdp" ? "selected" : ""}>GDP (PPP$)</option>
                <option value="uniform" ${state.scatterSize === "uniform" ? "selected" : ""}>Uniform</option>
              </select>
            </label>
            <label>Color:
              <select id="scat-color" class="select-field" style="width:auto;padding:3px 7px">
                <option value="income" ${state.colorBy === "income" ? "selected" : ""}>Income Group</option>
                <option value="region" ${state.colorBy === "region" ? "selected" : ""}>UN Region</option>
              </select>
            </label>
          </div>
        </div>
        <div class="card-body">
          <div class="field-row" style="margin-bottom:12px">
            <div class="field-group">
              <label>X-Axis Parameter
                <span style="font-weight:400;margin-left:8px">
                  <input type="checkbox" id="scat-logx" ${state.scatterLogX ? "checked" : ""} /> Log10 Scale
                </span>
              </label>
              <select id="scat-x" class="select-field">
                ${xOptions.map((o) => `<option value="${escapeHtml(o.id)}" ${o.id === state.scatterX ? "selected" : ""}>${escapeHtml(o.label)}</option>`).join("")}
              </select>
            </div>
            <div class="field-group">
              <label>Y-Axis Parameter (Score 0–100)</label>
              <select id="scat-y" class="select-field">
                ${yOptions.map((o) => `<option value="${escapeHtml(o.id)}" ${o.id === state.scatterY ? "selected" : ""}>${escapeHtml(o.label)}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="stats-strip">
            <span class="stat-item">Economies (N): <strong>${points.length}</strong></span>
            <span class="stat-item">Pearson r: <strong>${formatNum(rPearson, 3)}</strong></span>
            <span class="stat-item">Spearman ρ: <strong>${formatNum(rSpearman, 3)}</strong></span>
            <span class="stat-item">OLS R²: <strong>${reg ? formatNum(reg.r2, 3) : "—"}</strong></span>
            <span class="stat-item">Frontier Fit: <strong>${reg ? `Y = ${formatNum(reg.intercept, 2)} ${reg.slope >= 0 ? "+" : "-"} ${formatNum(Math.abs(reg.slope), 2)}·${state.scatterLogX ? "log10(X)" : "X"}` : "—"}</strong></span>
          </div>

          <div id="scatter-chart-stage" class="chart-stage"></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Frontier Residuals &amp; Bivariate Data Table (${yr})</h2>
            <p>Positive residuals indicate economies outperforming the OLS expectation line</p>
          </div>
          <div class="card-toolbar">
            <button type="button" class="btn btn-sm btn-primary" id="btn-scatter-csv">Download Scatter &amp; Residuals CSV</button>
          </div>
        </div>
        <div class="card-body">
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Economy</th>
                  <th>Income</th>
                  <th class="num">X Value</th>
                  <th class="num">Y Score</th>
                  <th class="num">Expected Y (OLS)</th>
                  <th class="num">Residual (Y − Ŷ)</th>
                </tr>
              </thead>
              <tbody>
                ${points
                  .slice()
                  .sort((a, b) => {
                    const ra = reg ? a.y - reg.predict(a.x) : a.y;
                    const rb = reg ? b.y - reg.predict(b.x) : b.y;
                    return rb - ra;
                  })
                  .map((p) => {
                    const yhat = reg ? reg.predict(p.x) : null;
                    const res = yhat != null ? p.y - yhat : null;
                    return `<tr class="${p.highlighted ? "row-highlight" : ""}">
                      <td><strong>${escapeHtml(p.name)}</strong> <span class="country-meta-tag">(${escapeHtml(p.iso3)})</span></td>
                      <td>${escapeHtml(p.income)}</td>
                      <td class="num">${formatNum(p.rawX, 2)}</td>
                      <td class="num">${formatNum(p.y, 2)}</td>
                      <td class="num">${formatNum(yhat, 2)}</td>
                      <td class="num"><span class="${res >= 0 ? "delta-pos" : "delta-neg"}">${res != null ? (res >= 0 ? "+" : "") + formatNum(res, 2) : "—"}</span></td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `;

    const xAxisTitle = `${xMeta.label}${state.scatterLogX ? " [Log10 Scale]" : ""}`;
    const yAxisTitle = `${yMeta.label} (Score)`;

    const renderedSvg = renderScatterChart(document.getElementById("scatter-chart-stage"), {
      points,
      logX: state.scatterLogX,
      xLabel: xAxisTitle,
      yLabel: yAxisTitle,
      regression: reg,
      showParityLine: state.scatterX === "IN" && state.scatterY === "OUT",
      legendGroups
    });

    const xParamSrc = store.paramById[state.scatterX]?.source || "IMF / World Bank / UNSD (via WIPO GII)";
    const yParamSrc = store.paramById[state.scatterY]?.source || "WIPO Global Innovation Index";

    wireFigureExports(
      ws,
      () => renderedSvg,
      `gii_scatter_${yr}`,
      {
        title: `GII Bivariate Frontier (${yr}): ${yMeta.label}`,
        subtitle: `vs ${xAxisTitle} | N=${points.length}, r=${formatNum(rPearson, 3)}, R2=${reg ? formatNum(reg.r2, 3) : "—"}`,
        indicatorSource: `${yParamSrc}`
      }
    );

    ws.querySelectorAll("[data-scat-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pr = btn.getAttribute("data-scat-preset");
        if (pr === "gdp-gii") {
          state.scatterX = "MACRO.PPPPC";
          state.scatterY = "GII";
          state.scatterLogX = true;
        } else if (pr === "in-out") {
          state.scatterX = "IN";
          state.scatterY = "OUT";
          state.scatterLogX = false;
        } else if (pr === "rd-pat") {
          state.scatterX = "IN.2.3.2";
          state.scatterY = "OUT.6.1.2";
          state.scatterLogX = false;
        }
        renderScatterView(ws);
      });
    });

    document.getElementById("scat-x").addEventListener("change", (e) => {
      state.scatterX = e.target.value;
      renderScatterView(ws);
    });
    document.getElementById("scat-y").addEventListener("change", (e) => {
      state.scatterY = e.target.value;
      renderScatterView(ws);
    });
    document.getElementById("scat-logx").addEventListener("change", (e) => {
      state.scatterLogX = e.target.checked;
      renderScatterView(ws);
    });
    document.getElementById("scat-size").addEventListener("change", (e) => {
      state.scatterSize = e.target.value;
      renderScatterView(ws);
    });
    document.getElementById("scat-color").addEventListener("change", (e) => {
      state.colorBy = e.target.value;
      renderScatterView(ws);
    });

    document.getElementById("btn-scatter-csv").addEventListener("click", () => {
      const headers = [
        "Year", "ISO3", "Economy", "Income_Group", "UN_Region",
        "X_Parameter", "X_Value", "X_Source",
        "Y_Parameter", "Y_Score", "Y_Source",
        "OLS_Expected_Y", "OLS_Residual", "License_Usage_Note"
      ];
      const rows = points.map((p) => {
        const yhat = reg ? reg.predict(p.x) : null;
        return [
          yr, p.iso3, p.name, p.income, p.region,
          xMeta.label, p.rawX, xParamSrc,
          yMeta.label, p.y, yParamSrc,
          yhat != null ? Number(yhat.toFixed(4)) : "",
          yhat != null ? Number((p.y - yhat).toFixed(4)) : "",
          CSV_LICENSE_NOTE
        ];
      });
      downloadCSV(`gii_frontier_${yr}`, headers, rows);
      showToast("Downloaded Scatter & Residuals CSV.");
    });
  }

  /* ========================================================================
     TAB 5: Multi-Parameter Heatmap & Custom Query Builder
     ======================================================================== */
  function renderMatrixView(ws) {
    const yr = state.year;
    const selectedEcons = (state.countries.length ? state.countries : ["CHE", "SWE", "USA", "KOR", "SGP", "CHN", "DEU"])
      .map((iso) => store.econByIso[iso])
      .filter(Boolean);

    const selectedParams = state.matrixParams
      .map((pid) => store.paramById[pid])
      .filter(Boolean);

    const cells = selectedParams.map((pm) =>
      selectedEcons.map((ec) => {
        const obs = store.getObs(yr, ec.iso3, pm.id);
        return { val: store.getMetricValue(obs, state.metric), obs };
      })
    );

    ws.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Multi-Parameter × Economy Heatmap Matrix (${yr})</h2>
            <p>${selectedParams.length} parameters across ${selectedEcons.length} pinned economies · ${escapeHtml(metricLabel(state.metric))}</p>
          </div>
          <div class="card-toolbar">
            ${figureExportButtonsHTML("matrix")}
          </div>
        </div>
        <div class="chart-controls-bar">
          <div class="inline-controls">
            <span style="font-weight:700;color:var(--text-muted)">Parameter Bundle:</span>
            ${Object.keys(MATRIX_PRESETS)
              .map((k) => `<button type="button" class="preset-btn" data-mat-preset="${escapeHtml(k)}">${escapeHtml(k)}</button>`)
              .join("")}
            <button type="button" class="preset-btn" id="btn-add-current-param">+ Add Current Sidebar Parameter</button>
          </div>
        </div>
        <div class="card-body">
          <div id="matrix-chart-stage" class="chart-stage"></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Custom Multi-Year / Multi-Parameter Data Extract</h2>
            <p>Export the selected parameters &amp; countries for ${yr} (Wide CSV) or across all editions ${store.firstYear}–${store.latestYear} (Full Panel CSV)</p>
          </div>
          <div class="card-toolbar">
            <button type="button" class="btn btn-sm" id="btn-matrix-wide-csv">Download ${yr} Matrix CSV</button>
            <button type="button" class="btn btn-sm btn-primary" id="btn-matrix-panel-csv">Download Full ${store.firstYear}–${store.latestYear} Panel CSV</button>
          </div>
        </div>
        <div class="card-body">
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Parameter</th>
                  ${selectedEcons.map((e) => `<th class="num">${escapeHtml(e.iso3)}</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${selectedParams
                  .map(
                    (pm, rIdx) => `<tr>
                      <td><span class="badge badge-code">${escapeHtml(pm.code)}</span></td>
                      <td><strong>${escapeHtml(pm.name)}</strong></td>
                      ${cells[rIdx]
                        .map((c) => `<td class="num">${c.val != null ? (state.metric === "rank" ? "#" + c.val : formatNum(c.val, 1)) : "—"}</td>`)
                        .join("")}
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `;

    const renderedSvg = renderHeatmapChart(document.getElementById("matrix-chart-stage"), {
      economies: selectedEcons,
      params: selectedParams,
      cells,
      metric: state.metric,
      mono: state.figStyle === "mono"
    });

    wireFigureExports(
      ws,
      () => renderedSvg,
      `gii_heatmap_${yr}_${state.metric}`,
      {
        title: `GII Multi-Parameter Comparison Matrix (${yr})`,
        subtitle: `${metricLabel(state.metric)} across ${selectedEcons.length} Economies`
      }
    );

    ws.querySelectorAll("[data-mat-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-mat-preset");
        if (MATRIX_PRESETS[key]) {
          state.matrixParams = MATRIX_PRESETS[key].filter((id) => store.paramById[id]);
          renderMatrixView(ws);
        }
      });
    });

    document.getElementById("btn-add-current-param").addEventListener("click", () => {
      if (!state.matrixParams.includes(state.paramId)) {
        state.matrixParams.push(state.paramId);
        renderMatrixView(ws);
        showToast(`Added ${store.paramById[state.paramId]?.code} to matrix.`);
      } else {
        showToast("Parameter is already in the matrix.");
      }
    });

    document.getElementById("btn-matrix-wide-csv").addEventListener("click", () => {
      const headers = ["Year", "Parameter_Code", "Parameter_Name", "Level", "Metric", ...selectedEcons.map((e) => `${e.name} (${e.iso3})`), "Indicator_Source", "License_Usage_Note"];
      const rows = selectedParams.map((pm, rIdx) => [
        yr, pm.code, pm.name, pm.level, state.metric,
        ...cells[rIdx].map((c) => (c.val != null ? c.val : "")),
        pm.source || "WIPO Global Innovation Index",
        CSV_LICENSE_NOTE
      ]);
      downloadCSV(`gii_matrix_${yr}_${state.metric}`, headers, rows);
      showToast(`Downloaded ${yr} Matrix CSV.`);
    });

    document.getElementById("btn-matrix-panel-csv").addEventListener("click", () => {
      const headers = ["Year", "ISO3", "Economy", "Income_Group", "UN_Region", "Parameter_Code", "Parameter_Name", "Level", "Score", "Rank", "Raw_Value", "Data_Year", "Indicator_Source", "License_Usage_Note"];
      const rows = [];
      store.years.forEach((y) => {
        selectedEcons.forEach((ec) => {
          const mac = store.getMacro(y, ec.iso3);
          selectedParams.forEach((pm) => {
            const o = store.getObs(y, ec.iso3, pm.id);
            if (!o) return;
            rows.push([
              y, ec.iso3, ec.name, mac.income, mac.region,
              pm.code, pm.name, pm.level,
              o.score ?? "", o.rank ?? "", o.value ?? "", o.dataYear ?? "",
              pm.source || "WIPO Global Innovation Index",
              CSV_LICENSE_NOTE
            ]);
          });
        });
      });
      downloadCSV(`gii_custom_panel_${store.firstYear}_${store.latestYear}`, headers, rows);
      showToast(`Downloaded ${rows.length}-row Multi-Year Panel CSV.`);
    });
  }

  /* ========================================================================
     TAB 6: Country Deep-Dive Scorecard & Parameter Dictionary
     ======================================================================== */
  function renderProfileView(ws) {
    const fIso = store.econByIso[state.focusCountry] ? state.focusCountry : state.countries[0] || "CHE";
    state.focusCountry = fIso;
    const yr = state.year;
    const econName = store.getEconomyName(fIso);
    const mac = store.getMacro(yr, fIso);

    const giiObs = store.getObs(yr, fIso, "GII");
    const giiFirst = store.getObs(store.firstYear, fIso, "GII");
    const inObs = store.getObs(yr, fIso, "IN");
    const outObs = store.getObs(yr, fIso, "OUT");
    const effObs = store.getObs(yr, fIso, "DERIVED.EFFICIENCY");

    const rankShift =
      giiObs?.rank != null && giiFirst?.rank != null ? giiFirst.rank - giiObs.rank : null;

    // Collect strengths & weaknesses in current year
    const strengths = [];
    const weaknesses = [];
    store.parameters.forEach((p) => {
      if (p.level !== "Indicator") return;
      const o = store.getObs(yr, fIso, p.id);
      if (!o) return;
      if (o.swGlobal === "S" || o.swIncome === "S") {
        strengths.push({ p, o });
      }
      if (o.swGlobal === "W" || o.swIncome === "W") {
        weaknesses.push({ p, o });
      }
    });

    ws.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Economy Innovation Scorecard — ${escapeHtml(econName)} (${escapeHtml(fIso)}) · ${yr}</h2>
            <p>${escapeHtml(store.meta.income_groups?.[mac.income] || mac.income)} · ${escapeHtml(store.meta.regions?.[mac.region] || mac.region)}</p>
          </div>
          <div class="card-toolbar">
            <select id="profile-econ-select" class="select-field" style="width:auto">
              ${store.economies
                .map((e) => `<option value="${e.iso3}" ${e.iso3 === fIso ? "selected" : ""}>${escapeHtml(e.name)} (${e.iso3})</option>`)
                .join("")}
            </select>
            <button type="button" class="btn btn-sm btn-primary" id="btn-profile-csv">Download Full Country Dossier CSV (${store.firstYear}–${store.latestYear})</button>
          </div>
        </div>
        <div class="card-body">
          <div class="kpi-grid" style="margin-bottom:16px">
            <div class="kpi-card">
              <span class="kpi-label">Overall GII (${yr})</span>
              <span class="kpi-value">${giiObs?.rank != null ? "#" + giiObs.rank : "—"} <small style="font-size:14px;font-weight:600;color:var(--text-muted)">(${formatNum(giiObs?.score, 1)})</small></span>
              <span class="kpi-sub">
                ${
                  rankShift != null
                    ? `<span class="${rankShift >= 0 ? "delta-pos" : "delta-neg"}">${rankShift >= 0 ? "▲ +" + rankShift : "▼ " + rankShift} ranks</span> since ${store.firstYear}`
                    : `Edition ${yr}`
                }
              </span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">Innovation Inputs</span>
              <span class="kpi-value">${inObs?.rank != null ? "#" + inObs.rank : "—"}</span>
              <span class="kpi-sub">Score: ${formatNum(inObs?.score, 2)}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">Innovation Outputs</span>
              <span class="kpi-value">${outObs?.rank != null ? "#" + outObs.rank : "—"}</span>
              <span class="kpi-sub">Score: ${formatNum(outObs?.score, 2)}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">Output / Input Ratio</span>
              <span class="kpi-value">${formatNum(effObs?.value, 2)}</span>
              <span class="kpi-sub">Efficiency Rank: ${effObs?.rank != null ? "#" + effObs.rank : "—"}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">GDP per Capita (PPP$)</span>
              <span class="kpi-value">$${formatNum(mac.gdpPerCapita, 0)}</span>
              <span class="kpi-sub">Pop: ${mac.pop != null ? formatNum(mac.pop / 1000, 2) + "M" : "—"}</span>
            </div>
          </div>

          <div class="sw-grid">
            <div class="sw-box">
              <h4><span class="badge badge-s">★ Strengths (${strengths.length})</span> Official WIPO Strengths in ${yr}</h4>
              ${
                strengths.length
                  ? `<ul class="sw-list">
                      ${strengths
                        .map(
                          ({ p, o }) => `<li>
                            <span><strong>${escapeHtml(p.code)}</strong> ${escapeHtml(p.name)}</span>
                            <span style="white-space:nowrap;font-family:var(--font-mono)">#${o.rank ?? "—"} (${formatNum(o.score, 1)})</span>
                          </li>`
                        )
                        .join("")}
                    </ul>`
                  : `<div style="color:var(--text-muted);font-size:12.5px">No flagged strengths recorded for ${yr}.</div>`
              }
            </div>
            <div class="sw-box">
              <h4><span class="badge badge-w">▼ Weaknesses (${weaknesses.length})</span> Official WIPO Weaknesses in ${yr}</h4>
              ${
                weaknesses.length
                  ? `<ul class="sw-list">
                      ${weaknesses
                        .map(
                          ({ p, o }) => `<li>
                            <span><strong>${escapeHtml(p.code)}</strong> ${escapeHtml(p.name)}</span>
                            <span style="white-space:nowrap;font-family:var(--font-mono)">#${o.rank ?? "—"} (${formatNum(o.score, 1)})</span>
                          </li>`
                        )
                        .join("")}
                    </ul>`
                  : `<div style="color:var(--text-muted);font-size:12.5px">No flagged weaknesses recorded for ${yr}.</div>`
              }
            </div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Complete 128-Parameter Hierarchical Profile &amp; Dictionary — ${escapeHtml(econName)} (${yr})</h2>
            <p>Click any row to inspect that parameter in Multi-Year Trends · Sparklines show ${store.firstYear}–${store.latestYear} score trajectory</p>
          </div>
          <div class="card-toolbar">
            <input type="search" id="profile-param-filter" class="input-field" style="width:230px" placeholder="Filter indicators or definitions…" value="${escapeHtml(profileSearch)}" />
          </div>
        </div>
        <div class="card-body">
          <div id="profile-table-wrap" class="table-wrapper"></div>
        </div>
      </section>
    `;

    document.getElementById("profile-econ-select").addEventListener("change", (e) => {
      state.focusCountry = e.target.value;
      if (!state.countries.includes(state.focusCountry)) {
        state.countries.unshift(state.focusCountry);
        renderCountrySidebar();
      }
      renderProfileView(ws);
    });

    function renderDictTable() {
      const q = profileSearch.trim().toLowerCase();
      const rows = store.parameters.filter((p) => {
        if (!q) return true;
        return `${p.code} ${p.name} ${p.description} ${p.source}`.toLowerCase().includes(q);
      });

      const wrap = document.getElementById("profile-table-wrap");
      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Parameter &amp; Methodological Definition</th>
              <th>Level</th>
              <th class="num">${yr} Score</th>
              <th class="num">${yr} Rank</th>
              <th class="num">Raw Value</th>
              <th>${store.firstYear}–${store.latestYear} Trend</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((p) => {
                const o = store.getObs(yr, fIso, p.id);
                const sparkVals = store.years.map((y) => store.getObs(y, fIso, p.id)?.score ?? null);
                const descSnippet = p.description
                  ? `<div style="font-size:11.5px;color:var(--text-muted);font-weight:400;margin-top:2px;max-width:520px">${escapeHtml(
                      p.description.length > 140 ? p.description.slice(0, 138) + "…" : p.description
                    )}</div>`
                  : "";
                return `<tr class="hier-${p.level}" data-jump-param="${escapeHtml(p.id)}" style="cursor:pointer" title="Click to open in Trends view">
                  <td><span class="badge badge-code">${escapeHtml(p.code)}</span></td>
                  <td><div>${escapeHtml(p.name)}</div>${descSnippet}</td>
                  <td><span style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(p.level)}</span></td>
                  <td class="num">${formatNum(o?.score, 2)}</td>
                  <td class="num">${o?.rank != null ? "#" + o.rank : "—"}</td>
                  <td class="num">${formatNum(o?.value, 2)}</td>
                  <td>${buildSparklineHTML(sparkVals, false)}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      `;

      wrap.querySelectorAll("[data-jump-param]").forEach((tr) => {
        tr.addEventListener("click", () => {
          const pid = tr.getAttribute("data-jump-param");
          state.paramId = pid;
          state.levelFilter = "ALL";
          state.pillarFilter = "ALL";
          document.getElementById("level-filter").value = "ALL";
          document.getElementById("pillar-filter").value = "ALL";
          populateParameterSelect();
          state.tab = "trends";
          renderWorkspace();
        });
      });
    }

    renderDictTable();

    document.getElementById("profile-param-filter").addEventListener("input", (e) => {
      profileSearch = e.target.value;
      renderDictTable();
    });

    document.getElementById("btn-profile-csv").addEventListener("click", () => {
      const headers = [
        "ISO3", "Economy", "Parameter_Code", "Parameter_Name", "Level", "Pillar",
        ...store.years.flatMap((y) => [`${y}_Score`, `${y}_Rank`, `${y}_RawValue`]),
        "Indicator_Source", "Description", "License_Usage_Note"
      ];
      const rows = store.parameters.map((p) => [
        fIso,
        econName,
        p.code,
        p.name,
        p.level,
        p.pillar,
        ...store.years.flatMap((y) => {
          const o = store.getObs(y, fIso, p.id);
          return [o?.score ?? "", o?.rank ?? "", o?.value ?? ""];
        }),
        p.source || "WIPO Global Innovation Index",
        p.description || "",
        CSV_LICENSE_NOTE
      ]);
      downloadCSV(`gii_country_dossier_${fIso}_${store.firstYear}_${store.latestYear}`, headers, rows);
      showToast(`Downloaded complete ${econName} dossier CSV.`);
    });
  }

  /* ========================================================================
     Global Event Listeners & Initialization
     ======================================================================== */
  function bindGlobalEvents() {
    // Tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tab = btn.getAttribute("data-tab");
        renderWorkspace();
      });
    });

    // Parameter filters
    document.getElementById("level-filter").addEventListener("change", (e) => {
      state.levelFilter = e.target.value;
      populateParameterSelect();
      renderWorkspace();
    });
    document.getElementById("pillar-filter").addEventListener("change", (e) => {
      state.pillarFilter = e.target.value;
      populateParameterSelect();
      renderWorkspace();
    });
    document.getElementById("param-search").addEventListener("input", () => {
      populateParameterSelect();
      renderWorkspace();
    });
    document.getElementById("param-select").addEventListener("change", (e) => {
      if (e.target.value) {
        state.paramId = e.target.value;
        renderParameterInfoBox();
        renderWorkspace();
      }
    });

    // Metric toggle
    document.querySelectorAll("[data-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.metric = btn.getAttribute("data-metric");
        renderWorkspace();
      });
    });

    // Years
    document.getElementById("year-select").addEventListener("change", (e) => {
      state.year = e.target.value;
      renderWorkspace();
    });
    document.getElementById("compare-year-select").addEventListener("change", (e) => {
      state.compareYear = e.target.value;
      renderWorkspace();
    });

    // Geography & Country search
    document.getElementById("region-filter").addEventListener("change", (e) => {
      state.regionFilter = e.target.value;
      renderCountrySidebar();
      renderWorkspace();
    });
    document.getElementById("income-filter").addEventListener("change", (e) => {
      state.incomeFilter = e.target.value;
      renderCountrySidebar();
      renderWorkspace();
    });
    document.getElementById("country-search").addEventListener("input", () => {
      renderCountrySidebar();
    });

    // Figure style (Color vs Print B&W)
    document.querySelectorAll("[data-fig-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.figStyle = btn.getAttribute("data-fig-style");
        renderCountrySidebar();
        renderWorkspace();
      });
    });

    // Theme toggle
    document.getElementById("btn-theme-toggle").addEventListener("click", () => {
      const html = document.documentElement;
      const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      document.getElementById("btn-theme-toggle").textContent = next === "dark" ? "Light Theme" : "Dark Theme";
      renderWorkspace();
    });

    // Copy Permalink
    document.getElementById("btn-share-link").addEventListener("click", () => {
      syncUrlHash();
      const url = window.location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast("Copied shareable view URL to clipboard!"));
      } else {
        showToast("URL updated in address bar!");
      }
    });

    // Citation, License & Data Modal + Custom JSON Import
    const modal = document.getElementById("data-modal");
    document.getElementById("btn-data-info").addEventListener("click", () => {
      modal.classList.add("open");
    });
    const footerCiteBtn = document.getElementById("btn-footer-cite");
    if (footerCiteBtn) {
      footerCiteBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        modal.classList.add("open");
      });
    }
    const copyApaBtn = document.getElementById("btn-copy-apa");
    if (copyApaBtn) {
      copyApaBtn.addEventListener("click", () => {
        const apa = document.getElementById("apa-citation-text")?.textContent || "";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(apa).then(() => showToast("Copied APA citation to clipboard!"));
        }
      });
    }
    const copyBibBtn = document.getElementById("btn-copy-bibtex");
    if (copyBibBtn) {
      copyBibBtn.addEventListener("click", () => {
        const bib = [
          "@misc{wipo_gii_datasets_2021_2026,",
          "  author       = {{World Intellectual Property Organization (WIPO)}},",
          "  title        = {Global Innovation Index Datasets (2021--2026 Editions)},",
          "  year         = {2026},",
          "  publisher    = {WIPO Knowledge Repository},",
          "  doi          = {10.34667/tind.60635},",
          "  url          = {https://doi.org/10.34667/tind.60635},",
          "  note         = {Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Additional editions: 10.34667/tind.58882, 10.34667/tind.50205, 10.34667/tind.49356, 10.34667/tind.50141, 10.34667/tind.49355}",
          "}"
        ].join("\n");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(bib).then(() => showToast("Copied BibTeX citation to clipboard!"));
        }
      });
    }
    const copyAppBtn = document.getElementById("btn-copy-app-cite");
    if (copyAppBtn) {
      copyAppBtn.addEventListener("click", () => {
        const appRef =
          "Jarrín-V., P. (2026). Global Innovation Index (GII) Explorer: Cross-Country & Longitudinal Parameter Workbench [Computer software]. GitHub. https://github.com/PJV-Ecu/Global-Innovation-Index-Explorer";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(appRef).then(() => showToast("Copied software citation to clipboard!"));
        }
      });
    }
    document.getElementById("btn-close-modal").addEventListener("click", () => {
      modal.classList.remove("open");
    });
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) modal.classList.remove("open");
    });

    document.getElementById("custom-json-upload").addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed.parameters || !parsed.economies || !parsed.data) {
            throw new Error("Invalid schema: expected { parameters, economies, data }.");
          }
          store.loadDataset(parsed);
          populateStaticControls();
          populateParameterSelect();
          renderCountrySidebar();
          renderWorkspace();
          modal.classList.remove("open");
          showToast(`Loaded custom dataset (${store.economies.length} economies).`);
        } catch (err) {
          showToast("Upload error: " + err.message);
        }
      };
      reader.readAsText(file);
    });
  }

  function init() {
    if (!window.GII_DATASET) {
      document.getElementById("workspace").innerHTML =
        `<div class="card"><div class="card-body"><div class="empty-state">Dataset failed to load. Please verify <code>data/gii_dataset.js</code> exists.</div></div></div>`;
      return;
    }
    store = new GIIDataStore(window.GII_DATASET);
    decodeHashState(window.location.hash, state);

    // Ensure valid year & parameter after hash load
    if (!store.years.includes(String(state.year))) state.year = store.latestYear;
    if (!store.paramById[state.paramId]) state.paramId = "GII";
    state.countries = state.countries.filter((iso) => store.econByIso[iso]);
    if (!state.countries.length) state.countries = ["CHE", "USA", "CHN", "KOR", "DEU", "BRA"];

    populateStaticControls();
    populateParameterSelect();
    renderCountrySidebar();
    bindGlobalEvents();
    renderWorkspace();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
