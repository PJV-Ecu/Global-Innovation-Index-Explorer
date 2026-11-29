/* ==========================================================================
   js/export.js — CSV, High-DPI PNG, Standalone SVG & Native Vector EPS Engine
   Generates genuine %!PS-Adobe-3.0 EPSF-3.0 vector PostScript for LaTeX/journals
   ========================================================================== */
(function () {
  "use strict";

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 250);
  }

  function sanitizeFilename(name) {
    return String(name || "gii_export")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  /* ------------------------------------------------------------------------
     1. CSV Exporter (RFC 4180 + UTF-8 BOM for Excel compatibility)
     ------------------------------------------------------------------------ */
  function escapeCsvCell(val) {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function downloadCSV(filename, headers, rows) {
    const lines = [];
    if (headers && headers.length) {
      lines.push(headers.map(escapeCsvCell).join(","));
    }
    for (const row of rows) {
      lines.push(row.map(escapeCsvCell).join(","));
    }
    const csvContent = "\uFEFF" + lines.join("\r\n") + "\r\n";
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    triggerBlobDownload(blob, sanitizeFilename(filename).replace(/\.csv$/i, "") + ".csv");
  }

  /* ------------------------------------------------------------------------
     2. Publication SVG Clone Builder (adds crisp white bg, title & citation)
     ------------------------------------------------------------------------ */
  function buildPublicationSVG(svgEl, meta = {}) {
    const vbAttr = svgEl.getAttribute("viewBox");
    let origW = 920, origH = 500;
    if (vbAttr) {
      const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4) {
        origW = parts[2];
        origH = parts[3];
      }
    } else {
      origW = Number(svgEl.getAttribute("width")) || svgEl.clientWidth || 920;
      origH = Number(svgEl.getAttribute("height")) || svgEl.clientHeight || 500;
    }

    const title = meta.title || "";
    const subtitle = meta.subtitle || "";
    const indSrc = meta.indicatorSource
      ? ` | Indicator source: ${String(meta.indicatorSource).slice(0, 72)}${String(meta.indicatorSource).length > 72 ? "..." : ""}`
      : "";
    const footerLine1 =
      meta.footer ||
      `Source: Adapted from WIPO Global Innovation Index Datasets (2021-2026), CC BY 4.0${indSrc}.`;
    const footerLine2 =
      meta.disclaimer ||
      "Independent academic/research adaptation by PJV-Ecu (github.com/PJV-Ecu/Global-Innovation-Index-Explorer); not endorsed by WIPO.";

    const topPad = title ? (subtitle ? 58 : 38) : 0;
    const botPad = 42;
    const totalW = origW;
    const totalH = origH + topPad + botPad;

    const ns = "http://www.w3.org/2000/svg";
    const outSvg = document.createElementNS(ns, "svg");
    outSvg.setAttribute("xmlns", ns);
    outSvg.setAttribute("version", "1.1");
    outSvg.setAttribute("width", String(totalW));
    outSvg.setAttribute("height", String(totalH));
    outSvg.setAttribute("viewBox", `0 0 ${totalW} ${totalH}`);
    outSvg.style.fontFamily = "Helvetica, Arial, sans-serif";

    // Crisp publication white background
    const bg = document.createElementNS(ns, "rect");
    bg.setAttribute("x", "0");
    bg.setAttribute("y", "0");
    bg.setAttribute("width", String(totalW));
    bg.setAttribute("height", String(totalH));
    bg.setAttribute("fill", "#ffffff");
    outSvg.appendChild(bg);

    // Header Title & Subtitle
    if (title) {
      const tEl = document.createElementNS(ns, "text");
      tEl.setAttribute("x", "24");
      tEl.setAttribute("y", "26");
      tEl.setAttribute("fill", "#0f172a");
      tEl.setAttribute("font-size", "16");
      tEl.setAttribute("font-weight", "bold");
      tEl.setAttribute("font-family", "Helvetica, Arial, sans-serif");
      tEl.textContent = title;
      outSvg.appendChild(tEl);

      if (subtitle) {
        const sEl = document.createElementNS(ns, "text");
        sEl.setAttribute("x", "24");
        sEl.setAttribute("y", "45");
        sEl.setAttribute("fill", "#475569");
        sEl.setAttribute("font-size", "12");
        sEl.setAttribute("font-family", "Helvetica, Arial, sans-serif");
        sEl.textContent = subtitle;
        outSvg.appendChild(sEl);
      }
    }

    // Clone inner chart graphics inside translated group
    const contentGroup = document.createElementNS(ns, "g");
    if (topPad > 0) {
      contentGroup.setAttribute("transform", `translate(0, ${topPad})`);
    }

    const clonedChart = svgEl.cloneNode(true);
    // Normalize dark-mode text/grid colors on export so exported figures are always print-ready
    clonedChart.querySelectorAll("[data-export-fill]").forEach((el) => {
      el.setAttribute("fill", el.getAttribute("data-export-fill"));
    });
    clonedChart.querySelectorAll("[data-export-stroke]").forEach((el) => {
      el.setAttribute("stroke", el.getAttribute("data-export-stroke"));
    });

    while (clonedChart.firstChild) {
      contentGroup.appendChild(clonedChart.firstChild);
    }
    outSvg.appendChild(contentGroup);

    // Two-line Citation, Adaptation & Academic/Research Notice Footer
    if (footerLine1) {
      const fEl1 = document.createElementNS(ns, "text");
      fEl1.setAttribute("x", "24");
      fEl1.setAttribute("y", String(totalH - 23));
      fEl1.setAttribute("fill", "#475569");
      fEl1.setAttribute("font-size", "10");
      fEl1.setAttribute("font-style", "italic");
      fEl1.setAttribute("font-family", "Helvetica, Arial, sans-serif");
      fEl1.textContent = footerLine1;
      outSvg.appendChild(fEl1);
    }
    if (footerLine2) {
      const fEl2 = document.createElementNS(ns, "text");
      fEl2.setAttribute("x", "24");
      fEl2.setAttribute("y", String(totalH - 9));
      fEl2.setAttribute("fill", "#64748b");
      fEl2.setAttribute("font-size", "9.5");
      fEl2.setAttribute("font-family", "Helvetica, Arial, sans-serif");
      fEl2.textContent = footerLine2;
      outSvg.appendChild(fEl2);
    }

    return { svg: outSvg, width: totalW, height: totalH };
  }

  /* ------------------------------------------------------------------------
     3. Standalone SVG Download
     ------------------------------------------------------------------------ */
  function downloadSVG(svgEl, filename, meta = {}) {
    if (!svgEl) return;
    const { svg } = buildPublicationSVG(svgEl, meta);
    const serializer = new XMLSerializer();
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(svg);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    triggerBlobDownload(blob, sanitizeFilename(filename).replace(/\.svg$/i, "") + ".svg");
  }

  /* ------------------------------------------------------------------------
     4. High-DPI (300 DPI / 3x) PNG Download
     ------------------------------------------------------------------------ */
  function downloadPNG(svgEl, filename, meta = {}, scale = 3) {
    if (!svgEl) return;
    const { svg, width, height } = buildPublicationSVG(svgEl, meta);
    const serializer = new XMLSerializer();
    const xml = serializer.serializeToString(svg);
    const svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = function () {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);

      canvas.toBlob((pngBlob) => {
        if (pngBlob) {
          triggerBlobDownload(pngBlob, sanitizeFilename(filename).replace(/\.png$/i, "") + ".png");
        }
      }, "image/png");
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  /* ------------------------------------------------------------------------
     5. Native Vector PostScript EPS (%!PS-Adobe-3.0 EPSF-3.0) Compiler
     ------------------------------------------------------------------------ */
  function parseColorWithAlpha(colorStr, extraOpacity = 1) {
    if (!colorStr || colorStr === "none" || colorStr === "transparent") return null;
    const s = colorStr.trim();
    let r = 0, g = 0, b = 0, a = 1;

    if (s.startsWith("#")) {
      const hex = s.slice(1);
      if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16) / 255;
        g = parseInt(hex[1] + hex[1], 16) / 255;
        b = parseInt(hex[2] + hex[2], 16) / 255;
      } else if (hex.length >= 6) {
        r = parseInt(hex.slice(0, 2), 16) / 255;
        g = parseInt(hex.slice(2, 4), 16) / 255;
        b = parseInt(hex.slice(4, 6), 16) / 255;
        if (hex.length === 8) {
          a = parseInt(hex.slice(6, 8), 16) / 255;
        }
      }
    } else if (s.startsWith("rgb")) {
      const nums = s.match(/[\d.]+/g);
      if (nums && nums.length >= 3) {
        r = Number(nums[0]) / 255;
        g = Number(nums[1]) / 255;
        b = Number(nums[2]) / 255;
        if (nums.length >= 4) a = Number(nums[3]);
      }
    } else {
      const named = {
        white: [1, 1, 1],
        black: [0, 0, 0],
        gray: [0.5, 0.5, 0.5],
        grey: [0.5, 0.5, 0.5],
        red: [0.86, 0.15, 0.15],
        blue: [0.11, 0.31, 0.85],
        green: [0.02, 0.59, 0.41]
      };
      if (named[s.toLowerCase()]) {
        [r, g, b] = named[s.toLowerCase()];
      }
    }

    const alpha = Math.max(0, Math.min(1, a * extraOpacity));
    if (alpha <= 0.001) return null;

    // Composite semi-transparent fills cleanly against white [1, 1, 1] for Level-2/3 EPS
    const cr = alpha * r + (1 - alpha) * 1.0;
    const cg = alpha * g + (1 - alpha) * 1.0;
    const cb = alpha * b + (1 - alpha) * 1.0;
    return [
      Number(cr.toFixed(4)),
      Number(cg.toFixed(4)),
      Number(cb.toFixed(4))
    ];
  }

  // 2D Affine Matrix [a, b, c, d, e, f]
  function matMul(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }

  function applyMat(m, x, y) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  function parseTransformAttr(str) {
    let mat = [1, 0, 0, 1, 0, 0];
    if (!str) return mat;
    const re = /(\w+)\s*\(([^)]*)\)/g;
    let match;
    while ((match = re.exec(str)) !== null) {
      const fn = match[1];
      const args = match[2].trim().split(/[\s,]+/).map(Number);
      if (fn === "translate") {
        const tx = args[0] || 0;
        const ty = args[1] || 0;
        mat = matMul(mat, [1, 0, 0, 1, tx, ty]);
      } else if (fn === "scale") {
        const sx = args[0] != null ? args[0] : 1;
        const sy = args[1] != null ? args[1] : sx;
        mat = matMul(mat, [sx, 0, 0, sy, 0, 0]);
      } else if (fn === "rotate") {
        const deg = args[0] || 0;
        const rad = (deg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const cx = args[1] || 0;
        const cy = args[2] || 0;
        if (cx || cy) {
          mat = matMul(mat, [1, 0, 0, 1, cx, cy]);
          mat = matMul(mat, [cos, sin, -sin, cos, 0, 0]);
          mat = matMul(mat, [1, 0, 0, 1, -cx, -cy]);
        } else {
          mat = matMul(mat, [cos, sin, -sin, cos, 0, 0]);
        }
      }
    }
    return mat;
  }

  function toPostScriptLatin1String(text) {
    if (!text) return "";
    // Normalize common typographic glyphs to clean ISO-8859-1 / ASCII
    const normalized = String(text)
      .replace(/[–—−]/g, "-")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, "...")
      .replace(/★/g, "*")
      .replace(/▲/g, "+")
      .replace(/▼/g, "-")
      .replace(/Δ/g, "Delta ")
      .replace(/ρ/g, "rho")
      .replace(/†/g, "+")
      .replace(/•/g, "-");

    let out = "";
    for (let i = 0; i < normalized.length; i++) {
      const code = normalized.charCodeAt(i);
      const ch = normalized[i];
      if (ch === "\\" || ch === "(" || ch === ")") {
        out += "\\" + ch;
      } else if (code >= 32 && code <= 126) {
        out += ch;
      } else if (code >= 160 && code <= 255) {
        // Octal escape for ISO-8859-1 (accents like é, ü, ô, ñ, ç)
        out += "\\" + code.toString(8).padStart(3, "0");
      } else {
        // Transliterate common Central/Eastern European letters (e.g. Türkiye / Côte)
        const fallback = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        out += fallback.replace(/[^\x20-\x7E]/g, "");
      }
    }
    return out;
  }

  function svgPathToPS(dStr, mat, pageH) {
    if (!dStr) return "";
    const tokens = dStr.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g);
    if (!tokens) return "";

    const cmds = [];
    let i = 0;
    let cmd = "";
    let curX = 0, curY = 0;
    let startX = 0, startY = 0;

    const psPt = (x, y) => {
      const [tx, ty] = applyMat(mat, x, y);
      return `${tx.toFixed(2)} ${(pageH - ty).toFixed(2)}`;
    };

    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cmd = tokens[i++];
      }
      if (cmd === "M" || cmd === "m") {
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        curX = cmd === "m" ? curX + x : x;
        curY = cmd === "m" ? curY + y : y;
        startX = curX;
        startY = curY;
        cmds.push(`${psPt(curX, curY)} moveto`);
        cmd = cmd === "m" ? "l" : "L";
      } else if (cmd === "L" || cmd === "l") {
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        curX = cmd === "l" ? curX + x : x;
        curY = cmd === "l" ? curY + y : y;
        cmds.push(`${psPt(curX, curY)} lineto`);
      } else if (cmd === "H" || cmd === "h") {
        const x = Number(tokens[i++]);
        curX = cmd === "h" ? curX + x : x;
        cmds.push(`${psPt(curX, curY)} lineto`);
      } else if (cmd === "V" || cmd === "v") {
        const y = Number(tokens[i++]);
        curY = cmd === "v" ? curY + y : y;
        cmds.push(`${psPt(curX, curY)} lineto`);
      } else if (cmd === "C" || cmd === "c") {
        const x1 = Number(tokens[i++]), y1 = Number(tokens[i++]);
        const x2 = Number(tokens[i++]), y2 = Number(tokens[i++]);
        const x = Number(tokens[i++]), y = Number(tokens[i++]);
        const ax1 = cmd === "c" ? curX + x1 : x1;
        const ay1 = cmd === "c" ? curY + y1 : y1;
        const ax2 = cmd === "c" ? curX + x2 : x2;
        const ay2 = cmd === "c" ? curY + y2 : y2;
        curX = cmd === "c" ? curX + x : x;
        curY = cmd === "c" ? curY + y : y;
        cmds.push(`${psPt(ax1, ay1)} ${psPt(ax2, ay2)} ${psPt(curX, curY)} curveto`);
      } else if (cmd === "A" || cmd === "a") {
        // Approximate elliptical SVG arc endpoint cleanly as segment for compact shapes
        i += 5;
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        curX = cmd === "a" ? curX + x : x;
        curY = cmd === "a" ? curY + y : y;
        cmds.push(`${psPt(curX, curY)} lineto`);
      } else if (cmd === "Z" || cmd === "z") {
        curX = startX;
        curY = startY;
        cmds.push("closepath");
        cmd = "";
      } else {
        i++;
      }
    }
    return cmds.join(" ");
  }

  function compileSVGToEPS(svgEl, meta = {}) {
    const { svg, width, height } = buildPublicationSVG(svgEl, meta);
    const W = Math.ceil(width);
    const H = Math.ceil(height);

    const ps = [];
    ps.push("%!PS-Adobe-3.0 EPSF-3.0");
    ps.push(`%%BoundingBox: 0 0 ${W} ${H}`);
    ps.push(`%%HiResBoundingBox: 0.0000 0.0000 ${width.toFixed(4)} ${height.toFixed(4)}`);
    ps.push(`%%Title: (${toPostScriptLatin1String(meta.title || "Global Innovation Index Figure")})`);
    ps.push("%%Creator: (GII Explorer by PJV-Ecu - github.com/PJV-Ecu/Global-Innovation-Index-Explorer)");
    ps.push("%%Copyright: (Adapted from WIPO GII Datasets 2021-2026, CC BY 4.0. Independent adaptation by PJV-Ecu not endorsed by WIPO; solely for non-commercial academic/research use.)");
    ps.push(`%%CreationDate: (${new Date().toISOString()})`);
    ps.push("%%LanguageLevel: 2");
    ps.push("%%Pages: 1");
    ps.push("%%EndComments");
    ps.push("%%BeginProlog");
    // Re-encode Helvetica family to ISOLatin1Encoding for international country names
    ps.push("/ReEncodeISO {");
    ps.push("  findfont dup length dict begin");
    ps.push("  { 1 index /FID ne { def } { pop pop } ifelse } forall");
    ps.push("  /Encoding ISOLatin1Encoding def");
    ps.push("  currentdict end definefont pop");
    ps.push("} bind def");
    ps.push("/Helvetica-ISO /Helvetica ReEncodeISO");
    ps.push("/Helvetica-Bold-ISO /Helvetica-Bold ReEncodeISO");
    ps.push("/Helvetica-Oblique-ISO /Helvetica-Oblique ReEncodeISO");
    ps.push("%%EndProlog");
    ps.push("%%Page: 1 1");
    ps.push("gsave");
    ps.push("1 setlinejoin 1 setlinecap");

    function emitPaint(pathCmd, el, inheritedOpacity) {
      if (!pathCmd) return;
      const elOp = el.getAttribute("opacity") != null ? Number(el.getAttribute("opacity")) : 1;
      const op = inheritedOpacity * elOp;

      const fillAttr = el.getAttribute("fill");
      const strokeAttr = el.getAttribute("stroke");
      const fillOp = el.getAttribute("fill-opacity") != null ? Number(el.getAttribute("fill-opacity")) : 1;
      const strokeOp = el.getAttribute("stroke-opacity") != null ? Number(el.getAttribute("stroke-opacity")) : 1;
      const strokeW = el.getAttribute("stroke-width") != null ? Number(el.getAttribute("stroke-width")) : 1;
      const dashAttr = el.getAttribute("stroke-dasharray");

      const fillRgb = fillAttr === "none" ? null : parseColorWithAlpha(fillAttr || "#000000", op * fillOp);
      const strokeRgb = !strokeAttr || strokeAttr === "none" || strokeW <= 0 ? null : parseColorWithAlpha(strokeAttr, op * strokeOp);

      if (!fillRgb && !strokeRgb) return;

      if (fillRgb && strokeRgb) {
        ps.push(`newpath ${pathCmd}`);
        ps.push(`gsave ${fillRgb.join(" ")} setrgbcolor fill grestore`);
        emitStrokeProps(strokeRgb, strokeW, dashAttr);
        ps.push("stroke");
        if (dashAttr && dashAttr !== "none") ps.push("[] 0 setdash");
      } else if (fillRgb) {
        ps.push(`newpath ${pathCmd} ${fillRgb.join(" ")} setrgbcolor fill`);
      } else if (strokeRgb) {
        ps.push(`newpath ${pathCmd}`);
        emitStrokeProps(strokeRgb, strokeW, dashAttr);
        ps.push("stroke");
        if (dashAttr && dashAttr !== "none") ps.push("[] 0 setdash");
      }
    }

    function emitStrokeProps(rgb, widthVal, dashAttr) {
      ps.push(`${rgb.join(" ")} setrgbcolor ${Number(widthVal).toFixed(2)} setlinewidth`);
      if (dashAttr && dashAttr !== "none") {
        const nums = dashAttr
          .trim()
          .split(/[\s,]+/)
          .map(Number)
          .filter((n) => Number.isFinite(n) && n >= 0);
        if (nums.length) {
          ps.push(`[${nums.join(" ")}] 0 setdash`);
        }
      } else {
        ps.push("[] 0 setdash");
      }
    }

    function walkNode(node, parentMat, parentOpacity) {
      if (node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (tag === "defs" || tag === "clippath" || tag === "title" || tag === "desc") return;
      if (node.getAttribute("display") === "none" || node.getAttribute("visibility") === "hidden") return;

      const localMat = parseTransformAttr(node.getAttribute("transform"));
      const mat = matMul(parentMat, localMat);
      const nodeOp = node.getAttribute("opacity") != null ? Number(node.getAttribute("opacity")) : 1;
      const curOp = parentOpacity * nodeOp;

      if (tag === "svg" || tag === "g") {
        for (let c = node.firstChild; c; c = c.nextSibling) {
          walkNode(c, mat, curOp);
        }
        return;
      }

      if (tag === "rect") {
        const x = Number(node.getAttribute("x") || 0);
        const y = Number(node.getAttribute("y") || 0);
        const w = Number(node.getAttribute("width") || 0);
        const h = Number(node.getAttribute("height") || 0);
        if (w <= 0 || h <= 0) return;
        const p1 = applyMat(mat, x, y);
        const p2 = applyMat(mat, x + w, y);
        const p3 = applyMat(mat, x + w, y + h);
        const p4 = applyMat(mat, x, y + h);
        const cmd =
          `${p1[0].toFixed(2)} ${(H - p1[1]).toFixed(2)} moveto ` +
          `${p2[0].toFixed(2)} ${(H - p2[1]).toFixed(2)} lineto ` +
          `${p3[0].toFixed(2)} ${(H - p3[1]).toFixed(2)} lineto ` +
          `${p4[0].toFixed(2)} ${(H - p4[1]).toFixed(2)} lineto closepath`;
        emitPaint(cmd, node, parentOpacity);
      } else if (tag === "line") {
        const x1 = Number(node.getAttribute("x1") || 0);
        const y1 = Number(node.getAttribute("y1") || 0);
        const x2 = Number(node.getAttribute("x2") || 0);
        const y2 = Number(node.getAttribute("y2") || 0);
        const p1 = applyMat(mat, x1, y1);
        const p2 = applyMat(mat, x2, y2);
        const cmd =
          `${p1[0].toFixed(2)} ${(H - p1[1]).toFixed(2)} moveto ` +
          `${p2[0].toFixed(2)} ${(H - p2[1]).toFixed(2)} lineto`;
        if (!node.getAttribute("fill")) node.setAttribute("fill", "none");
        emitPaint(cmd, node, parentOpacity);
      } else if (tag === "polyline" || tag === "polygon") {
        const ptsRaw = (node.getAttribute("points") || "").trim();
        if (!ptsRaw) return;
        const coords = ptsRaw.split(/[\s,]+/).map(Number);
        if (coords.length < 4) return;
        const parts = [];
        for (let k = 0; k + 1 < coords.length; k += 2) {
          const pt = applyMat(mat, coords[k], coords[k + 1]);
          parts.push(`${pt[0].toFixed(2)} ${(H - pt[1]).toFixed(2)} ${k === 0 ? "moveto" : "lineto"}`);
        }
        if (tag === "polygon") parts.push("closepath");
        emitPaint(parts.join(" "), node, parentOpacity);
      } else if (tag === "circle") {
        const cx = Number(node.getAttribute("cx") || 0);
        const cy = Number(node.getAttribute("cy") || 0);
        const r = Number(node.getAttribute("r") || 0);
        if (r <= 0) return;
        const center = applyMat(mat, cx, cy);
        const scaleApprox = Math.hypot(mat[0], mat[1]) || 1;
        const sr = r * scaleApprox;
        const cmd = `${center[0].toFixed(2)} ${(H - center[1]).toFixed(2)} ${sr.toFixed(2)} 0 360 arc closepath`;
        emitPaint(cmd, node, parentOpacity);
      } else if (tag === "path") {
        const cmd = svgPathToPS(node.getAttribute("d"), mat, H);
        emitPaint(cmd, node, parentOpacity);
      } else if (tag === "text") {
        const rawText = node.textContent || "";
        const cleanStr = toPostScriptLatin1String(rawText.trim());
        if (!cleanStr) return;

        const x = Number(node.getAttribute("x") || 0);
        const y = Number(node.getAttribute("y") || 0);
        const fontSize = Number(String(node.getAttribute("font-size") || "11").replace(/px$/i, "")) || 11;
        const weight = (node.getAttribute("font-weight") || "").toLowerCase();
        const style = (node.getAttribute("font-style") || "").toLowerCase();
        const anchor = (node.getAttribute("text-anchor") || "start").toLowerCase();
        const baseline = (node.getAttribute("dominant-baseline") || "").toLowerCase();
        const fillRgb = parseColorWithAlpha(node.getAttribute("fill") || "#0f172a", curOp) || [0.06, 0.09, 0.16];

        let fontName = "/Helvetica-ISO";
        if (weight === "bold" || Number(weight) >= 600) {
          fontName = "/Helvetica-Bold-ISO";
        } else if (style === "italic" || style === "oblique") {
          fontName = "/Helvetica-Oblique-ISO";
        }

        // Compute transformed position and rotation angle
        const pos = applyMat(mat, x, y);
        const angleRad = Math.atan2(mat[1], mat[0]);
        const angleDeg = (-angleRad * 180) / Math.PI;
        const dyAdjust = baseline === "middle" || baseline === "central" ? -fontSize * 0.34 : 0;

        ps.push("gsave");
        ps.push(`${fontName} findfont ${fontSize.toFixed(2)} scalefont setfont`);
        ps.push(`${fillRgb.join(" ")} setrgbcolor`);
        ps.push(`${pos[0].toFixed(2)} ${(H - pos[1]).toFixed(2)} translate`);
        if (Math.abs(angleDeg) > 0.05) {
          ps.push(`${angleDeg.toFixed(2)} rotate`);
        }
        ps.push(`0 ${dyAdjust.toFixed(2)} moveto`);
        if (anchor === "middle") {
          ps.push(`(${cleanStr}) dup stringwidth pop 2 div neg 0 rmoveto show`);
        } else if (anchor === "end") {
          ps.push(`(${cleanStr}) dup stringwidth pop neg 0 rmoveto show`);
        } else {
          ps.push(`(${cleanStr}) show`);
        }
        ps.push("grestore");
      }
    }

    walkNode(svg, [1, 0, 0, 1, 0, 0], 1);

    ps.push("grestore");
    ps.push("showpage");
    ps.push("%%Trailer");
    ps.push("%%EOF");

    return ps.join("\n") + "\n";
  }

  function downloadEPS(svgEl, filename, meta = {}) {
    if (!svgEl) return;
    const epsText = compileSVGToEPS(svgEl, meta);
    const blob = new Blob([epsText], { type: "application/postscript;charset=latin1" });
    triggerBlobDownload(blob, sanitizeFilename(filename).replace(/\.eps$/i, "") + ".eps");
  }

  window.GII = window.GII || {};
  window.GII.Export = {
    downloadCSV,
    downloadSVG,
    downloadPNG,
    downloadEPS,
    compileSVGToEPS
  };
})();
