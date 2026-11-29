/* ==========================================================================
   js/charts.js — Interactive Scientific SVG Charting Engine
   Every chart emits clean vector SVG primitives compatible with native EPS,
   300-DPI PNG, and standalone SVG export.
   ========================================================================== */
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined && v !== "") {
        node.setAttribute(k, String(v));
      }
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function themeTokens() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
      isDark,
      ink: isDark ? "#f1f5f9" : "#0f172a",
      inkSec: isDark ? "#cbd5e1" : "#334155",
      inkMuted: isDark ? "#94a3b8" : "#64748b",
      grid: isDark ? "#263349" : "#e2e8f0",
      axis: isDark ? "#475569" : "#94a3b8",
      surface: isDark ? "#111827" : "#ffffff",
      exportInk: "#0f172a",
      exportSec: "#334155",
      exportMuted: "#64748b",
      exportGrid: "#e2e8f0",
      exportAxis: "#94a3b8"
    };
  }

  function attachTooltip(target, htmlContent) {
    const tt = document.getElementById("chart-tooltip");
    if (!tt) return;
    target.style.cursor = "pointer";
    target.addEventListener("mouseenter", (ev) => {
      tt.innerHTML = htmlContent;
      tt.classList.add("visible");
      positionTooltip(ev, tt);
    });
    target.addEventListener("mousemove", (ev) => positionTooltip(ev, tt));
    target.addEventListener("mouseleave", () => {
      tt.classList.remove("visible");
    });
  }

  function positionTooltip(ev, tt) {
    const pad = 14;
    const rect = tt.getBoundingClientRect();
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) {
      x = ev.clientX - rect.width - pad;
    }
    if (y + rect.height > window.innerHeight - 10) {
      y = ev.clientY - rect.height - pad;
    }
    tt.style.left = Math.max(8, x) + "px";
    tt.style.top = Math.max(8, y) + "px";
  }

  function niceTicks(minVal, maxVal, count = 6) {
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [0, 50, 100];
    if (minVal === maxVal) {
      minVal -= 1;
      maxVal += 1;
    }
    const span = maxVal - minVal;
    const rawStep = span / Math.max(2, count);
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const residual = rawStep / mag;
    let step;
    if (residual > 5) step = 10 * mag;
    else if (residual > 2) step = 5 * mag;
    else if (residual > 1) step = 2 * mag;
    else step = mag;

    const niceMin = Math.floor(minVal / step) * step;
    const niceMax = Math.ceil(maxVal / step) * step;
    const ticks = [];
    for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
      ticks.push(Number(v.toFixed(6)));
    }
    return ticks;
  }

  // Relax vertical label collisions so right-margin labels never overlap
  function resolveVerticalCollisions(items, minY, maxY, minGap = 14) {
    if (!items.length) return items;
    const sorted = items.slice().sort((a, b) => a.y - b.y);
    for (let iter = 0; iter < 12; iter++) {
      for (let i = 1; i < sorted.length; i++) {
        const overlap = minGap - (sorted[i].y - sorted[i - 1].y);
        if (overlap > 0) {
          sorted[i - 1].y -= overlap / 2;
          sorted[i].y += overlap / 2;
        }
      }
      for (let i = 0; i < sorted.length; i++) {
        sorted[i].y = Math.max(minY, Math.min(maxY, sorted[i].y));
      }
    }
    return sorted;
  }

  /* ========================================================================
     1. Multi-Year Time-Series / Bump Rank Chart (2021–2026)
     ======================================================================== */
  function renderTimeSeriesChart(container, cfg) {
    container.innerHTML = "";
    const {
      years,
      series, // [{ iso3, name, color, dash, points: [{ year, val, obs }] }]
      benchmarkSeries, // { label, points: [{ year, val }] } | null
      metric,
      yAxisLabel,
      showLabels
    } = cfg;

    const t = themeTokens();
    const W = 940;
    const H = 450;
    const M = { top: 44, right: showLabels ? 165 : 40, bottom: 50, left: 66 };
    const plotW = W - M.left - M.right;
    const plotH = H - M.top - M.bottom;

    const allVals = [];
    series.forEach((s) => s.points.forEach((p) => { if (p.val != null) allVals.push(p.val); }));
    if (benchmarkSeries) {
      benchmarkSeries.points.forEach((p) => { if (p.val != null) allVals.push(p.val); });
    }

    if (!allVals.length) {
      container.innerHTML = `<div class="empty-state">No observations available for the selected countries and parameter across ${years[0]}–${years[years.length - 1]}.</div>`;
      return null;
    }

    const isRank = metric === "rank";
    let dMin = Math.min(...allVals);
    let dMax = Math.max(...allVals);
    if (isRank) {
      dMin = Math.max(1, Math.floor(dMin - 1));
      dMax = Math.ceil(dMax + 2);
    } else if (metric === "score" && dMin >= 0 && dMax <= 100) {
      dMin = Math.max(0, Math.floor((dMin - 4) / 5) * 5);
      dMax = Math.min(100, Math.ceil((dMax + 4) / 5) * 5);
      if (dMin === dMax) { dMin = 0; dMax = 100; }
    }

    const ticks = niceTicks(dMin, dMax, 6).filter((v) => !isRank || v >= 1);
    if (isRank && !ticks.includes(1) && dMin <= 3) ticks.unshift(1);
    const yLo = Math.min(dMin, ticks[0]);
    const yHi = Math.max(dMax, ticks[ticks.length - 1]);

    const xScale = (yrIdx) =>
      years.length === 1 ? M.left + plotW / 2 : M.left + (yrIdx / (years.length - 1)) * plotW;
    const yScale = (v) => {
      const ratio = yHi === yLo ? 0.5 : (v - yLo) / (yHi - yLo);
      return isRank ? M.top + ratio * plotH : M.top + (1 - ratio) * plotH;
    };

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);

    // Legend strip at top
    let legX = M.left;
    const legY = 18;
    series.slice(0, 10).forEach((s) => {
      if (legX > W - 120) return;
      el("line", {
        x1: legX, y1: legY - 4, x2: legX + 18, y2: legY - 4,
        stroke: s.color, "stroke-width": 2.6, "stroke-dasharray": s.dash || ""
      }, svg);
      el("circle", { cx: legX + 9, cy: legY - 4, r: 3.2, fill: s.color }, svg);
      const txt = el("text", {
        x: legX + 23, y: legY, fill: t.inkSec, "data-export-fill": t.exportSec,
        "font-size": 11.5, "font-weight": "bold"
      }, svg);
      txt.textContent = s.iso3;
      legX += 64;
    });
    if (benchmarkSeries && legX < W - 150) {
      el("line", {
        x1: legX, y1: legY - 4, x2: legX + 20, y2: legY - 4,
        stroke: "#64748b", "stroke-width": 2, "stroke-dasharray": "5,4"
      }, svg);
      const bTxt = el("text", {
        x: legX + 25, y: legY, fill: t.inkMuted, "data-export-fill": t.exportMuted,
        "font-size": 11
      }, svg);
      bTxt.textContent = benchmarkSeries.label;
    }

    // Horizontal gridlines & Y ticks
    ticks.forEach((tv) => {
      const y = yScale(tv);
      el("line", {
        x1: M.left, y1: y, x2: M.left + plotW, y2: y,
        stroke: t.grid, "data-export-stroke": t.exportGrid, "stroke-width": 1
      }, svg);
      const lbl = el("text", {
        x: M.left - 10, y: y + 4, "text-anchor": "end",
        fill: t.inkMuted, "data-export-fill": t.exportMuted, "font-size": 11.5
      }, svg);
      lbl.textContent = isRank ? `#${Math.round(tv)}` : window.GII.State.formatNum(tv, tv % 1 === 0 ? 0 : 1);
    });

    // X-axis vertical guides & Year labels
    years.forEach((yr, idx) => {
      const x = xScale(idx);
      el("line", {
        x1: x, y1: M.top, x2: x, y2: M.top + plotH,
        stroke: t.grid, "data-export-stroke": t.exportGrid,
        "stroke-width": 0.8, "stroke-dasharray": "2,3"
      }, svg);
      const yLbl = el("text", {
        x, y: M.top + plotH + 22, "text-anchor": "middle",
        fill: t.inkSec, "data-export-fill": t.exportSec,
        "font-size": 12, "font-weight": "bold"
      }, svg);
      yLbl.textContent = yr;
    });

    // Axes lines
    el("line", {
      x1: M.left, y1: M.top + plotH, x2: M.left + plotW, y2: M.top + plotH,
      stroke: t.axis, "data-export-stroke": t.exportAxis, "stroke-width": 1.2
    }, svg);
    el("line", {
      x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH,
      stroke: t.axis, "data-export-stroke": t.exportAxis, "stroke-width": 1.2
    }, svg);

    // Y-axis title
    const yTitle = el("text", {
      x: 0, y: 0,
      transform: `translate(18, ${M.top + plotH / 2}) rotate(-90)`,
      "text-anchor": "middle",
      fill: t.inkSec, "data-export-fill": t.exportSec,
      "font-size": 12, "font-weight": "bold"
    }, svg);
    yTitle.textContent = yAxisLabel;

    // Benchmark line
    if (benchmarkSeries) {
      const validPts = benchmarkSeries.points
        .map((p, idx) => (p.val != null ? [xScale(idx), yScale(p.val)] : null))
        .filter(Boolean);
      if (validPts.length >= 2) {
        el("polyline", {
          points: validPts.map((pt) => `${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(" "),
          fill: "none",
          stroke: "#64748b",
          "stroke-width": 2,
          "stroke-dasharray": "6,4"
        }, svg);
      }
    }

    // Country lines, points & end labels
    const endLabels = [];
    series.forEach((s) => {
      const segs = [];
      let curSeg = [];
      s.points.forEach((p, idx) => {
        if (p.val != null) {
          curSeg.push({ x: xScale(idx), y: yScale(p.val), p });
        } else if (curSeg.length) {
          segs.push(curSeg);
          curSeg = [];
        }
      });
      if (curSeg.length) segs.push(curSeg);

      segs.forEach((seg) => {
        if (seg.length >= 2) {
          el("polyline", {
            points: seg.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" "),
            fill: "none",
            stroke: s.color,
            "stroke-width": 2.6,
            "stroke-dasharray": s.dash || ""
          }, svg);
        }
        seg.forEach((pt) => {
          const c = el("circle", {
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: 4.5,
            fill: s.color,
            stroke: "#ffffff",
            "stroke-width": 1.4
          }, svg);

          const obs = pt.p.obs || {};
          const swTxt = obs.swGlobal === "S" ? " · Global Strength" : obs.swGlobal === "W" ? " · Global Weakness" : "";
          attachTooltip(
            c,
            `<div class="tt-title">${s.name} (${s.iso3}) — ${pt.p.year}</div>
             <div>Score: <strong>${window.GII.State.formatNum(obs.score, 2)}</strong> &nbsp;|&nbsp; Rank: <strong>${obs.rank != null ? "#" + obs.rank : "—"}</strong></div>
             ${obs.value != null ? `<div>Raw Value: <strong>${window.GII.State.formatNum(obs.value, 2)}</strong>${obs.dataYear ? ` (${obs.dataYear})` : ""}</div>` : ""}
             ${swTxt ? `<div class="tt-muted">${swTxt}</div>` : ""}`
          );
        });
      });

      // Last valid point for direct label
      for (let k = s.points.length - 1; k >= 0; k--) {
        if (s.points[k].val != null) {
          const valFmt = isRank ? `#${s.points[k].val}` : window.GII.State.formatNum(s.points[k].val, 1);
          endLabels.push({
            origY: yScale(s.points[k].val),
            y: yScale(s.points[k].val),
            x: xScale(k),
            color: s.color,
            text: `${s.name.length > 14 ? s.iso3 : s.name} (${valFmt})`
          });
          break;
        }
      }
    });

    if (showLabels && endLabels.length) {
      const resolved = resolveVerticalCollisions(endLabels, M.top + 6, M.top + plotH - 4, 15);
      resolved.forEach((lbl) => {
        el("line", {
          x1: lbl.x + 6, y1: lbl.origY, x2: M.left + plotW + 10, y2: lbl.y,
          stroke: lbl.color, "stroke-width": 0.9, "stroke-opacity": 0.6
        }, svg);
        const tNode = el("text", {
          x: M.left + plotW + 14,
          y: lbl.y + 4,
          fill: lbl.color,
          "font-size": 11.5,
          "font-weight": "bold"
        }, svg);
        tNode.textContent = lbl.text;
      });
    }

    return svg;
  }

  /* ========================================================================
     2. Cross-Country Ranked Horizontal Bar / Dumbbell Comparison Chart
     ======================================================================== */
  function renderRankingsBarChart(container, cfg) {
    container.innerHTML = "";
    const {
      rows, // [{ iso3, name, val, rank, obs, cmpVal, color, highlighted }]
      metric,
      year,
      compareYear,
      benchmarkVal,
      benchmarkLabel,
      xAxisLabel
    } = cfg;

    if (!rows.length) {
      container.innerHTML = `<div class="empty-state">No economies match the current filter criteria for ${year}.</div>`;
      return null;
    }

    const t = themeTokens();
    const W = 940;
    const rowH = 26;
    const M = { top: 44, right: 75, bottom: 44, left: 195 };
    const plotW = W - M.left - M.right;
    const plotH = Math.max(180, rows.length * rowH);
    const H = plotH + M.top + M.bottom;

    const vals = rows.map((r) => r.val).filter((v) => v != null);
    rows.forEach((r) => { if (r.cmpVal != null) vals.push(r.cmpVal); });
    if (benchmarkVal != null) vals.push(benchmarkVal);

    const minV = Math.min(0, ...vals);
    const maxV = metric === "score" && Math.max(...vals) <= 100
      ? Math.min(100, Math.ceil(Math.max(...vals) * 1.06))
      : Math.max(...vals) * 1.08 || 100;

    const ticks = niceTicks(minV, maxV, 6);
    const xLo = Math.min(minV, ticks[0]);
    const xHi = Math.max(maxV, ticks[ticks.length - 1]);
    const xScale = (v) => M.left + ((v - xLo) / (xHi - xLo || 1)) * plotW;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);

    // Legend for comparison marker & benchmark
    let lx = M.left;
    el("rect", { x: lx, y: 12, width: 12, height: 10, fill: "#1d4ed8" }, svg);
    const l1 = el("text", {
      x: lx + 17, y: 21, fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 11.5, "font-weight": "bold"
    }, svg);
    l1.textContent = `${year} Value`;
    lx += 105;

    if (compareYear && compareYear !== "none" && compareYear !== year) {
      el("circle", { cx: lx + 5, cy: 17, r: 4.5, fill: "#ffffff", stroke: "#0f172a", "stroke-width": 2 }, svg);
      const l2 = el("text", {
        x: lx + 15, y: 21, fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 11.5
      }, svg);
      l2.textContent = `${compareYear} Baseline Marker`;
      lx += 165;
    }

    if (benchmarkVal != null) {
      el("line", {
        x1: lx, y1: 17, x2: lx + 18, y2: 17, stroke: "#dc2626", "stroke-width": 2, "stroke-dasharray": "5,3"
      }, svg);
      const l3 = el("text", {
        x: lx + 23, y: 21, fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 11.5
      }, svg);
      l3.textContent = `${benchmarkLabel} (${window.GII.State.formatNum(benchmarkVal, 1)})`;
    }

    // Gridlines & top/bottom ticks
    ticks.forEach((tv) => {
      const x = xScale(tv);
      el("line", {
        x1: x, y1: M.top, x2: x, y2: M.top + plotH,
        stroke: t.grid, "data-export-stroke": t.exportGrid, "stroke-width": 1
      }, svg);
      const bLbl = el("text", {
        x, y: M.top + plotH + 18, "text-anchor": "middle",
        fill: t.inkMuted, "data-export-fill": t.exportMuted, "font-size": 11
      }, svg);
      bLbl.textContent = metric === "rank" ? `#${Math.round(tv)}` : window.GII.State.formatNum(tv, tv % 1 === 0 ? 0 : 1);
    });

    const zeroX = xScale(Math.max(0, xLo));

    rows.forEach((r, idx) => {
      const cy = M.top + idx * rowH + rowH / 2;
      const barH = 15;
      const barEnd = xScale(r.val);
      const barX = Math.min(zeroX, barEnd);
      const barW = Math.max(1.5, Math.abs(barEnd - zeroX));

      if (r.highlighted) {
        el("rect", {
          x: 6, y: cy - rowH / 2 + 1, width: W - 12, height: rowH - 2,
          fill: "#dbeafe", "fill-opacity": t.isDark ? 0.14 : 0.45
        }, svg);
      }

      // Country label + rank prefix
      const rankPrefix = r.rank != null ? `#${r.rank} ` : "";
      const cName = r.name.length > 22 ? r.name.slice(0, 21) + "..." : r.name;
      const nameTxt = el("text", {
        x: M.left - 8, y: cy + 4, "text-anchor": "end",
        fill: r.highlighted ? "#1d4ed8" : t.ink,
        "data-export-fill": r.highlighted ? "#1d4ed8" : t.exportInk,
        "font-size": 11.5,
        "font-weight": r.highlighted ? "bold" : "normal"
      }, svg);
      nameTxt.textContent = `${rankPrefix}${cName}`;

      // Main bar
      const rect = el("rect", {
        x: barX.toFixed(1),
        y: (cy - barH / 2).toFixed(1),
        width: barW.toFixed(1),
        height: barH,
        fill: r.color,
        "fill-opacity": r.highlighted ? 1 : 0.86
      }, svg);

      // Optional comparison year connector & circle
      if (r.cmpVal != null && compareYear !== "none" && compareYear !== year) {
        const cmpX = xScale(r.cmpVal);
        el("line", {
          x1: barEnd.toFixed(1), y1: cy.toFixed(1), x2: cmpX.toFixed(1), y2: cy.toFixed(1),
          stroke: "#334155", "stroke-width": 1.3, "stroke-dasharray": "2,2"
        }, svg);
        el("circle", {
          cx: cmpX.toFixed(1), cy: cy.toFixed(1), r: 4,
          fill: "#ffffff", stroke: "#0f172a", "stroke-width": 1.8
        }, svg);
      }

      // Value label
      const swMark = r.obs && r.obs.swGlobal === "S" ? " *" : "";
      const vTxt = el("text", {
        x: Math.max(barEnd, zeroX) + 6,
        y: cy + 4,
        fill: t.inkSec,
        "data-export-fill": t.exportSec,
        "font-size": 11,
        "font-weight": r.highlighted ? "bold" : "normal"
      }, svg);
      vTxt.textContent =
        (metric === "rank" ? `#${Math.round(r.val)}` : window.GII.State.formatNum(r.val, 1)) + swMark;

      const deltaHtml = r.cmpVal != null
        ? `<div>${compareYear} Baseline: <strong>${window.GII.State.formatNum(r.cmpVal, 2)}</strong> (Δ ${r.val - r.cmpVal >= 0 ? "+" : ""}${window.GII.State.formatNum(r.val - r.cmpVal, 2)})</div>`
        : "";
      attachTooltip(
        rect,
        `<div class="tt-title">${r.name} (${r.iso3}) — ${year}</div>
         <div>Score: <strong>${window.GII.State.formatNum(r.obs?.score, 2)}</strong> &nbsp;|&nbsp; Rank: <strong>${r.rank != null ? "#" + r.rank : "—"}</strong></div>
         ${r.obs?.value != null ? `<div>Raw Value: <strong>${window.GII.State.formatNum(r.obs.value, 2)}</strong></div>` : ""}
         ${deltaHtml}`
      );
    });

    // Benchmark vertical reference line
    if (benchmarkVal != null) {
      const bx = xScale(benchmarkVal);
      el("line", {
        x1: bx, y1: M.top - 4, x2: bx, y2: M.top + plotH,
        stroke: "#dc2626", "stroke-width": 1.8, "stroke-dasharray": "5,4"
      }, svg);
    }

    // X-axis label
    const xTitle = el("text", {
      x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle",
      fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 12, "font-weight": "bold"
    }, svg);
    xTitle.textContent = xAxisLabel;

    return svg;
  }

  /* ========================================================================
     3. 7-Pillar / 21-Sub-Pillar Structural Radar Chart
     ======================================================================== */
  function renderRadarChart(container, cfg) {
    container.innerHTML = "";
    const {
      axes, // [{ id, code, label }]
      polygons, // [{ label, color, dash, values: [num|null], isBenchmark }]
    } = cfg;

    if (!axes.length || !polygons.length) {
      container.innerHTML = `<div class="empty-state">Select at least one country or year to display the structural radar profile.</div>`;
      return null;
    }

    const t = themeTokens();
    const W = 900;
    const H = 520;
    const cx = 420;
    const cy = 272;
    const R = 185;
    const N = axes.length;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);

    // Concentric rings (20, 40, 60, 80, 100)
    const rings = [20, 40, 60, 80, 100];
    rings.forEach((rv) => {
      const rad = (rv / 100) * R;
      const pts = [];
      for (let i = 0; i < N; i++) {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / N;
        pts.push(`${(cx + rad * Math.cos(ang)).toFixed(1)},${(cy + rad * Math.sin(ang)).toFixed(1)}`);
      }
      el("polygon", {
        points: pts.join(" "),
        fill: "none",
        stroke: t.grid,
        "data-export-stroke": t.exportGrid,
        "stroke-width": rv === 100 ? 1.4 : 1
      }, svg);

      const rLbl = el("text", {
        x: cx + 4, y: cy - rad + 11,
        fill: t.inkMuted, "data-export-fill": t.exportMuted, "font-size": 10
      }, svg);
      rLbl.textContent = String(rv);
    });

    // Spokes & Axis Labels
    axes.forEach((ax, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / N;
      const xEnd = cx + R * Math.cos(ang);
      const yEnd = cy + R * Math.sin(ang);
      el("line", {
        x1: cx, y1: cy, x2: xEnd.toFixed(1), y2: yEnd.toFixed(1),
        stroke: t.grid, "data-export-stroke": t.exportGrid, "stroke-width": 1
      }, svg);

      const lblR = R + (N > 10 ? 18 : 24);
      const lx = cx + lblR * Math.cos(ang);
      const ly = cy + lblR * Math.sin(ang);
      const cosA = Math.cos(ang);
      const anchor = Math.abs(cosA) < 0.18 ? "middle" : cosA > 0 ? "start" : "end";

      const txt = el("text", {
        x: lx.toFixed(1),
        y: (ly + 4).toFixed(1),
        "text-anchor": anchor,
        fill: t.ink,
        "data-export-fill": t.exportInk,
        "font-size": N > 10 ? 10 : 11.5,
        "font-weight": N > 10 ? "normal" : "bold"
      }, svg);
      txt.textContent = ax.label;
    });

    // Polygons
    polygons.forEach((poly) => {
      const coords = poly.values.map((v, i) => {
        const val = Math.max(0, Math.min(100, v || 0));
        const rad = (val / 100) * R;
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / N;
        return [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang), v, axes[i]];
      });

      el("polygon", {
        points: coords.map((c) => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" "),
        fill: poly.isBenchmark ? "none" : poly.color,
        "fill-opacity": poly.isBenchmark ? 0 : 0.12,
        stroke: poly.color,
        "stroke-width": poly.isBenchmark ? 2 : 2.5,
        "stroke-dasharray": poly.dash || (poly.isBenchmark ? "5,4" : "")
      }, svg);

      coords.forEach((c) => {
        if (c[2] == null) return;
        const dot = el("circle", {
          cx: c[0].toFixed(1),
          cy: c[1].toFixed(1),
          r: poly.isBenchmark ? 3 : 4.2,
          fill: poly.color,
          stroke: "#ffffff",
          "stroke-width": 1.2
        }, svg);
        attachTooltip(
          dot,
          `<div class="tt-title">${poly.label}</div>
           <div>${c[3].label}: <strong>${window.GII.State.formatNum(c[2], 2)}</strong></div>`
        );
      });
    });

    // Right-hand Legend Box
    const legX = 700;
    let legY = 64;
    const legHeader = el("text", {
      x: legX, y: legY - 16, fill: t.inkMuted, "data-export-fill": t.exportMuted,
      "font-size": 11, "font-weight": "bold"
    }, svg);
    legHeader.textContent = "SERIES LEGEND";

    polygons.forEach((poly) => {
      el("line", {
        x1: legX, y1: legY - 4, x2: legX + 20, y2: legY - 4,
        stroke: poly.color, "stroke-width": 2.6,
        "stroke-dasharray": poly.dash || (poly.isBenchmark ? "5,4" : "")
      }, svg);
      if (!poly.isBenchmark) {
        el("circle", { cx: legX + 10, cy: legY - 4, r: 3.5, fill: poly.color }, svg);
      }
      const lt = el("text", {
        x: legX + 26, y: legY,
        fill: t.ink, "data-export-fill": t.exportInk,
        "font-size": 12, "font-weight": poly.isBenchmark ? "normal" : "bold"
      }, svg);
      lt.textContent = poly.label.length > 22 ? poly.label.slice(0, 21) + "..." : poly.label;
      legY += 24;
    });

    return svg;
  }

  /* ========================================================================
     4. Bivariate Scatter / Innovation Frontier Bubble Chart
     ======================================================================== */
  function renderScatterChart(container, cfg) {
    container.innerHTML = "";
    const {
      points, // [{ iso3, name, rawX, x, y, sizeVal, color, groupLabel, highlighted }]
      logX,
      xLabel,
      yLabel,
      regression, // { slope, intercept, predict }
      showParityLine,
      legendGroups // [{ label, color }]
    } = cfg;

    if (points.length < 2) {
      container.innerHTML = `<div class="empty-state">Not enough overlapping observations to plot bivariate correlation.</div>`;
      return null;
    }

    const t = themeTokens();
    const W = 940;
    const H = 480;
    const M = { top: 44, right: 44, bottom: 56, left: 68 };
    const plotW = W - M.left - M.right;
    const plotH = H - M.top - M.bottom;

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const xTicks = niceTicks(Math.min(...xs), Math.max(...xs), 6);
    const yTicks = niceTicks(Math.min(...ys), Math.max(...ys), 6);

    const xLo = Math.min(xTicks[0], ...xs);
    const xHi = Math.max(xTicks[xTicks.length - 1], ...xs);
    const yLo = Math.min(yTicks[0], ...ys);
    const yHi = Math.max(yTicks[yTicks.length - 1], ...ys);

    const xScale = (v) => M.left + ((v - xLo) / (xHi - xLo || 1)) * plotW;
    const yScale = (v) => M.top + (1 - (v - yLo) / (yHi - yLo || 1)) * plotH;

    const maxSize = Math.max(1, ...points.map((p) => p.sizeVal || 1));
    const rScale = (sv) => (sv == null ? 5.5 : 4 + Math.sqrt(Math.max(0, sv) / maxSize) * 16);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);

    // Legend strip
    let lx = M.left;
    (legendGroups || []).forEach((lg) => {
      if (lx > W - 130) return;
      el("circle", { cx: lx + 5, cy: 17, r: 4.5, fill: lg.color }, svg);
      const lt = el("text", {
        x: lx + 14, y: 21, fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 11
      }, svg);
      lt.textContent = lg.label;
      lx += lg.label.length * 6.4 + 28;
    });

    // Gridlines & ticks
    xTicks.forEach((tv) => {
      const x = xScale(tv);
      el("line", {
        x1: x, y1: M.top, x2: x, y2: M.top + plotH,
        stroke: t.grid, "data-export-stroke": t.exportGrid, "stroke-width": 1
      }, svg);
      const disp = logX ? Math.pow(10, tv) : tv;
      const lbl = el("text", {
        x, y: M.top + plotH + 20, "text-anchor": "middle",
        fill: t.inkMuted, "data-export-fill": t.exportMuted, "font-size": 11
      }, svg);
      lbl.textContent = disp >= 1000 ? `${(disp / 1000).toFixed(disp >= 10000 ? 0 : 1)}k` : window.GII.State.formatNum(disp, disp % 1 === 0 ? 0 : 1);
    });

    yTicks.forEach((tv) => {
      const y = yScale(tv);
      el("line", {
        x1: M.left, y1: y, x2: M.left + plotW, y2: y,
        stroke: t.grid, "data-export-stroke": t.exportGrid, "stroke-width": 1
      }, svg);
      const lbl = el("text", {
        x: M.left - 10, y: y + 4, "text-anchor": "end",
        fill: t.inkMuted, "data-export-fill": t.exportMuted, "font-size": 11
      }, svg);
      lbl.textContent = window.GII.State.formatNum(tv, tv % 1 === 0 ? 0 : 1);
    });

    // Axes
    el("line", {
      x1: M.left, y1: M.top + plotH, x2: M.left + plotW, y2: M.top + plotH,
      stroke: t.axis, "data-export-stroke": t.exportAxis, "stroke-width": 1.2
    }, svg);
    el("line", {
      x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH,
      stroke: t.axis, "data-export-stroke": t.exportAxis, "stroke-width": 1.2
    }, svg);

    // Optional 1:1 Parity Line (for Inputs vs Outputs)
    if (showParityLine && !logX) {
      const pLo = Math.max(xLo, yLo);
      const pHi = Math.min(xHi, yHi);
      if (pHi > pLo) {
        el("line", {
          x1: xScale(pLo), y1: yScale(pLo), x2: xScale(pHi), y2: yScale(pHi),
          stroke: "#94a3b8", "stroke-width": 1.4, "stroke-dasharray": "3,3"
        }, svg);
      }
    }

    // OLS Frontier Line
    if (regression) {
      const rx1 = Math.min(...xs);
      const rx2 = Math.max(...xs);
      const ry1 = regression.predict(rx1);
      const ry2 = regression.predict(rx2);
      const cy1 = Math.max(yLo, Math.min(yHi, ry1));
      const cy2 = Math.max(yLo, Math.min(yHi, ry2));
      el("line", {
        x1: xScale(rx1).toFixed(1),
        y1: yScale(cy1).toFixed(1),
        x2: xScale(rx2).toFixed(1),
        y2: yScale(cy2).toFixed(1),
        stroke: "#0f172a",
        "data-export-stroke": "#0f172a",
        "stroke-width": 2,
        "stroke-dasharray": "7,4"
      }, svg);
    }

    // Plot non-highlighted bubbles first, then highlighted on top
    const ordered = points.slice().sort((a, b) => (a.highlighted ? 1 : 0) - (b.highlighted ? 1 : 0));
    ordered.forEach((p) => {
      const px = xScale(p.x);
      const py = yScale(p.y);
      const pr = rScale(p.sizeVal);

      const circle = el("circle", {
        cx: px.toFixed(1),
        cy: py.toFixed(1),
        r: pr.toFixed(1),
        fill: p.color,
        "fill-opacity": p.highlighted ? 0.92 : 0.62,
        stroke: p.highlighted ? "#0f172a" : "#ffffff",
        "stroke-width": p.highlighted ? 2.2 : 1
      }, svg);

      const resid = regression ? p.y - regression.predict(p.x) : null;
      attachTooltip(
        circle,
        `<div class="tt-title">${p.name} (${p.iso3})</div>
         <div>X: <strong>${window.GII.State.formatNum(p.rawX, 2)}</strong></div>
         <div>Y: <strong>${window.GII.State.formatNum(p.y, 2)}</strong></div>
         ${resid != null ? `<div>Frontier Residual: <strong>${resid >= 0 ? "+" : ""}${window.GII.State.formatNum(resid, 2)}</strong> (${resid >= 0 ? "Above expectation" : "Below expectation"})</div>` : ""}
         <div class="tt-muted">${p.groupLabel}</div>`
      );

      if (p.highlighted) {
        const lbl = el("text", {
          x: (px + pr + 4).toFixed(1),
          y: (py + 3.5).toFixed(1),
          fill: t.ink,
          "data-export-fill": t.exportInk,
          "font-size": 11,
          "font-weight": "bold"
        }, svg);
        lbl.textContent = p.iso3;
      }
    });

    // Axis titles
    const xt = el("text", {
      x: M.left + plotW / 2, y: H - 12, "text-anchor": "middle",
      fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 12, "font-weight": "bold"
    }, svg);
    xt.textContent = xLabel;

    const yt = el("text", {
      x: 0, y: 0,
      transform: `translate(18, ${M.top + plotH / 2}) rotate(-90)`,
      "text-anchor": "middle",
      fill: t.inkSec, "data-export-fill": t.exportSec, "font-size": 12, "font-weight": "bold"
    }, svg);
    yt.textContent = yLabel;

    return svg;
  }

  /* ========================================================================
     5. Multi-Parameter × Economy Matrix Heatmap
     ======================================================================== */
  function heatColor(norm01, mono = false) {
    const t = Math.max(0, Math.min(1, norm01));
    if (mono) {
      const v = Math.round(245 - t * 185);
      return { bg: `rgb(${v},${v},${v})`, fg: t > 0.55 ? "#ffffff" : "#0f172a" };
    }
    // Crisp perceptual ramp: pale sky (#eff6ff) -> teal (#14b8a6) -> deep royal blue (#1e3a8a)
    let r, g, b;
    if (t < 0.5) {
      const u = t * 2;
      r = Math.round(239 + u * (56 - 239));
      g = Math.round(246 + u * (189 - 246));
      b = Math.round(255 + u * (248 - 255));
    } else {
      const u = (t - 0.5) * 2;
      r = Math.round(56 + u * (30 - 56));
      g = Math.round(189 + u * (58 - 189));
      b = Math.round(248 + u * (138 - 248));
    }
    return { bg: `rgb(${r},${g},${b})`, fg: t > 0.56 ? "#ffffff" : "#0f172a" };
  }

  function renderHeatmapChart(container, cfg) {
    container.innerHTML = "";
    const {
      economies, // [{ iso3, name }]
      params, // [{ id, code, name }]
      cells, // 2D [paramIdx][econIdx] -> { val, obs }
      metric,
      mono
    } = cfg;

    if (!economies.length || !params.length) {
      container.innerHTML = `<div class="empty-state">Select at least one parameter and one country to generate the heatmap matrix.</div>`;
      return null;
    }

    const t = themeTokens();
    const cellW = Math.max(46, Math.min(72, Math.floor(640 / economies.length)));
    const cellH = 28;
    const M = { top: 96, right: 32, bottom: 32, left: 265 };
    const W = M.left + economies.length * cellW + M.right;
    const H = M.top + params.length * cellH + M.bottom;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H }, container);

    // Economy rotated headers
    economies.forEach((ec, cIdx) => {
      const x = M.left + cIdx * cellW + cellW / 2;
      const y = M.top - 10;
      const lbl = el("text", {
        x: 0, y: 0,
        transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(-40)`,
        "text-anchor": "start",
        fill: t.ink, "data-export-fill": t.exportInk,
        "font-size": 11, "font-weight": "bold"
      }, svg);
      lbl.textContent = ec.name.length > 15 ? ec.iso3 : ec.name;
    });

    // Rows & cells
    params.forEach((pm, rIdx) => {
      const y = M.top + rIdx * cellH;
      const rowVals = cells[rIdx].map((c) => c.val).filter((v) => v != null);
      const rMin = rowVals.length ? Math.min(...rowVals) : 0;
      const rMax = rowVals.length ? Math.max(...rowVals) : 100;

      const pName = `${pm.code} ${pm.name}`;
      const pShort = pName.length > 36 ? pName.slice(0, 35) + "..." : pName;
      const rLbl = el("text", {
        x: M.left - 10,
        y: y + cellH / 2 + 4,
        "text-anchor": "end",
        fill: t.ink, "data-export-fill": t.exportInk,
        "font-size": 11.5,
        "font-weight": pm.level === "Index" || pm.level === "Pillar" ? "bold" : "normal"
      }, svg);
      rLbl.textContent = pShort;

      economies.forEach((ec, cIdx) => {
        const x = M.left + cIdx * cellW;
        const cell = cells[rIdx][cIdx];
        if (cell.val == null) {
          el("rect", {
            x, y, width: cellW - 1.5, height: cellH - 1.5,
            fill: t.isDark ? "#1e293b" : "#f1f5f9",
            "data-export-fill": "#f1f5f9"
          }, svg);
          const na = el("text", {
            x: x + cellW / 2, y: y + cellH / 2 + 3.5, "text-anchor": "middle",
            fill: "#94a3b8", "font-size": 10
          }, svg);
          na.textContent = "—";
          return;
        }

        let norm;
        if (metric === "score") {
          norm = cell.val / 100;
        } else if (metric === "rank") {
          norm = 1 - (cell.val - 1) / 139;
        } else {
          norm = rMax === rMin ? 0.5 : (cell.val - rMin) / (rMax - rMin);
        }

        const { bg, fg } = heatColor(norm, mono);
        const rect = el("rect", {
          x, y, width: cellW - 1.5, height: cellH - 1.5,
          fill: bg
        }, svg);

        const cTxt = el("text", {
          x: x + (cellW - 1.5) / 2,
          y: y + cellH / 2 + 4,
          "text-anchor": "middle",
          fill: fg,
          "font-size": 10.5,
          "font-weight": "bold"
        }, svg);
        cTxt.textContent = metric === "rank" ? `#${cell.val}` : window.GII.State.formatNum(cell.val, 1);

        attachTooltip(
          rect,
          `<div class="tt-title">${ec.name} (${ec.iso3})</div>
           <div><strong>${pm.code} ${pm.name}</strong></div>
           <div>Score: <strong>${window.GII.State.formatNum(cell.obs?.score, 2)}</strong> &nbsp;|&nbsp; Rank: <strong>${cell.obs?.rank != null ? "#" + cell.obs.rank : "—"}</strong></div>
           ${cell.obs?.value != null ? `<div>Raw Value: <strong>${window.GII.State.formatNum(cell.obs.value, 2)}</strong></div>` : ""}`
        );
      });
    });

    return svg;
  }

  /* ========================================================================
     6. Inline Sparkline SVG Generator (for Country Profile Table)
     ======================================================================== */
  function buildSparklineHTML(vals, invert = false) {
    const valid = vals.map((v, i) => (v != null ? { v, i } : null)).filter(Boolean);
    if (valid.length < 2) return `<span style="color:#94a3b8;font-size:11px">—</span>`;
    const W = 78, H = 20, pad = 3;
    const minV = Math.min(...valid.map((d) => d.v));
    const maxV = Math.max(...valid.map((d) => d.v));
    const xS = (i) => pad + (i / (vals.length - 1)) * (W - 2 * pad);
    const yS = (v) => {
      const r = maxV === minV ? 0.5 : (v - minV) / (maxV - minV);
      return invert ? pad + r * (H - 2 * pad) : H - pad - r * (H - 2 * pad);
    };
    const pts = valid.map((d) => `${xS(d.i).toFixed(1)},${yS(d.v).toFixed(1)}`).join(" ");
    const first = valid[0];
    const last = valid[valid.length - 1];
    const improved = invert ? last.v <= first.v : last.v >= first.v;
    const stroke = improved ? "#059669" : "#d97706";
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="vertical-align:middle">
      <polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="1.8" />
      <circle cx="${xS(last.i).toFixed(1)}" cy="${yS(last.v).toFixed(1)}" r="2.4" fill="${stroke}" />
    </svg>`;
  }

  window.GII = window.GII || {};
  window.GII.Charts = {
    renderTimeSeriesChart,
    renderRankingsBarChart,
    renderRadarChart,
    renderScatterChart,
    renderHeatmapChart,
    buildSparklineHTML
  };
})();
