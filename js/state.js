/* ==========================================================================
   js/state.js — Dataset Indexing, Statistics, Benchmarks & URL Permalink State
   ========================================================================== */
(function () {
  "use strict";

  const PALETTE_COLOR = [
    "#1d4ed8", // Cobalt Blue
    "#d97706", // Ochre / Amber
    "#059669", // Emerald Teal
    "#dc2626", // Vermilion Red
    "#7c3aed", // Royal Violet
    "#0891b2", // Cyan
    "#db2777", // Magenta
    "#4f46e5", // Indigo
    "#65a30d", // Olive Green
    "#ea580c", // Burnt Orange
    "#0f766e", // Deep Teal
    "#9333ea"  // Purple
  ];

  const PALETTE_MONO = [
    "#0f172a",
    "#334155",
    "#475569",
    "#64748b",
    "#1e293b",
    "#52525b"
  ];

  const DASH_PATTERNS = [
    "",
    "6,3",
    "2,2",
    "8,3,2,3",
    "10,4",
    "4,2,2,2"
  ];

  const INCOME_COLORS = {
    HI: "#1d4ed8",
    UM: "#059669",
    LM: "#d97706",
    LI: "#dc2626",
    NA: "#64748b"
  };

  const REGION_COLORS = {
    EUR: "#1d4ed8",
    NAC: "#7c3aed",
    SEAO: "#059669",
    LCN: "#d97706",
    NAWA: "#0891b2",
    CSA: "#db2777",
    SSA: "#dc2626"
  };

  const COUNTRY_PRESETS = {
    "Top 5 (2026)": ["CHE", "SWE", "USA", "KOR", "SGP"],
    "G7": ["USA", "DEU", "GBR", "FRA", "JPN", "CAN", "ITA"],
    "BRICS+": ["BRA", "RUS", "IND", "CHN", "ZAF", "ARE", "EGY"],
    "Latin America": ["BRA", "CHL", "MEX", "COL", "URY", "CRI", "ARG", "PER", "ECU"],
    "Nordics": ["SWE", "FIN", "DNK", "NOR", "ISL"],
    "Asia-Pacific": ["SGP", "KOR", "CHN", "JPN", "AUS", "IND", "VNM", "MYS"]
  };

  const PILLAR_SHORT_NAMES = {
    "IN.1": "1. Institutions",
    "IN.2": "2. Human Capital & R&D",
    "IN.3": "3. Infrastructure",
    "IN.4": "4. Market Sophistication",
    "IN.5": "5. Business Sophistication",
    "OUT.6": "6. Knowledge & Tech Outputs",
    "OUT.7": "7. Creative Outputs"
  };

  class GIIDataStore {
    constructor(raw) {
      this.loadDataset(raw);
    }

    loadDataset(raw) {
      this.raw = raw;
      this.meta = raw.meta || {};
      this.years = (this.meta.years || []).map(String);
      this.latestYear = this.years[this.years.length - 1] || "2026";
      this.firstYear = this.years[0] || "2021";

      // Index economies
      this.economies = raw.economies || [];
      this.econByIso = {};
      for (const e of this.economies) {
        this.econByIso[e.iso3] = e;
      }

      // Add synthetic analytical parameters (Output/Input Efficiency Ratio)
      const baseParams = (raw.parameters || []).slice();
      if (!baseParams.some((p) => p.id === "DERIVED.EFFICIENCY")) {
        baseParams.splice(3, 0, {
          id: "DERIVED.EFFICIENCY",
          code: "OUT/IN",
          name: "Innovation Efficiency Ratio (Outputs / Inputs)",
          level: "SubIndex",
          pillar: "",
          subpillar: "",
          type: "Derived",
          description:
            "Ratio of the Innovation Output Sub-Index score to the Innovation Input Sub-Index score (OUT / IN). Values higher relative to peers indicate more efficient translation of innovation inputs into measurable knowledge and creative outputs.",
          source: "Computed from WIPO GII Inputs & Outputs Sub-Indices",
          years: this.years.map(Number),
          codes_by_year: {}
        });
      }

      this.parameters = baseParams;
      this.paramById = {};
      for (const p of this.parameters) {
        this.paramById[p.id] = p;
      }

      // Precompute derived efficiency & rank per year
      for (const yr of this.years) {
        const yrData = this.raw.data[yr] || {};
        const ratios = [];
        for (const iso of Object.keys(yrData)) {
          const inObs = yrData[iso]["IN"];
          const outObs = yrData[iso]["OUT"];
          if (inObs && outObs && inObs[0] > 0 && outObs[0] != null) {
            const ratio = Number((outObs[0] / inObs[0]).toFixed(4));
            ratios.push({ iso, ratio });
          }
        }
        ratios.sort((a, b) => b.ratio - a.ratio);
        ratios.forEach((item, idx) => {
          yrData[item.iso]["DERIVED.EFFICIENCY"] = [
            Number((item.ratio * 100).toFixed(2)),
            idx + 1,
            item.ratio
          ];
        });
      }
    }

    getEconomyName(iso3) {
      return this.econByIso[iso3] ? this.econByIso[iso3].name : iso3;
    }

    getMacro(year, iso3) {
      const e = this.econByIso[iso3];
      if (!e) return { pop: null, gdpPpp: null, gdpPerCapita: null, income: "NA", region: "" };
      const yrStr = String(year);
      let m = e.macro && e.macro[yrStr];
      if (!m && e.macro) {
        // Fallback to closest year
        const avail = Object.keys(e.macro).sort();
        if (avail.length) m = e.macro[avail[avail.length - 1]];
      }
      return {
        pop: m ? m[0] : null,
        gdpPpp: m ? m[1] : null,
        gdpPerCapita: m ? m[2] : null,
        income: (m && m[3] && m[3] !== "NA" ? m[3] : e.income) || "NA",
        region: e.region || ""
      };
    }

    getObs(year, iso3, paramId) {
      const yrStr = String(year);
      if (paramId === "MACRO.PPPPC" || paramId === "MACRO.PPPGDP" || paramId === "MACRO.POP") {
        const mac = this.getMacro(yrStr, iso3);
        const val =
          paramId === "MACRO.PPPPC"
            ? mac.gdpPerCapita
            : paramId === "MACRO.PPPGDP"
            ? mac.gdpPpp
            : mac.pop;
        return val == null
          ? null
          : { score: val, rank: null, value: val, dataYear: Number(yrStr), swFlag: 0, swGlobal: "", swIncome: "" };
      }

      const yrData = this.raw.data[yrStr];
      if (!yrData || !yrData[iso3]) return null;
      const arr = yrData[iso3][paramId];
      if (!arr) return null;
      const sw = arr[4] || 0;
      return {
        score: arr[0] != null ? arr[0] : null,
        rank: arr[1] != null ? arr[1] : null,
        value: arr[2] != null ? arr[2] : null,
        dataYear: arr[3] || null,
        swFlag: sw,
        swGlobal: sw & 1 ? "S" : sw & 2 ? "W" : "",
        swIncome: sw & 4 ? "S" : sw & 8 ? "W" : ""
      };
    }

    getMetricValue(obs, metric) {
      if (!obs) return null;
      if (metric === "rank") return obs.rank;
      if (metric === "value") return obs.value != null ? obs.value : obs.score;
      return obs.score;
    }

    getBenchmarkValue(year, paramId, metric, benchmarkType) {
      if (!benchmarkType || benchmarkType === "none" || metric === "rank") return null;
      const yrStr = String(year);
      const yrData = this.raw.data[yrStr] || {};
      const vals = [];
      for (const iso of Object.keys(yrData)) {
        const mac = this.getMacro(yrStr, iso);
        if (benchmarkType.startsWith("INC:")) {
          const targetInc = benchmarkType.slice(4);
          if (mac.income !== targetInc) continue;
        } else if (benchmarkType.startsWith("REG:")) {
          const targetReg = benchmarkType.slice(4);
          if (mac.region !== targetReg) continue;
        }
        const obs = this.getObs(yrStr, iso, paramId);
        const v = this.getMetricValue(obs, metric);
        if (v != null && Number.isFinite(v)) vals.push(v);
      }
      if (!vals.length) return null;
      vals.sort((a, b) => a - b);
      if (benchmarkType === "median") {
        const mid = Math.floor(vals.length / 2);
        return vals.length % 2 ? vals[mid] : Number(((vals[mid - 1] + vals[mid]) / 2).toFixed(2));
      }
      const sum = vals.reduce((acc, x) => acc + x, 0);
      return Number((sum / vals.length).toFixed(2));
    }
  }

  // Statistical utilities
  function rankArray(arr) {
    const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const ranks = new Array(arr.length);
    let i = 0;
    while (i < indexed.length) {
      let j = i;
      while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
      const avgRank = (i + j + 2) / 2;
      for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
      i = j + 1;
    }
    return ranks;
  }

  function pearsonR(xs, ys) {
    const n = xs.length;
    if (n < 2) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, dx2 = 0, dy2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx;
      const dy = ys[i] - my;
      num += dx * dy;
      dx2 += dx * dx;
      dy2 += dy * dy;
    }
    const den = Math.sqrt(dx2 * dy2);
    return den === 0 ? 0 : num / den;
  }

  function spearmanRho(xs, ys) {
    if (xs.length < 2) return null;
    return pearsonR(rankArray(xs), rankArray(ys));
  }

  function olsRegression(xs, ys) {
    const n = xs.length;
    if (n < 2) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx;
      const dy = ys[i] - my;
      sxx += dx * dx;
      sxy += dx * dy;
      syy += dy * dy;
    }
    if (sxx === 0) return null;
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    const r = syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
    return {
      n,
      slope,
      intercept,
      r,
      r2: r * r,
      predict: (x) => intercept + slope * x
    };
  }

  function formatNum(val, decimals = 2) {
    if (val == null || !Number.isFinite(val)) return "—";
    if (Math.abs(val) >= 10000) {
      return val.toLocaleString("en-US", { maximumFractionDigits: 1 });
    }
    if (Number.isInteger(val) && decimals === 0) return String(val);
    return Number(val).toFixed(decimals);
  }

  // Default application state
  const defaultState = {
    tab: "trends", // trends | rankings | radar | scatter | matrix | profile
    paramId: "GII",
    levelFilter: "ALL",
    pillarFilter: "ALL",
    metric: "score", // score | rank | value
    year: "2026",
    compareYear: "2021",
    countries: ["CHE", "USA", "CHN", "KOR", "DEU", "BRA"],
    focusCountry: "CHE",
    regionFilter: "ALL",
    incomeFilter: "ALL",
    benchmark: "median", // none | median | mean | INC:HI | INC:UM | INC:LM | INC:LI
    rankLimit: "35", // 25 | 35 | 50 | ALL | SELECTED
    colorBy: "income", // income | region
    radarLevel: "Pillar", // Pillar | SubPillar
    radarMode: "countries", // countries | years
    radarYears: ["2021", "2024", "2026"],
    scatterX: "MACRO.PPPPC",
    scatterY: "GII",
    scatterLogX: true,
    scatterSize: "pop", // uniform | pop | gdp
    matrixParams: ["GII", "IN", "OUT", "IN.1", "IN.2", "IN.3", "IN.4", "IN.5", "OUT.6", "OUT.7"],
    figStyle: "color", // color | mono
    showLabels: true
  };

  function encodeHashState(state) {
    const p = new URLSearchParams();
    p.set("tab", state.tab);
    p.set("p", state.paramId);
    p.set("m", state.metric);
    p.set("y", state.year);
    p.set("cy", state.compareYear);
    if (state.countries.length) p.set("c", state.countries.join(","));
    p.set("fc", state.focusCountry);
    if (state.regionFilter !== "ALL") p.set("reg", state.regionFilter);
    if (state.incomeFilter !== "ALL") p.set("inc", state.incomeFilter);
    p.set("sx", state.scatterX);
    p.set("sy", state.scatterY);
    p.set("logx", state.scatterLogX ? "1" : "0");
    return "#" + p.toString();
  }

  function decodeHashState(hash, state) {
    if (!hash || hash.length < 2) return;
    try {
      const p = new URLSearchParams(hash.replace(/^#/, ""));
      if (p.get("tab")) state.tab = p.get("tab");
      if (p.get("p")) state.paramId = p.get("p");
      if (p.get("m")) state.metric = p.get("m");
      if (p.get("y")) state.year = p.get("y");
      if (p.get("cy")) state.compareYear = p.get("cy");
      if (p.get("c")) state.countries = p.get("c").split(",").filter(Boolean);
      if (p.get("fc")) state.focusCountry = p.get("fc");
      if (p.get("reg")) state.regionFilter = p.get("reg");
      if (p.get("inc")) state.incomeFilter = p.get("inc");
      if (p.get("sx")) state.scatterX = p.get("sx");
      if (p.get("sy")) state.scatterY = p.get("sy");
      if (p.get("logx") != null) state.scatterLogX = p.get("logx") === "1";
    } catch (_) {
      // Ignore malformed hash
    }
  }

  window.GII = window.GII || {};
  window.GII.State = {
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
  };
})();
