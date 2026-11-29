// Charts for the theme-survey talk. Data: deck-data.json, inlined as #deck-data. Each [data-viz] element
// is drawn by VIZ[name] when its slide starts, redrawn when the light/dark theme changes, and every mark
// carries a hover tip placed with window.placeTip. UI colours come from theme tokens (css()); theme
// colours drawn as data come from the data.
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("deck-data").textContent);
  var T = D.themes;
  var DARK = T.filter(function (t) { return t.polarity === "dark"; });
  var LIGHT = T.filter(function (t) { return t.polarity === "light"; });
  DARK.forEach(function (t, i) { t.pos = i + 1; });
  LIGHT.forEach(function (t, i) { t.pos = i + 1; });
  var ACC = D.accents;
  var root = document.documentElement;
  var reduce = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("nomotion"); };
  var css = function (n) { return getComputedStyle(root).getPropertyValue(n).trim(); };
  var fmt = d3.format(",");
  var f1 = d3.format(".1f"), f2 = d3.format(".2f");
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var cz = function (s) { return window.codeify ? window.codeify(s) : esc(s); };
  var band = function (t) { var b = Math.ceil(t.pos / 10) * 10; return "a top-" + b + " " + t.polarity + " theme"; };
  var short = function (name) { return name.length > 26 ? name.slice(0, 24) + "…" : name; };

  // ------------------------------------------------------------------ numbers in the prose
  var count = function (xs, f) { return xs.filter(f).length; };
  var N = {
    darkCount: DARK.length,
    semanticCount: count(T, function (t) { return t.semantic.semanticTokenColors; }),
    pureBlack: count(DARK, function (t) { return t.page === "#000000"; }),
    charcoal: count(DARK, function (t) { return t.pageLch.l >= 0.18 && t.pageLch.l <= 0.30; }),
    pureWhite: count(LIGHT, function (t) { return t.page === "#ffffff"; }),
    punctLoud: count(T, function (t) { return t.cats.punctuation.lc > t.inkLc + 1; }),
    punctColour: count(T, function (t) { return t.cats.punctuation.c >= 0.05; }),
    lightComment45: count(LIGHT, function (t) { return t.commentLc >= 45; }),
    darkComment45: count(DARK, function (t) { return t.commentLc >= 45; }),
    deutan: count(T, function (t) { return t.cvd.deutan.pairs.length > 0; }),
    normal: count(T, function (t) { return t.cvd.normal.pairs.length > 0; }),
    bundledCount: count(T, function (t) { return !!t.bundled; }),
    defaultDarkComment: f1(D.builtins[0].commentLc),
  };
  (function () {
    var ext = {}; T.forEach(function (t) { ext[t.extension] = t; });
    var all = Object.values(ext), tot = d3.sum(all, function (t) { return t.installs; });
    N.pre2021Share = Math.round(100 * d3.sum(all.filter(function (t) { return t.published < "2021"; }), function (t) { return t.installs; }) / tot) + "%";
    N.extensions = all.length;
  })();
  var fillN = function () { document.querySelectorAll("[data-n]").forEach(function (el) { var k = el.getAttribute("data-n"); if (k in N) el.textContent = N[k]; }); };
  fillN();

  // ------------------------------------------------------------------ helpers
  function tipOf(el) {
    var t = d3.select(el).select(":scope > .vtip");
    if (t.empty()) t = d3.select(el).append("div").attr("class", "vtip").style("opacity", 0);
    return t;
  }
  /** Bind a hover tip; lines(d) returns [title, line, line…] (plain text, codeified). */
  // Move overlapping labels apart: try small vertical shifts, else hide the label (its mark keeps a tip).
  function declutter(sel, width) {
    var placed = [];
    var hit = function (b) { return placed.some(function (p) { return b.x < p.x + p.width + 2 && p.x < b.x + b.width + 2 && b.y < p.y + p.height && p.y < b.y + b.height; }); };
    sel.each(function () {
      var node = this, y0 = +node.getAttribute("y"), shifts = [0, -11, 11, -22, 22];
      for (var i = 0; i < shifts.length; i++) {
        node.setAttribute("y", y0 + shifts[i]);
        var b = node.getBBox();
        if (width && b.x + b.width > width) { node.setAttribute("text-anchor", "end"); node.setAttribute("x", +node.getAttribute("x") - b.width - 18); b = node.getBBox(); }
        if (!hit(b)) { placed.push(b); return; }
      }
      node.setAttribute("y", y0); node.style.display = "none";
    });
  }
  function tips(sel, el, lines) {
    var tip = tipOf(el);
    sel.attr("data-interactive", "").classed("hit", true)
      .on("pointerenter pointermove", function (ev, d) {
        var L = lines(d, this).filter(function (x) { return x !== ""; });
        tip.html("<b>" + esc(L[0]) + "</b>" + L.slice(1).map(function (s) { return "<br>" + cz(s); }).join("")).style("opacity", 1);
        window.placeTip(tip, d3.pointer(ev, el), el);
      })
      .on("pointerleave", function () { tip.style("opacity", 0); });
  }
  function svgIn(el, w, h) {
    d3.select(el).selectAll("svg,canvas").remove();
    return d3.select(el).append("svg").attr("viewBox", [0, 0, w, h]).attr("width", w).attr("height", h).style("max-width", "100%");
  }
  function enter(nodes, opts) {
    if (reduce() || !window.gsap || !nodes.length) return;
    gsap.from(nodes, Object.assign({ opacity: 0, duration: 0.6, ease: "power2.out", stagger: { amount: 0.8 } }, opts || {}));
  }
  // OKLab and OKLCH from sRGB hex, and back (Ottosson). D3 v7's colour module has Lab and HCL, not OKLab.
  var toLin = function (u) { u /= 255; return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4); };
  var fromLin = function (u) { u = u <= 0.0031308 ? 12.92 * u : 1.055 * Math.pow(u, 1 / 2.4) - 0.055; return Math.round(Math.max(0, Math.min(1, u)) * 255); };
  function oklab(hex) {
    var c = d3.rgb(hex), r = toLin(c.r), g = toLin(c.g), b = toLin(c.b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q };
  }
  function oklch(hex) { var o = oklab(hex); return { l: o.l, c: Math.hypot(o.a, o.b), h: (Math.atan2(o.b, o.a) * 180 / Math.PI + 360) % 360 }; }
  // OKLCH to linear sRGB, or null when the colour is outside sRGB.
  function oklchLinear(L, C, H) {
    var a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
    var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), q = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    var rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * q, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * q];
    return rgb.every(function (v) { return v >= -1e-6 && v <= 1 + 1e-6; }) ? rgb : null;
  }
  /** OKLCH to hex, gamut-mapped like culori's clampChroma: lightness and hue held, chroma reduced only as far as sRGB needs. */
  function oklchHex(L, C, H) {
    if (!oklchLinear(L, C, H)) { var lo = 0, hi = C; for (var k = 0; k < 24; k++) { var mid = (lo + hi) / 2; if (oklchLinear(L, mid, H)) lo = mid; else hi = mid; } C = lo; }
    var a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
    var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), q = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    var r = fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * q), g = fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * q), bb = fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * q);
    return d3.rgb(r, g, bb).formatHex();
  }
  var oklabDist = function (x, y) { var a = oklab(x), b = oklab(y); return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b); };
  var mixHex = function (a, b, t) { return d3.interpolateRgb(a, b)(t); };
  var hueFamily = function (c) {
    if (c.c < 0.04) return "neutral";
    var h = c.h;
    if (h >= 10 && h < 40) return "red";
    if (h < 75 && h >= 40) return "orange";
    if (h < 110 && h >= 75) return "yellow";
    if (h < 165 && h >= 110) return "green";
    if (h < 220 && h >= 165) return "cyan";
    if (h < 275 && h >= 220) return "blue";
    if (h < 320 && h >= 275) return "violet";
    return "pink";
  };
  var FAMILIES = ["red", "orange", "yellow", "green", "cyan", "blue", "violet", "pink", "neutral"];
  // A representative swatch for each hue family (a data colour: the family's own hue).
  var FAMILY_HUE = { red: 25, orange: 55, yellow: 95, green: 140, cyan: 195, blue: 250, violet: 300, pink: 345 };
  var familyColor = function (f) { return f === "neutral" ? css("--muted-foreground") : oklchHex(0.72, 0.13, FAMILY_HUE[f]); };
  // Characters each category colours in the sample.
  var CHARS = {};
  D.sample.forEach(function (line) { line.forEach(function (tk) { if (tk[1] !== "space") CHARS[tk[1]] = (CHARS[tk[1]] || 0) + tk[0].length; }); });
  var TOTAL_CHARS = d3.sum(Object.values(CHARS));

  /** Paint the sample in a theme's colours into a <pre>. colour(cat, i, j) gives each token's colour. */
  function paintSample(pre, page, colour, animate, dur) {
    var spans = pre.__spans;
    if (!spans) {
      pre.textContent = "";
      spans = [];
      D.sample.forEach(function (line, i) {
        line.forEach(function (tk, j) { var s = document.createElement("span"); s.textContent = tk[0]; s.__cat = tk[1]; s.__i = i; s.__j = j; pre.appendChild(s); spans.push(s); });
        pre.appendChild(document.createTextNode("\n"));
      });
      pre.__spans = spans;
    }
    var set = function (el, props) { if (animate && window.gsap && !reduce()) gsap.to(el, Object.assign({ duration: dur || 0.45, ease: "sine.inOut", overwrite: "auto" }, props)); else Object.assign(el.style, props); };
    set(pre, { backgroundColor: page });
    spans.forEach(function (s) { if (s.__cat !== "space") set(s, { color: colour(s.__cat, s.__i, s.__j) }); });
  }
  var themeColour = function (t) { return function (cat, i, j) { return t.sample[i][j][2] || t.ink; }; };

  // ------------------------------------------------------------------ the whole page in a theme
  // A theme's colours mapped onto the deck's tokens, set inline on <html>; body.themed turns on a short
  // colour transition. Reset restores the deck's own tokens. (A class on <body>, not <html>, so the
  // redraw observer on <html> does not fire.)
  var THEME_VARS = ["--background", "--foreground", "--card", "--card-foreground", "--popover", "--popover-foreground", "--muted", "--muted-foreground", "--secondary", "--secondary-foreground", "--accent", "--accent-foreground", "--primary", "--primary-foreground", "--border", "--input", "--ring", "--destructive", "--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"];
  function pageTheme(t) {
    var page = t.page, ink = t.ink, side = (t.ui && t.ui.sideBar) || mixHex(page, ink, 0.04), line = (t.ui && t.ui.lineHighlight) || mixHex(page, ink, 0.07);
    var key = t.cats.keyword.hex;
    return {
      "--background": page, "--foreground": ink, "--card": side, "--card-foreground": ink, "--popover": side, "--popover-foreground": ink,
      "--muted": line, "--muted-foreground": t.cats.comment.hex, "--secondary": line, "--secondary-foreground": ink, "--accent": line, "--accent-foreground": ink,
      "--primary": key, "--primary-foreground": page, "--border": mixHex(page, ink, 0.16), "--input": mixHex(page, ink, 0.2), "--ring": key,
      "--destructive": (t.ui && t.ui.error) || t.cats.string.hex,
      "--chart-1": t.cats.string.hex, "--chart-2": t.cats.function.hex, "--chart-3": t.cats.number.hex, "--chart-4": t.cats.type.hex, "--chart-5": t.cats.constant.hex,
    };
  }
  var themedBy = null, deckColours = null, themeTween = null;
  /** Any colour the deck or a theme uses, as #rrggbb, so GSAP can interpolate it (it cannot read oklch()). */
  function asHex(v) {
    v = String(v || "").trim();
    var m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+|none)/i.exec(v);
    if (m) return oklchHex(m[2] ? +m[1] / 100 : +m[1], +m[3], m[4] === "none" ? 0 : +m[4]);
    var c = d3.color(v);
    return c ? c.formatHex() : null;
  }
  /** Tween the deck's colour variables to `vars` (hex), then call done. */
  function tweenVars(vars, dur, done) {
    var from = {};
    THEME_VARS.forEach(function (k) { var cur = root.style.getPropertyValue(k) || getComputedStyle(root).getPropertyValue(k); from[k] = asHex(cur) || vars[k]; root.style.setProperty(k, from[k]); });
    if (themeTween) themeTween.kill();
    if (!window.gsap || reduce() || !dur) { Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); }); if (done) done(); return; }
    themeTween = gsap.to(root, Object.assign({ duration: dur, ease: "sine.inOut", onComplete: done }, vars));
  }
  function applyPageTheme(t, label, dur) {
    var vars = pageTheme(t);
    if (!themedBy) { deckColours = {}; THEME_VARS.forEach(function (k) { deckColours[k] = asHex(getComputedStyle(root).getPropertyValue(k)); }); }
    document.body.classList.add("themed");
    tweenVars(vars, dur == null ? 0.6 : dur);
    themedBy = label || t.name;
    document.querySelectorAll("[data-themed-name]").forEach(function (el) { el.textContent = themedBy; });
    document.querySelectorAll("[data-reset-theme]").forEach(function (el) { el.hidden = false; });
  }
  function resetPageTheme() {
    if (!themedBy) return;
    themedBy = null;
    var back = {}; THEME_VARS.forEach(function (k) { if (deckColours && deckColours[k]) back[k] = deckColours[k]; });
    tweenVars(back, 0.5, function () { if (!themedBy) { THEME_VARS.forEach(function (k) { root.style.removeProperty(k); }); document.body.classList.remove("themed"); } });
    document.querySelectorAll("[data-reset-theme]").forEach(function (el) { el.hidden = true; });
    // The explorer's "dress the page" toggle no longer holds once the deck's colours are back.
    var exBtn = document.getElementById("exPage"), exHost = document.getElementById("explorer");
    if (exBtn) { exBtn.classList.remove("on"); exBtn.setAttribute("aria-pressed", "false"); }
    if (exHost) exHost.__themePage = false;
  }
  /** The median theme as a theme-shaped object, for pageTheme(). */
  function medianTheme(mode) {
    var a = D.average[mode], cats = {};
    Object.keys(a.cats).forEach(function (c) { cats[c] = { hex: a.cats[c] }; });
    return { name: "The median " + mode + " theme", page: a.page, ink: a.ink, ui: null, cats: cats };
  }

  // ------------------------------------------------------------------ the charts
  var VIZ = {};
  /** HTML for a palette strip: the theme's text and syntax colours as chips on its own page colour. */
  function chips(t) {
    var cs = [t.ink, t.cats.keyword.hex, t.cats.string.hex, t.cats.function.hex, t.cats.type.hex, t.cats.number.hex, t.cats.constant.hex, t.cats.comment.hex];
    return "<span class=\"chips\" style=\"background:" + t.page + "\">" + cs.map(function (c) { return "<i style=\"background:" + c + "\"></i>"; }).join("") + "</span>";
  }

  // The average theme: cycle real themes, then settle on the median.
  VIZ.hook = function (el) {
    var pre = el.querySelector("#hookCode"), name = el.querySelector("#hookName"), legend = el.querySelector("#hookLegend");
    var mode = el.__mode || "dark";
    var avg = D.average[mode];
    var median = function () { paintSample(pre, avg.page, function (cat) { return cat === "plain" ? avg.ink : (avg.cats[cat] || avg.ink); }, true, 1.1); name.textContent = "The median " + mode + " theme"; applyPageTheme(medianTheme(mode), null, 1.1); };
    legend.innerHTML = "";
    var set = mode === "dark" ? DARK : LIGHT;
    ["keyword", "string", "function", "type", "number", "constant", "comment", "punctuation"].forEach(function (cat) {
      var hex = avg.cats[cat];
      var spread = d3.median(set, function (t) { return oklabDist(t.cats[cat].hex, hex); });
      var sw = document.createElement("span");
      sw.className = "swatch"; sw.innerHTML = "<i></i>" + cat;
      sw.querySelector("i").style.background = hex;
      sw.__d = { cat: cat, hex: hex, spread: spread };
      legend.appendChild(sw);
    });
    tips(d3.select(legend).selectAll(".swatch").datum(function () { return this.__d; }), el, function (d) {
      return [d.cat, "median " + d.hex, "themes sit a median OKLab " + f2(d.spread) + " from it", "OKLab median of " + set.length + " " + mode + " themes"];
    });
    if (reduce() || !window.gsap) { median(); return; }
    var picks = d3.shuffle(set.slice()).slice(0, 10);
    if (el.__tl) el.__tl.kill();
    var tl = el.__tl = gsap.timeline();
    picks.forEach(function (t) {
      tl.call(function () { paintSample(pre, t.page, themeColour(t), true, 0.7); name.textContent = t.name; applyPageTheme(t, null, 0.7); });
      tl.to({}, { duration: 0.75 });
    });
    tl.call(function () { median(); });
  };

  // Why OKLCH: equal HSL lightness, unequal perceived lightness.
  VIZ.hsl = function (el) {
    var hues = [0, 60, 120, 180, 240, 300], w = 460, h = 160, m = { t: 16, r: 78, b: 22, l: 30 };
    var data = hues.map(function (hh) { var c = "hsl(" + hh + ",100%,50%)"; var hex = d3.color(c).formatHex(); return { hsl: c, hex: hex, L: oklch(hex).l }; });
    var svg = svgIn(el, w, h);
    var x = d3.scaleBand(hues, [m.l, w - m.r]).padding(0.25), y = d3.scaleLinear([0, 1], [h - m.b, m.t]);
    svg.append("g").attr("class", "axis").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(4));
    var bars = svg.append("g").selectAll("rect").data(data).join("rect")
      .attr("x", function (d, i) { return x(hues[i]); }).attr("width", x.bandwidth())
      .attr("y", function (d) { return y(d.L); }).attr("height", function (d) { return y(0) - y(d.L); })
      .attr("rx", 3).attr("fill", function (d) { return d.hex; });
    // The reference line goes over the bars; its label sits in the right margin, clear of every bar.
    svg.append("line").attr("x1", m.l).attr("x2", w - m.r + 6).attr("y1", y(0.5)).attr("y2", y(0.5)).attr("stroke", css("--foreground")).attr("stroke-width", 1.5).attr("stroke-dasharray", "5 4");
    svg.append("text").attr("class", "lbl").attr("x", w - m.r + 10).attr("y", y(0.5) + 4).text("HSL: 50%");
    svg.append("g").selectAll("text.v").data(data).join("text").attr("class", "lbl")
      .attr("x", function (d, i) { return x(hues[i]) + x.bandwidth() / 2; }).attr("y", function (d) { return y(d.L) - 4; }).attr("text-anchor", "middle")
      .text(function (d) { return f2(d.L); });
    tips(bars, el, function (d) { return [d.hsl, "OKLCH lightness " + f2(d.L), d.hex]; });
    if (!reduce() && window.gsap) gsap.from(bars.nodes(), { attr: { y: y(0), height: 0 }, duration: 0.8, ease: "power2.out", stagger: 0.07 });
  };

  // Backgrounds: a stacked tile histogram of page lightness on a neutral mid-grey panel, so black and
  // white tiles both read without borders and identical pages stack into visible columns.
  VIZ.lcmap = function (el) {
    var w = el.clientWidth || 1100, m = { t: 22, r: 14, b: 40, l: 14 }, binW = 0.02, nb = Math.round(1 / binW) + 1;
    var bins = d3.range(nb).map(function () { return []; });
    T.slice().sort(function (a, b) { return a.pageLch.l - b.pageLch.l || b.installs - a.installs; }).forEach(function (t) { bins[Math.min(nb - 1, Math.round(t.pageLch.l / binW))].push(t); });
    var tw = (w - m.l - m.r) / nb, th = Math.min(tw * 0.62, 16), maxStack = d3.max(bins, function (b) { return b.length; });
    var h = m.t + maxStack * (th + 2) + m.b + 8;
    var svg = svgIn(el, w, h);
    var x = function (i) { return m.l + i * tw; }, base = h - m.b;
    svg.append("rect").attr("x", m.l - 6).attr("y", m.t - 14).attr("width", w - m.l - m.r + 12).attr("height", base - m.t + 20).attr("rx", 8).attr("fill", css("--muted-foreground"));
    svg.append("rect").attr("x", x(Math.round(0.18 / binW)) - 2).attr("width", (Math.round(0.30 / binW) - Math.round(0.18 / binW) + 1) * tw + 4).attr("y", m.t - 14).attr("height", base - m.t + 20).attr("fill", css("--background")).attr("opacity", 0.14);
    var axis = d3.scaleLinear([0, 1], [m.l + tw / 2, x(nb - 1) + tw / 2]);
    svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (base + 8) + ")").call(d3.axisBottom(axis).ticks(10));
    svg.append("text").attr("x", w - m.r).attr("y", h - 4).attr("text-anchor", "end").text("OKLCH lightness of the editor background →");
    var tiles = [];
    bins.forEach(function (b, i) { b.forEach(function (t, k) { tiles.push({ t: t, x: x(i) + 1, y: base - (k + 1) * (th + 2) + 2 }); }); });
    var rects = svg.append("g").selectAll("rect").data(tiles).join("rect")
      .attr("x", function (d) { return d.x; }).attr("y", function (d) { return d.y; }).attr("width", tw - 2).attr("height", th).attr("rx", 2.5).attr("fill", function (d) { return d.t.page; });
    var note = function (i, text, k) { var b = bins[i]; if (!b.length) return; svg.append("text").attr("class", "lbl").attr("x", i < 3 ? x(i) + 2 : i > nb - 6 ? x(i) + tw - 2 : x(i) + tw / 2).attr("y", base - b.length * (th + 2) - 6 - (k || 0)).attr("text-anchor", i > nb - 6 ? "end" : i < 3 ? "start" : "middle").style("fill", css("--background")).text(text); };
    note(nb - 1, N.pureWhite + " × #ffffff");
    if (N.pureBlack) note(0, N.pureBlack + " × #000000");
    svg.append("text").attr("x", x(Math.round(0.24 / binW)) + tw / 2).attr("y", m.t).attr("text-anchor", "middle").style("fill", css("--background")).style("font-weight", 600).text("charcoal and slate, L 0.18–0.30: " + N.charcoal + " dark themes");
    tips(rects, el, function (d) { return [d.t.name, d.t.polarity + " · #" + d.t.pos + " by installs", "page " + d.t.page, "L " + f2(d.t.pageLch.l) + " · chroma " + f2(d.t.pageLch.c) + " · hue " + Math.round(d.t.pageLch.h) + "°"]; });
    if (!reduce() && window.gsap) gsap.from(rects.nodes(), { y: "-=" + (base - m.t), opacity: 0, duration: 0.7, ease: "bounce.out", stagger: { amount: 1.1, from: "start" } });
  };

  // Surfaces: each theme a column, each surface a block at its lightness.
  var SURF = [["activityBar", "activity bar"], ["sideBar", "sidebar"], ["tabs", "tabs"], ["editor", "editor"], ["lineHighlight", "current line"], ["statusBar", "status bar"]];
  VIZ.horizon = function (el) {
    // Each theme a building: a spine from its darkest to its lightest surface, with each surface a
    // block at its lightness. A mid-grey panel lets black and white blocks read without outlines.
    var w = el.clientWidth || 1100, h = 380, m = { t: 18, r: 14, b: 30, l: 44 };
    var cols = T.slice().sort(function (a, b) { return a.pageLch.l - b.pageLch.l; });
    var svg = svgIn(el, w, h);
    var x = d3.scaleBand(cols.map(function (t) { return t.extension + t.polarity; }), [m.l, w - m.r]).padding(0.12);
    var y = d3.scaleLinear([0, 1], [h - m.b - 6, m.t + 6]);
    svg.append("rect").attr("x", m.l - 6).attr("y", m.t - 6).attr("width", w - m.l - m.r + 12).attr("height", h - m.t - m.b + 6).attr("rx", 8).attr("fill", css("--muted-foreground"));
    svg.append("g").attr("class", "axis").attr("transform", "translate(" + (m.l - 8) + ",0)").call(d3.axisLeft(y).ticks(5));
    svg.append("text").attr("x", w - m.r).attr("y", h - 6).attr("text-anchor", "end").text("100 themes, darkest editor left → · the large block is the editor");
    var blocks = [], spines = [];
    cols.forEach(function (t) {
      var Ls = [];
      SURF.forEach(function (s) {
        var hex = s[0] === "editor" ? t.page : t.ui[s[0]], L = s[0] === "editor" ? t.pageLch.l : t.uiL[s[0]];
        if (hex && L != null) { blocks.push({ t: t, s: s[1], hex: hex, L: L, editor: s[0] === "editor" }); Ls.push(L); }
      });
      spines.push({ t: t, lo: d3.min(Ls), hi: d3.max(Ls) });
    });
    var bw = x.bandwidth();
    svg.append("g").selectAll("rect").data(spines).join("rect")
      .attr("x", function (d) { return x(d.t.extension + d.t.polarity) + bw * 0.35; }).attr("width", bw * 0.3)
      .attr("y", function (d) { return y(d.hi); }).attr("height", function (d) { return Math.max(1, y(d.lo) - y(d.hi)); })
      .attr("fill", css("--background")).attr("opacity", 0.28);
    blocks.sort(function (a, b) { return a.editor - b.editor; }); // the editor on top
    var rects = svg.append("g").selectAll("rect").data(blocks).join("rect")
      .attr("x", function (d) { return x(d.t.extension + d.t.polarity) - (d.editor ? 1 : 0); }).attr("width", function (d) { return bw + (d.editor ? 2 : 0); })
      .attr("y", function (d) { return y(d.L) - (d.editor ? 6 : 2.5); }).attr("height", function (d) { return d.editor ? 12 : 5; }).attr("rx", 1.5)
      .attr("fill", function (d) { return d.hex; });
    tips(rects, el, function (d) { return [d.t.name, d.s + ": " + d.hex, "L " + f2(d.L) + (d.editor ? "" : " (editor " + f2(d.t.pageLch.l) + ")")]; });
    enter(rects.nodes(), { y: "+=20", stagger: { amount: 1 } });
  };

  // Readability: a beeswarm per element, with its APCA threshold.
  function dodge(data, x, r) {
    var placed = [];
    data.sort(function (a, b) { return x(a) - x(b); }).forEach(function (d) {
      var cx = x(d), cy = 0, ok = false, step = 0;
      while (!ok) {
        cy = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (r * 2 + 0.5);
        ok = placed.every(function (p) { return Math.hypot(p.cx - cx, p.cy - cy) >= r * 2 + 0.5 || Math.abs(p.cx - cx) > r * 2; });
        step++;
      }
      d.cx = cx; d.cy = cy; placed.push(d);
    });
    return data;
  }
  VIZ.audit = function (el) {
    var ROWS = [["Body text", "inkLc", 60], ["Comments", "commentLc", 45], ["Line numbers", "lineNumberLc", 30]];
    var w = Math.max(el.clientWidth || 1000, +(el.dataset.minw || 0)), rowH = 120, m = { t: 10, r: 20, b: 30, l: 120 }, h = m.t + m.b + rowH * ROWS.length, r = 4.5;
    var svg = svgIn(el, w, h);
    var x = d3.scaleLinear([0, 110], [m.l, w - m.r]);
    svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (h - m.b) + ")").call(d3.axisBottom(x).ticks(11));
    svg.append("text").attr("x", w - m.r).attr("y", h - 2).attr("text-anchor", "end").text("APCA |Lc| on the editor background →");
    var all = [];
    ROWS.forEach(function (row, i) {
      var cy0 = m.t + rowH * i + rowH / 2;
      svg.append("text").attr("class", "lbl").attr("x", 8).attr("y", cy0 - 6).text(row[0]);
      var dk = DARK.filter(function (t) { return t[row[1]] != null; }), lt = LIGHT.filter(function (t) { return t[row[1]] != null; });
      svg.append("text").attr("x", 8).attr("y", cy0 + 10).text("dark " + count(dk, function (t) { return t[row[1]] >= row[2]; }) + "/" + dk.length + " · light " + count(lt, function (t) { return t[row[1]] >= row[2]; }) + "/" + lt.length);
      svg.append("line").attr("x1", x(row[2])).attr("x2", x(row[2])).attr("y1", cy0 - rowH / 2 + 6).attr("y2", cy0 + rowH / 2 - 6).attr("stroke", css("--destructive")).attr("stroke-dasharray", "4 3");
      svg.append("text").attr("x", x(row[2]) + 4).attr("y", cy0 - rowH / 2 + 16).text("Lc " + row[2]);
      var pts = dodge(dk.concat(lt).map(function (t) { return { t: t, v: t[row[1]], row: row }; }), function (d) { return x(d.v); }, r);
      pts.forEach(function (d) { d.cy += cy0; all.push(d); });
    });
    var dots = svg.append("g").selectAll("circle").data(all).join("circle")
      .attr("cx", function (d) { return d.cx; }).attr("cy", function (d) { return d.cy; }).attr("r", r)
      .attr("fill", function (d) { return d.t.polarity === "dark" ? css("--foreground") : css("--background"); })
      .attr("stroke", css("--foreground")).attr("stroke-width", 1)
      .attr("opacity", function (d) { return d.v >= d.row[2] ? 1 : 0.55; });
    tips(dots, el, function (d) { return [d.t.name, d.row[0] + ": Lc " + f1(d.v) + (d.v >= d.row[2] ? " (passes " : " (below ") + d.row[2] + ")", d.t.polarity + " · #" + d.t.pos + " by installs"]; });
    svg.append("text").attr("x", w - m.r).attr("y", m.t + 10).attr("text-anchor", "end").text("● dark theme   ○ light theme");
    enter(dots.nodes(), { scale: 0, transformOrigin: "50% 50%", stagger: { amount: 1.2, from: "random" } });
  };

  // Same themes, two contrast metrics: each theme's weakest syntax accent, by WCAG 2 and by APCA.
  var weakest = function (t, k) { return d3.min(ACC, function (c) { return t.cats[c][k]; }); };
  N.flipWD = f2(d3.median(DARK, function (t) { return weakest(t, "wcag"); }));
  N.flipWL = f2(d3.median(LIGHT, function (t) { return weakest(t, "wcag"); }));
  N.flipAD = f1(d3.median(DARK, function (t) { return weakest(t, "lc"); }));
  N.flipAL = f1(d3.median(LIGHT, function (t) { return weakest(t, "lc"); }));
  VIZ.flip = function (el) {
    var PANELS = [["WCAG 2 ratio", "wcag", [1, 8], function (v) { return f2(v) + ":1"; }], ["APCA |Lc|", "lc", [0, 90], function (v) { return "Lc " + f1(v); }]];
    var w = el.clientWidth || 1100, gap = 40, pw = (w - gap) / 2, rowH = 92, m = { t: 34, b: 30, l: 56, r: 14 }, h = m.t + rowH * 2 + m.b, r = 4.2;
    var svg = svgIn(el, w, h), dots = [];
    PANELS.forEach(function (P, k) {
      var x0 = k * (pw + gap), x = d3.scaleLinear(P[2], [x0 + m.l, x0 + pw - m.r]);
      var med = { dark: d3.median(DARK, function (t) { return weakest(t, P[1]); }), light: d3.median(LIGHT, function (t) { return weakest(t, P[1]); }) };
      var winner = med.dark > med.light ? "dark" : "light";
      svg.append("text").attr("class", "lbl").attr("x", x0).attr("y", 14).text(P[0] + ": favours " + winner + " themes");
      svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (h - m.b) + ")").call(d3.axisBottom(x).ticks(6));
      [["dark", DARK], ["light", LIGHT]].forEach(function (row, i) {
        var cy = m.t + rowH * i + rowH / 2;
        svg.append("text").attr("x", x0).attr("y", cy + 4).text(row[0]);
        var pts = dodge(row[1].map(function (t) { return { t: t, v: weakest(t, P[1]), pol: row[0], P: P }; }), function (d) { return x(d.v); }, r);
        pts.forEach(function (d) { d.cy += cy; dots.push(d); });
        svg.append("line").attr("x1", x(med[row[0]])).attr("x2", x(med[row[0]])).attr("y1", cy - rowH / 2 + 8).attr("y2", cy + rowH / 2 - 8).attr("stroke", css("--foreground")).attr("stroke-width", 3);
        svg.append("text").attr("class", "lbl").attr("x", x(med[row[0]]) + 6).attr("y", cy - rowH / 2 + 16).text("median " + P[3](med[row[0]]));
      });
    });
    var c = svg.append("g").selectAll("circle").data(dots).join("circle").attr("cx", function (d) { return d.cx; }).attr("cy", function (d) { return d.cy; }).attr("r", r)
      .attr("fill", function (d) { return d.pol === "dark" ? css("--foreground") : css("--background"); }).attr("stroke", css("--foreground")).attr("stroke-width", 1).attr("opacity", 0.75);
    tips(c, el, function (d) { var acc = ACC.slice().sort(function (a, b) { return d.t.cats[a][d.P[1]] - d.t.cats[b][d.P[1]]; })[0]; return [d.t.name, d.P[0] + ": " + d.P[3](d.v) + " (" + acc + ", " + d.t.cats[acc].hex + ")", d.pol + " · #" + d.t.pos + " by installs"]; });
    enter(c.nodes(), { scale: 0, transformOrigin: "50% 50%", stagger: { amount: 1, from: "random" } });
  };

  // Every token in every theme: colour on its own page, faded below Lc 60.
  VIZ.matrix = function (el) {
    var cats = D.categories, w = el.clientWidth || 1000, gap = 30, colW = (w - gap) / 2, m = { t: 70, l: 4 };
    var cw = (colW - m.l) / cats.length, rh = 6.5, h = m.t + rh * 50 + 8;
    var svg = svgIn(el, w, h), cells = [];
    [["dark", DARK], ["light", LIGHT]].forEach(function (p, k) {
      var x0 = k * (colW + gap) + m.l;
      svg.append("text").attr("class", "lbl").attr("x", x0).attr("y", 12).text(p[0] + " themes, by install rank ↓");
      cats.forEach(function (c, j) { svg.append("text").attr("transform", "translate(" + (x0 + j * cw + cw / 2) + "," + (m.t - 6) + ") rotate(-55)").text(c); });
      p[1].forEach(function (t, i) { cats.forEach(function (c, j) { cells.push({ t: t, c: c, x: x0 + j * cw, y: m.t + i * rh }); }); });
    });
    var g = svg.append("g").attr("shape-rendering", "crispEdges");
    // One block per cell, no frame: the token's colour blended toward its own page by how far it falls below Lc 60.
    var fg = g.selectAll("rect.fg").data(cells).join("rect").attr("class", "fg")
      .attr("x", function (d) { return d.x; }).attr("y", function (d) { return d.y; }).attr("width", cw + 0.5).attr("height", rh + 0.5)
      .attr("fill", function (d) { var c = d.t.cats[d.c]; return mixHex(d.t.page, c.hex, Math.max(0.12, Math.min(1, c.lc / 60))); });
    tips(fg, el, function (d) { var c = d.t.cats[d.c]; return [d.t.name, d.c + ": " + c.hex + " on " + d.t.page, "APCA Lc " + f1(c.lc) + " · WCAG " + f2(c.wcag) + ":1"]; });
    if (!reduce() && window.gsap) gsap.from(g.node(), { opacity: 0, duration: 0.8 });
  };

  // Attention budget: chroma against contrast per category.
  VIZ.budget = function (el) {
    var cats = D.categories, w = el.clientWidth || 1000, h = 380, m = { t: 16, r: 24, b: 36, l: 48 };
    var pts = [];
    [["dark", DARK], ["light", LIGHT]].forEach(function (p) { cats.forEach(function (c) {
      pts.push({ pol: p[0], c: c, C: d3.median(p[1], function (t) { return t.cats[c].c; }), Lc: d3.median(p[1], function (t) { return t.cats[c].lc; }), hex: D.average[p[0]].cats[c], share: (CHARS[c] || 0) / TOTAL_CHARS });
    }); });
    var svg = svgIn(el, w, h);
    var x = d3.scaleLinear([0, d3.max(pts, function (d) { return d.C; }) * 1.12], [m.l, w - m.r]);
    var y = d3.scaleLinear([d3.min(pts, function (d) { return d.Lc; }) - 8, d3.max(pts, function (d) { return d.Lc; }) + 6], [h - m.b, m.t]);
    var rr = d3.scaleSqrt([0, d3.max(pts, function (d) { return d.share; })], [3, 22]);
    svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (h - m.b) + ")").call(d3.axisBottom(x).ticks(6));
    svg.append("g").attr("class", "axis").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(6));
    svg.append("text").attr("x", w - m.r).attr("y", h - 4).attr("text-anchor", "end").text("median OKLCH chroma: louder colour →");
    svg.append("text").attr("x", m.l + 4).attr("y", m.t + 8).text("↑ median APCA Lc: more readable");
    var pairs = d3.groups(pts, function (d) { return d.c; });
    svg.append("g").selectAll("line").data(pairs).join("line")
      .attr("x1", function (p) { return x(p[1][0].C); }).attr("y1", function (p) { return y(p[1][0].Lc); }).attr("x2", function (p) { return x(p[1][1].C); }).attr("y2", function (p) { return y(p[1][1].Lc); })
      .attr("stroke", css("--border"));
    var dots = svg.append("g").selectAll("circle").data(pts).join("circle")
      .attr("cx", function (d) { return x(d.C); }).attr("cy", function (d) { return y(d.Lc); }).attr("r", function (d) { return rr(d.share); })
      .attr("fill", function (d) { return d.hex; }).attr("stroke", css("--foreground")).attr("stroke-width", 1).attr("stroke-dasharray", function (d) { return d.pol === "light" ? "3 2" : null; });
    svg.append("g").selectAll("text.n").data(pts.filter(function (d) { return d.pol === "dark"; })).join("text").attr("class", "lbl")
      .attr("x", function (d) { return x(d.C) + rr(d.share) + 3; }).attr("y", function (d) { return y(d.Lc) + 4; }).text(function (d) { return d.c; })
      .call(function (sel) { declutter(sel, w); });
    svg.append("text").attr("x", w - m.r).attr("y", m.t + 8).attr("text-anchor", "end").text("solid: dark themes · dashed: light themes");
    tips(dots, el, function (d) { return [d.c + " (" + d.pol + ")", "median chroma " + f2(d.C) + " · median Lc " + f1(d.Lc), "median colour " + d.hex, f1(d.share * 100) + "% of the sample's characters"]; });
    enter(dots.nodes(), { scale: 0, transformOrigin: "50% 50%" });
  };

  // Token categories to hue families.
  VIZ.chord = function (el) {
    var cats = ["keyword", "storage", "string", "function", "type", "number", "constant", "property", "comment"];
    var names = cats.concat(FAMILIES), n = names.length;
    var M = d3.range(n).map(function () { return d3.range(n).map(function () { return 0; }); });
    var members = {}; // "i:j" -> the real token colours that ribbon counts
    T.forEach(function (t) { cats.forEach(function (c, i) { var j = cats.length + FAMILIES.indexOf(hueFamily(t.cats[c])); M[i][j]++; M[j][i]++; (members[i + ":" + j] = members[i + ":" + j] || []).push(t.cats[c].hex); }); });
    // The median, in OKLab, of a set of real colours: what each arc and ribbon is painted.
    var medianOf = function (hexes) {
      var labs = hexes.map(oklab), L = d3.median(labs, function (o) { return o.l; }), A = d3.median(labs, function (o) { return o.a; }), B = d3.median(labs, function (o) { return o.b; });
      return oklchHex(L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360);
    };
    var catColour = cats.map(function (c) { return medianOf(T.map(function (t) { return t.cats[c].hex; })); });
    var size = Math.min(el.clientWidth || 700, 620), outer = size / 2 - 70, inner = outer - 12;
    var svg = svgIn(el, el.clientWidth || size, size);
    var g = svg.append("g").attr("transform", "translate(" + (el.clientWidth || size) / 2 + "," + size / 2 + ")");
    var chords = d3.chord().padAngle(6 / inner).sortSubgroups(d3.descending)(M);
    var colorOf = function (i) { return i < cats.length ? catColour[i] : familyColor(FAMILIES[i - cats.length]); };
    var ribbonColour = function (d) { var c = d.source.index < cats.length ? d.source.index : d.target.index, f = c === d.source.index ? d.target.index : d.source.index; var m = members[c + ":" + f]; return m && m.length ? medianOf(m) : colorOf(f); };
    var arcs = g.append("g").selectAll("path").data(chords.groups).join("path").attr("d", d3.arc().innerRadius(inner).outerRadius(outer)).attr("fill", function (d) { return colorOf(d.index); }).attr("stroke", css("--border"));
    g.append("g").selectAll("text").data(chords.groups).join("text").attr("class", "lbl")
      .each(function (d) { d.angle = (d.startAngle + d.endAngle) / 2; })
      .attr("dy", "0.35em")
      .attr("transform", function (d) { return "rotate(" + (d.angle * 180 / Math.PI - 90) + ") translate(" + (outer + 8) + ")" + (d.angle > Math.PI ? " rotate(180)" : ""); })
      .attr("text-anchor", function (d) { return d.angle > Math.PI ? "end" : null; })
      .text(function (d) { return names[d.index]; });
    var rib = g.append("g").attr("fill-opacity", 0.72).selectAll("path").data(chords.filter(function (c) { return c.source.index < cats.length !== c.target.index < cats.length; })).join("path")
      .attr("d", d3.ribbon().radius(inner - 1))
      .attr("fill", ribbonColour)
      .attr("stroke", css("--background")).attr("stroke-width", 0.5);
    tips(rib, el, function (d) { var c = d.source.index < cats.length ? d.source.index : d.target.index, f = c === d.source.index ? d.target.index : d.source.index; return [names[c] + " → " + names[f], M[c][f] + " of 100 themes", "painted their median colour, " + ribbonColour(d)]; });
    tips(arcs, el, function (d) { return [names[d.index], d.index < cats.length ? "a token category, painted its median colour across 100 themes: " + catColour[d.index] : "a hue family (OKLCH)", d.value + " theme-category pairs"]; });
    rib.on("pointerenter.hl", function (ev, d) { rib.classed("dim", function (o) { return o !== d; }); }).on("pointerleave.hl", function () { rib.classed("dim", false); });
    if (!reduce() && window.gsap) gsap.from(rib.nodes(), { opacity: 0, duration: 0.6, stagger: { amount: 1 } });
  };

  // Family tree: tree-of-life style radial steps, radius by colour distance.
  var FAMILY_NAMES = [["One Dark", /one dark|atom one|one monokai/i], ["Dracula", /dracula/i], ["Monokai", /monokai/i], ["Solarized", /solarized/i], ["Gruvbox", /gruvbox/i], ["Nord", /nord/i], ["Material", /material|palenight/i], ["Tokyo Night", /tokyo/i], ["Catppuccin", /catppuccin/i], ["GitHub", /github/i], ["Night Owl", /night owl/i], ["Ayu", /ayu/i]];
  var familyOf = function (name) { for (var i = 0; i < FAMILY_NAMES.length; i++) if (FAMILY_NAMES[i][1].test(name)) return FAMILY_NAMES[i][0]; return null; };
  VIZ.tree = function (el) {
    // The colour-distance tree, cut into families of themes that look alike. Each family is named after
    // its most-installed member; themes that join nothing before the cut are "loners".
    var pol = el.__mode || "dark", set = pol === "dark" ? DARK : LIGHT, byExt = {};
    set.forEach(function (t) { byExt[t.extension] = t; });
    var rootN = d3.hierarchy(D.tree[pol]);
    // Split the tree top-down until no family holds more than 12 themes.
    var groups = [];
    (function walk(d) { if (!d.children || d.leaves().length <= 12) groups.push(d); else d.children.forEach(walk); })(rootN);
    var fams = groups.map(function (g) { var ts = g.leaves().map(function (l) { return byExt[l.data.extension]; }).filter(Boolean).sort(function (a, b) { return b.installs - a.installs; }); return { ts: ts, spread: g.data.height || 0 }; });
    var loners = fams.filter(function (f) { return f.ts.length === 1; }).map(function (f) { return f.ts[0]; });
    var real = fams.filter(function (f) { return f.ts.length > 1; }).sort(function (a, b) { return b.ts.length - a.ts.length; });
    var card = function (title, sub, ts) {
      return "<div class=\"card fam\"><h3>" + esc(title) + "</h3><p class=\"muted fam-sub\">" + esc(sub) + "</p><ul>" + ts.map(function (t) {
        return "<li data-ext=\"" + esc(t.extension) + "\">" + chips(t) + "<span>" + esc(short(t.name)) + "</span><em>#" + t.pos + "</em></li>"; }).join("") + "</ul></div>";
    };
    var biggest = groups.reduce(function (a, g) { return Math.max(a, g.leaves().length); }, 0);
    document.querySelectorAll('[data-n="famCount"]').forEach(function (n) { n.textContent = real.length; });
    document.querySelectorAll('[data-n="famLoners"]').forEach(function (n) { n.textContent = loners.length; });
    document.querySelectorAll('[data-n="famPol"]').forEach(function (n) { n.textContent = pol; });
    void biggest;
    el.innerHTML = "<div class=\"fams\">" + real.map(function (f) { return card("The " + short(f.ts[0].name) + " look", f.ts.length + " themes · within OKLab " + f2(f.spread), f.ts); }).join("")
      + (loners.length ? card("Loners", loners.length + " themes that resemble no other closely", loners) : "") + "</div>";
    var tip = tipOf(el);
    el.querySelectorAll("li[data-ext]").forEach(function (li) {
      var t = byExt[li.getAttribute("data-ext")];
      li.setAttribute("data-interactive", "");
      li.addEventListener("pointermove", function (ev) { var fam = familyOf(t.name); tip.html("<b>" + esc(t.name) + "</b><br>" + cz(pol + " · #" + t.pos + " by installs · " + fmt(t.installs) + " installs") + "<br>" + cz("page " + t.page + " · keyword " + t.cats.keyword.hex) + (fam ? "<br>" + cz("named family: " + fam) : "")).style("opacity", 1); window.placeTip(tip, d3.pointer(ev, el), el); });
      li.addEventListener("pointerleave", function () { tip.style("opacity", 0); });
    });
    enter(Array.from(el.querySelectorAll(".fam")), { y: 16, stagger: 0.07 });
  };

  // Where is my theme: a brushable scatterplot.
  var LABEL = /^(Dracula Theme|One Dark Pro|Tokyo Night|Catppuccin Mocha|Catppuccin Latte|GitHub Dark Default|GitHub Light Default|Night Owl|Nord|Monokai Pro|Material Theme|Gruvbox Dark Medium|Solarized Light\+|SynthWave '84|Cobalt2|Shades of Purple|Ayu Mirage|Atom One Light|Noctis|Andromeda)$/;
  VIZ.quad = function (el) {
    var mode = el.__mode || "chroma", q = (document.getElementById("findTheme").value || "").trim().toLowerCase();
    var w = el.clientWidth || 1000, h = 420, m = { t: 14, r: 20, b: 36, l: 48 };
    var yk = mode === "chroma" ? function (t) { return t.accentChroma; } : function (t) { return t.warmth; };
    var svg = svgIn(el, w, h);
    var x = d3.scaleLinear().domain(d3.extent(T, function (t) { return t.inkLc; })).nice().range([m.l, w - m.r]);
    var y = d3.scaleLinear().domain(d3.extent(T, yk)).nice().range([h - m.b, m.t]);
    var mx = d3.median(T, function (t) { return t.inkLc; }), my = d3.median(T, yk);
    svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (h - m.b) + ")").call(d3.axisBottom(x).ticks(8));
    svg.append("g").attr("class", "axis").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(6));
    svg.append("line").attr("x1", x(mx)).attr("x2", x(mx)).attr("y1", m.t).attr("y2", h - m.b).attr("stroke", css("--border"));
    svg.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(my)).attr("y2", y(my)).attr("stroke", css("--border"));
    svg.append("text").attr("x", w - m.r).attr("y", h - 4).attr("text-anchor", "end").text("body text APCA Lc: more readable →");
    svg.append("text").attr("x", m.l + 4).attr("y", m.t + 8).text(mode === "chroma" ? "↑ mean accent chroma: louder" : "↑ warmth: warm accents up, cool down");
    var match = function (t) { return q && t.name.toLowerCase().indexOf(q) >= 0; };
    var dots = svg.append("g").selectAll("circle").data(T).join("circle")
      .attr("cx", function (t) { return x(t.inkLc); }).attr("cy", function (t) { return y(yk(t)); }).attr("r", function (t) { return match(t) ? 9 : 6; })
      .attr("fill", function (t) { return t.polarity === "dark" ? t.page : "none"; }).attr("stroke", function (t) { return t.cats.keyword.hex; }).attr("stroke-width", 2.5)
      .classed("dim", function (t) { return q && !match(t); });
    svg.append("g").selectAll("text").data(T.filter(function (t) { return q ? match(t) : LABEL.test(t.name); })).join("text").attr("class", "lbl")
      .attr("x", function (t) { return x(t.inkLc) + 9; }).attr("y", function (t) { return y(yk(t)) + 4; }).text(function (t) { return short(t.name); })
      .call(function (sel) { declutter(sel.sort(function (a, b) { return b.installs - a.installs; }), w); });
    tips(dots, el, function (t) { return [t.name, t.polarity + " · #" + t.pos + " by installs · " + fmt(t.installs) + " installs", "body text Lc " + f1(t.inkLc) + " · accent chroma " + f2(t.accentChroma) + " · warmth " + f2(t.warmth)]; });
    var out = svg.append("text").attr("x", m.l + 4).attr("y", m.t + 24).attr("class", "lbl");
    var brush = d3.brush().extent([[m.l, m.t], [w - m.r, h - m.b]]).on("brush end", function (ev) {
      if (!ev.selection) { dots.classed("dim", function (t) { return q && !match(t); }); out.text(""); return; }
      var s = ev.selection, inside = T.filter(function (t) { var px = x(t.inkLc), py = y(yk(t)); return px >= s[0][0] && px <= s[1][0] && py >= s[0][1] && py <= s[1][1]; });
      dots.classed("dim", function (t) { return inside.indexOf(t) < 0; });
      out.text(inside.length + " selected: " + inside.slice(0, 6).map(function (t) { return short(t.name); }).join(", ") + (inside.length > 6 ? "…" : ""));
    });
    svg.insert("g", ":first-child").attr("data-interactive", "").call(brush);
    enter(dots.nodes(), { scale: 0, transformOrigin: "50% 50%", stagger: { amount: 0.8, from: "random" } });
  };

  // Light against dark: paired medians per measure (methods of comparison).
  VIZ.polarity = function (el) {
    var M = [["body text", "inkLc"], ["comments", "commentLc"], ["line numbers", "lineNumberLc"]];
    var rows = M.map(function (r) { return { label: r[0], dark: d3.median(DARK, function (t) { return t[r[1]]; }), light: d3.median(LIGHT, function (t) { return t[r[1]]; }) }; });
    var w = el.clientWidth || 480, h = 190, m = { t: 26, r: 96, b: 28, l: 92 };
    var svg = svgIn(el, w, h);
    var x = d3.scaleLinear([0, 100], [m.l, w - m.r]), y = d3.scaleBand(rows.map(function (r) { return r.label; }), [m.t, h - m.b]).padding(0.4);
    svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (h - m.b) + ")").call(d3.axisBottom(x).ticks(5));
    svg.append("text").attr("x", w - m.r).attr("y", m.t - 10).attr("text-anchor", "end").text("median APCA Lc · ● dark  ○ light");
    svg.append("g").selectAll("text.r").data(rows).join("text").attr("class", "lbl").attr("x", 4).attr("y", function (r) { return y(r.label) + y.bandwidth() / 2 + 4; }).text(function (r) { return r.label; });
    var cy = function (r) { return y(r.label) + y.bandwidth() / 2; };
    svg.append("g").selectAll("line").data(rows).join("line").attr("x1", function (r) { return x(r.dark); }).attr("x2", function (r) { return x(r.light); }).attr("y1", cy).attr("y2", cy).attr("stroke", css("--muted-foreground")).attr("stroke-width", 3);
    var pts = rows.flatMap(function (r) { return [{ r: r, pol: "dark", v: r.dark }, { r: r, pol: "light", v: r.light }]; });
    var dots = svg.append("g").selectAll("circle").data(pts).join("circle").attr("cx", function (d) { return x(d.v); }).attr("cy", function (d) { return cy(d.r); }).attr("r", 7)
      .attr("fill", function (d) { return d.pol === "dark" ? css("--foreground") : css("--background"); }).attr("stroke", css("--foreground")).attr("stroke-width", 1.5);
    svg.append("g").selectAll("text.d").data(rows).join("text").attr("x", function (r) { return x(Math.max(r.dark, r.light)) + 12; }).attr("y", function (r) { return cy(r) + 4; }).text(function (r) { return (r.light - r.dark >= 0 ? "+" : "") + f1(r.light - r.dark) + " Lc in light"; });
    tips(dots, el, function (d) { return [d.r.label + ", " + d.pol + " themes", "median APCA Lc " + f1(d.v)]; });
    enter(dots.nodes(), { x: function (i, n) { return 0; }, scale: 0, transformOrigin: "50% 50%" });
  };

  // Colour vision: the ten most-installed themes, three ways.
  VIZ.cvd = function (el) {
    var byInst = function (xs) { return xs.slice().sort(function (a, b) { return b.installs - a.installs; }).slice(0, 5); };
    var groupsCvd = [["The five most-installed dark themes", byInst(DARK)], ["The five most-installed light themes", byInst(LIGHT)]];
    var top = groupsCvd[0][1].concat(groupsCvd[1][1]);
    var cols = [["normal", "typical vision"], ["deutan", "deuteranopia"], ["protan", "protanopia"]];
    var w = Math.max(el.clientWidth || 1000, +(el.dataset.minw || 0)), nameW = 190, rowH = 34, gapH = 30, h = 30 + rowH * top.length + gapH * 2, colW = (w - nameW) / 3;
    var svg = svgIn(el, w, h);
    cols.forEach(function (c, k) { svg.append("text").attr("class", "lbl").attr("x", nameW + k * colW + 4).attr("y", 14).text(c[1]); });
    var sw = [], links = [];
    top.forEach(function (t, i) {
      var y0 = 30 + i * rowH + gapH * (i < 5 ? 1 : 2);
      if (i === 0 || i === 5) svg.append("text").attr("class", "lbl").attr("x", 0).attr("y", y0 - 10).text(groupsCvd[i === 0 ? 0 : 1][0]);
      svg.append("rect").attr("x", 0).attr("y", y0 - 2).attr("width", w).attr("height", rowH - 4).attr("rx", 4).attr("fill", t.page).attr("opacity", 0.9);
      svg.append("text").attr("x", 8).attr("y", y0 + 18).attr("fill", t.ink).style("fill", t.ink).text(short(t.name));
      var accents = t.cvd.normal.colors;
      var catsOf = function (hex) { return ACC.filter(function (c) { return t.cats[c].hex === hex; }).join(", "); };
      cols.forEach(function (c, k) {
        var sim = t.cvd[c[0]].colors, n = accents.length, step = Math.min(30, (colW - 16) / Math.max(1, n));
        var xs = accents.map(function (_, j) { return nameW + k * colW + 10 + j * step + 10; });
        accents.forEach(function (hex, j) { sw.push({ t: t, x: xs[j], y: y0 + 13, fill: sim[j], orig: hex, view: c[1], cats: catsOf(hex) }); });
        t.cvd[c[0]].pairs.forEach(function (p) { var a = accents.indexOf(p[0]), b = accents.indexOf(p[1]); if (a >= 0 && b >= 0) links.push({ x1: xs[a], x2: xs[b], y: y0 + 13, t: t, view: c[1], a: catsOf(p[0]), b: catsOf(p[1]) }); });
      });
    });
    var arcs = svg.append("g").selectAll("path").data(links).join("path").attr("fill", "none").attr("stroke", css("--destructive")).attr("stroke-width", 2)
      .attr("d", function (d) { var mid = (d.x1 + d.x2) / 2, dy = Math.min(14, Math.abs(d.x2 - d.x1) / 2.5); return "M" + d.x1 + "," + (d.y - 8) + "Q" + mid + "," + (d.y - 8 - dy * 2) + " " + d.x2 + "," + (d.y - 8); });
    var dots = svg.append("g").selectAll("circle").data(sw).join("circle").attr("cx", function (d) { return d.x; }).attr("cy", function (d) { return d.y; }).attr("r", 8).attr("fill", function (d) { return d.fill; }).attr("stroke", css("--border"));
    tips(dots, el, function (d) { return [d.t.name, d.view + ": " + d.fill, "originally " + d.orig + " (" + d.cats + ")"]; });
    tips(arcs, el, function (d) { return [d.t.name, d.view + ": " + d.a + " and " + d.b + " become nearly identical"]; });
    enter(dots.nodes(), { scale: 0, transformOrigin: "50% 50%", stagger: { amount: 1 } });
  };

  // VS Code's built-in themes, measured as a reference.
  function drawBuiltins() {
    var table = document.getElementById("builtins");
    if (!table || table.__done) return;
    var cell = function (v, cut) { return "<td>" + f1(v) + (v >= cut ? "" : " <span class=\"badge warn\">below " + cut + "</span>") + "</td>"; };
    table.innerHTML = "<thead><tr><th>Theme</th><th>Page</th><th>Body Lc</th><th>Comment Lc</th><th>Line-number Lc</th><th>Merges (deutan)</th></tr></thead><tbody>"
      + D.builtins.map(function (b) {
        return "<tr><td><b>" + esc(b.name) + "</b><br><span class=\"muted\" style=\"font-size:.78rem\">" + esc(b.note) + "</span></td><td><span class=\"chips\" style=\"background:" + b.page + "\"><i style=\"background:" + b.ink + "\"></i><i style=\"background:" + b.comment + "\"></i><i style=\"background:" + b.lineNumber + "\"></i></span> <code>" + b.page + "</code></td>"
          + cell(b.inkLc, 60) + cell(b.commentLc, 45) + cell(b.lineNumberLc, 30) + "<td>" + b.merges.deutan + "</td></tr>";
      }).join("") + "</tbody>";
    table.__done = true;
  }

  // The worked fix: the same specimen before and after one declared rule.
  function drawFix() {
    var R = D.fix, before = document.getElementById("fixBefore"), after = document.getElementById("fixAfter");
    var colourOf = function (sample) { return function (cat, i, j) { return sample[i][j][2] || R.ink; }; };
    var t = T.find(function (x) { return x.name === R.theme && x.polarity === "dark"; });
    document.querySelectorAll('[data-fix="name"]').forEach(function (n) { n.textContent = R.theme; });
    paintSample(before, R.page, colourOf(t.sample), false);
    paintSample(after, R.page, colourOf(t.sample), false); // starts as shipped, then eases to the fix
    setTimeout(function () { paintSample(after, R.page, colourOf(R.sample), true, 1.4); }, reduce() ? 0 : 900);
    document.getElementById("fixBadge").textContent = "1 colour changed";
    document.getElementById("fixWhy").innerHTML = cz("Comments " + R.before.hex + " → " + R.after.hex + ": Lc " + f1(R.before.lc) + " → " + f1(R.after.lc) + ", WCAG " + f2(R.before.wcag) + " → " + f2(R.after.wcag) + ":1. APCA was the binding floor: WCAG already rated the old colour " + f2(R.before.wcag) + ":1. Lightness " + f2(R.before.l) + " → " + f2(R.after.l) + "; hue and chroma held. Still quieter than body text (Lc " + f1(R.inkLc) + ").");
    document.getElementById("fixKept").innerHTML = cz("The page, the body text and every syntax colour: " + R.unchanged + " colours unchanged. Line numbers are editor chrome, outside the model's roles, so they are left as shipped.");
  }

  // Hidden gems: a table and parallel coordinates.
  function score(t) { var merges = t.cvd.deutan.pairs.length + t.cvd.protan.pairs.length; return Math.min(90, t.inkLc) + Math.min(60, t.commentLc) - 15 * merges; }
  function drawGems() {
    var table = document.getElementById("gems");
    if (!table || table.__done) return;
    var rows = [];
    [DARK, LIGHT].forEach(function (set) {
      var bar = d3.median(set.slice(0, 5), score);
      set.filter(function (t) { return t.pos >= 30 && t.pos <= 50 && !t.bundled && t.commentLc >= 30 && score(t) > bar; }).forEach(function (t) { rows.push({ t: t, bar: bar }); });
    });
    rows.sort(function (a, b) { return score(b.t) - score(a.t); });
    var head = "<thead><tr><th>Theme</th><th>Rank</th><th>Body Lc</th><th>Comment Lc</th><th>CVD merges</th><th>Score</th><th>Top-5 median</th></tr></thead>";
    var body = rows.length ? rows.map(function (r) { var t = r.t; return "<tr><td><span class=\"gemname\">" + esc(t.name) + chips(t) + "</span></td><td>" + t.polarity + " #" + t.pos + "</td><td>" + f1(t.inkLc) + "</td><td>" + f1(t.commentLc) + "</td><td>" + (t.cvd.deutan.pairs.length + t.cvd.protan.pairs.length) + "</td><td><b>" + f1(score(t)) + "</b></td><td>" + f1(r.bar) + "</td></tr>"; }).join("")
      : "<tr><td colspan=\"7\">No theme ranked 30 to 50 keeps comments at Lc 30 and beats its polarity's top 5 on this score.</td></tr>";
    table.innerHTML = head + "<tbody>" + body + "</tbody>";
    table.__done = true;
  }

  // Launch date against installs.
  VIZ.launch = function (el) {
    var w = el.clientWidth || 1000, h = 380, m = { t: 14, r: 20, b: 36, l: 64 };
    var pts = T.filter(function (t) { return t.published; }).map(function (t) { return { t: t, d: new Date(t.published) }; });
    var svg = svgIn(el, w, h);
    var x = d3.scaleUtc().domain(d3.extent(pts, function (p) { return p.d; })).nice().range([m.l, w - m.r]);
    var y = d3.scaleLog().domain(d3.extent(pts, function (p) { return p.t.installs; })).nice().range([h - m.b, m.t]);
    svg.append("g").attr("class", "axis").attr("transform", "translate(0," + (h - m.b) + ")").call(d3.axisBottom(x).ticks(8));
    svg.append("g").attr("class", "axis").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(5, "~s"));
    svg.append("text").attr("x", w - m.r).attr("y", h - 4).attr("text-anchor", "end").text("first published on the Marketplace →");
    svg.append("text").attr("x", m.l + 4).attr("y", m.t + 8).text("↑ total installs (log), 2026-11-29");
    var dots = svg.append("g").selectAll("circle").data(pts).join("circle").attr("cx", function (p) { return x(p.d); }).attr("cy", function (p) { return y(p.t.installs); }).attr("r", 6)
      .attr("fill", function (p) { return p.t.polarity === "dark" ? p.t.page : "none"; }).attr("stroke", function (p) { return p.t.cats.keyword.hex; }).attr("stroke-width", 2.5);
    var placed = [];
    var labelled = pts.filter(function (p) { return LABEL.test(p.t.name); }).sort(function (a, b) { return b.t.installs - a.t.installs || (a.t.polarity === "dark" ? -1 : 1); }).filter(function (p) {
      var px = x(p.d) + 9, py = y(p.t.installs) + 4, wd = short(p.t.name).length * 6.2;
      if (placed.some(function (q) { return px < q.x + q.w && q.x < px + wd && Math.abs(py - q.y) < 13; })) return false;
      placed.push({ x: px, y: py, w: wd }); return true;
    });
    svg.append("g").selectAll("text").data(labelled).join("text").attr("class", "lbl").attr("x", function (p) { return x(p.d) + 9; }).attr("y", function (p) { return y(p.t.installs) + 4; }).text(function (p) { return short(p.t.name); });
    tips(dots, el, function (p) { return [p.t.name, "published " + p.t.published.slice(0, 10), fmt(p.t.installs) + " installs", p.t.extension]; });
    enter(dots.nodes(), { scale: 0, transformOrigin: "50% 50%", stagger: { amount: 1, from: "start" } });
  };

  // Polar atlas: hue around, chroma out, on each polarity's median page.
  VIZ.atlas = function (el) {
    var w = el.clientWidth || 1000, size = Math.min(w / 2 - 10, 460), R = size / 2 - 24, top = 26;
    var svg = svgIn(el, w, size + top);
    var maxC = d3.max(T, function (t) { return d3.max(ACC, function (c) { return t.cats[c].c; }); });
    var rad = d3.scaleSqrt([0, maxC], [0, R]), rr = d3.scaleSqrt([0, d3.max(ACC, function (c) { return CHARS[c] || 0; })], [2, 7]);
    var all = [];
    [["dark", DARK], ["light", LIGHT]].forEach(function (p, k) {
      var cx = k === 0 ? w / 4 : (3 * w) / 4, cy = size / 2 + top;
      var g = svg.append("g").attr("transform", "translate(" + cx + "," + cy + ")");
      g.append("circle").attr("r", R + 18).attr("fill", D.average[p[0]].page);
      [0.05, 0.1, 0.15, 0.2].forEach(function (c) { if (c <= maxC) g.append("circle").attr("r", rad(c)).attr("fill", "none").attr("stroke", D.average[p[0]].ink).attr("stroke-opacity", 0.18); });
      d3.range(0, 360, 30).forEach(function (a) { var t = (a - 90) * Math.PI / 180; g.append("line").attr("x2", Math.cos(t) * R).attr("y2", Math.sin(t) * R).attr("stroke", D.average[p[0]].ink).attr("stroke-opacity", 0.12); g.append("text").attr("x", Math.cos(t) * (R + 10)).attr("y", Math.sin(t) * (R + 10) + 3).attr("text-anchor", "middle").style("fill", D.average[p[0]].ink).style("opacity", 0.6).text(a + "°"); });
      svg.append("text").attr("class", "lbl").attr("x", cx).attr("y", 16).attr("text-anchor", "middle").text(p[0] + " themes");
      p[1].forEach(function (t) { ACC.forEach(function (c) { var x = t.cats[c]; if (x.c >= 0.02) all.push({ g: g, t: t, c: c, x: x }); }); });
    });
    var dots = [];
    all.forEach(function (d) {
      var a = (d.x.h - 90) * Math.PI / 180, r = rad(d.x.c);
      dots.push(d.g.append("circle").datum(d).attr("cx", Math.cos(a) * r).attr("cy", Math.sin(a) * r).attr("r", rr(CHARS[d.c] || 0)).attr("fill", d.x.hex).attr("fill-opacity", 0.85).node());
    });
    tips(d3.selectAll(dots), el, function (d) { return [d.t.name, d.c + ": " + d.x.hex, "hue " + Math.round(d.x.h) + "° · chroma " + f2(d.x.c)]; });
    enter(dots, { scale: 0, transformOrigin: "50% 50%", stagger: { amount: 1.4, from: "random" } });
  };

  // Barcodes and ghost code are canvases: thousands of marks, hover by position.
  function canvasIn(el, w, h) {
    d3.select(el).selectAll("svg,canvas").remove();
    var dpr = window.devicePixelRatio || 1, c = document.createElement("canvas");
    c.width = w * dpr; c.height = h * dpr; c.style.width = w + "px"; c.style.height = h + "px"; c.style.maxWidth = "100%";
    el.appendChild(c);
    var ctx = c.getContext("2d"); ctx.scale(dpr, dpr);
    return { c: c, ctx: ctx };
  }
  var ORDER = DARK.concat(LIGHT);
  VIZ.barcodes = function (el) {
    var w = el.clientWidth || 1000, h = 240, n = ORDER.length, sw = w / n;
    var cv = canvasIn(el, w, h), ctx = cv.ctx;
    var toks = []; D.sample.forEach(function (line, i) { line.forEach(function (tk, j) { if (tk[1] !== "space") toks.push([i, j, tk[0].length]); }); });
    var total = d3.sum(toks, function (t) { return t[2]; });
    var draw = function (upto) {
      ctx.clearRect(0, 0, w, h);
      ORDER.slice(0, upto).forEach(function (t, k) {
        var y = 0;
        toks.forEach(function (tk) { var hh = (tk[2] / total) * h; ctx.fillStyle = t.sample[tk[0]][tk[1]][2] || t.ink; ctx.fillRect(k * sw, y, Math.max(1, sw - 1.5), hh + 0.4); y += hh; });
      });
    };
    if (reduce() || !window.gsap) draw(n); else { var o = { k: 0 }; gsap.to(o, { k: n, duration: 1.4, ease: "power2.out", onUpdate: function () { draw(Math.round(o.k)); } }); }
    var tip = tipOf(el);
    d3.select(cv.c).attr("data-interactive", "").on("pointermove", function (ev) { var p = d3.pointer(ev, el), k = Math.floor(p[0] / sw), t = ORDER[k]; if (!t) return; tip.html("<b>" + esc(t.name) + "</b><br>" + cz(t.polarity + " · #" + t.pos + " by installs")).style("opacity", 1); window.placeTip(tip, p, el); }).on("pointerleave", function () { tip.style("opacity", 0); });
  };

  VIZ.ghost = function (el) {
    var w = el.clientWidth || 1000, cols = 10, gap = 8, tw = (w - gap * (cols - 1)) / cols, lines = D.sample.length;
    var maxLen = d3.max(D.sample, function (l) { return d3.sum(l, function (t) { return t[0].length; }); });
    var cw = (tw - 10) / maxLen, lh = 3.6, th = lines * lh + 10, rows = Math.ceil(ORDER.length / cols), h = rows * (th + gap);
    var cv = canvasIn(el, w, h), ctx = cv.ctx;
    var drawTile = function (t, k) {
      var x0 = (k % cols) * (tw + gap), y0 = Math.floor(k / cols) * (th + gap);
      ctx.fillStyle = t.page; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y0, tw, th, 5) : ctx.rect(x0, y0, tw, th); ctx.fill();
      D.sample.forEach(function (line, i) {
        var x = x0 + 5;
        line.forEach(function (tk, j) {
          var len = tk[0].length * cw;
          if (tk[1] !== "space") { ctx.fillStyle = t.sample[i][j][2] || t.ink; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y0 + 5 + i * lh, Math.max(1, len - 0.8), lh - 1.2, 1.2) : ctx.rect(x, y0 + 5 + i * lh, len, lh - 1.2); ctx.fill(); }
          x += len;
        });
      });
    };
    ctx.clearRect(0, 0, w, h);
    if (reduce() || !window.gsap) ORDER.forEach(drawTile);
    else { var o = { k: 0 }, done = 0; gsap.to(o, { k: ORDER.length, duration: 1.6, ease: "power1.out", onUpdate: function () { while (done < Math.round(o.k)) { drawTile(ORDER[done], done); done++; } } }); }
    var tip = tipOf(el);
    d3.select(cv.c).attr("data-interactive", "").on("pointermove", function (ev) {
      var p = d3.pointer(ev, el), cI = Math.floor(p[0] / (tw + gap)), rI = Math.floor(p[1] / (th + gap)), t = ORDER[rI * cols + cI];
      if (!t) { tip.style("opacity", 0); return; }
      tip.html("<b>" + esc(t.name) + "</b><br>" + cz(t.polarity + " · #" + t.pos + " · page " + t.page)).style("opacity", 1); window.placeTip(tip, p, el);
    }).on("pointerleave", function () { tip.style("opacity", 0); });
  };

  // The whole field: a force layout of bubbles that regroups on a toggle.
  VIZ.bubbles = function (el) {
    var group = el.__group || "all", paint = el.__paint || "page";
    var w = el.clientWidth || 1000, h = 520;
    var r = d3.scaleSqrt([0, d3.max(T, function (t) { return t.installs; })], [3, 62]);
    var keyOf = {
      all: function () { return "all 100 themes"; },
      polarity: function (t) { return t.polarity; },
      family: function (t) { return familyOf(t.name) || "no named family"; },
      hue: function (t) { return hueFamily(t.cats.keyword); },
    }[group];
    var keys = Array.from(new Set(T.map(keyOf)));
    if (group === "hue") keys.sort(function (a, b) { return FAMILIES.indexOf(a) - FAMILIES.indexOf(b); });
    if (group === "family") keys.sort(function (a, b) { return a === "no named family" ? 1 : b === "no named family" ? -1 : a.localeCompare(b); });
    var cols = Math.min(keys.length, group === "family" ? 5 : 5), rowsN = Math.ceil(keys.length / cols);
    var centre = {};
    keys.forEach(function (k, i) { centre[k] = { x: (w / cols) * ((i % cols) + 0.5), y: (h / rowsN) * (Math.floor(i / cols) + 0.5) }; });
    var svg = d3.select(el).select("svg");
    var first = svg.empty() || !el.__nodes;
    if (first) {
      svg = svgIn(el, w, h);
      // A mid-grey panel, so a white page and a black page both read without borders.
      svg.append("rect").attr("width", w).attr("height", h).attr("rx", 8).attr("fill", css("--muted-foreground"));
      el.__nodes = T.map(function (t) { return { t: t, r: r(t.installs), x: w / 2 + (Math.random() - 0.5) * 40, y: h / 2 + (Math.random() - 0.5) * 40 }; });
      el.__labels = svg.append("g").attr("class", "glabels");
      el.__circles = svg.append("g").selectAll("circle").data(el.__nodes).join("circle")
        .attr("r", function (d) { return d.r; });
      tips(el.__circles, el, function (d) { return [d.t.name, d.t.polarity + " · #" + d.t.pos + " by installs", fmt(d.t.installs) + " extension installs" + (d.t.installsShared ? " (shared with its other theme)" : ""), d.t.bundled ? "bundled: " + d.t.bundled : "", "page " + d.t.page + " · keyword " + d.t.cats.keyword.hex, "click to see the deck in this theme"]; });
      el.__circles.on("click", function (ev, d) { ev.stopPropagation(); applyPageTheme(d.t); });
      if (!reduce() && window.gsap) gsap.from(el.__circles.nodes(), { attr: { r: 0 }, duration: 0.9, ease: "back.out(1.6)", stagger: { amount: 0.9, from: "random" } });
    }
    var circles = el.__circles, nodes = el.__nodes;
    circles.transition().duration(500).attr("fill", function (d) { return paint === "page" ? d.t.page : d.t.cats.keyword.hex; });
    var labels = el.__labels.selectAll("text").data(group === "all" ? [] : keys, function (k) { return k; });
    labels.exit().remove();
    labels.enter().append("text").attr("class", "lbl").attr("text-anchor", "middle").merge(labels)
      .attr("x", function (k) { return centre[k].x; }).attr("y", function (k) { return centre[k].y - (h / rowsN) / 2 + 16; })
      .text(function (k) { var n = T.filter(function (t) { return keyOf(t) === k; }).length; return k + " (" + n + ")"; });
    if (el.__sim) el.__sim.stop();
    el.__sim = d3.forceSimulation(nodes)
      .force("x", d3.forceX(function (d) { return centre[keyOf(d.t)].x; }).strength(0.09))
      .force("y", d3.forceY(function (d) { return centre[keyOf(d.t)].y + 8; }).strength(0.09))
      .force("collide", d3.forceCollide(function (d) { return d.r + 1.5; }).iterations(3))
      .alpha(1).alphaDecay(0.03)
      .on("tick", function () {
        nodes.forEach(function (d) { d.x = Math.max(d.r, Math.min(w - d.r, d.x)); d.y = Math.max(d.r, Math.min(h - d.r, d.y)); });
        circles.attr("cx", function (d) { return d.x; }).attr("cy", function (d) { return d.y; });
      });
    if (reduce()) { el.__sim.stop(); for (var i = 0; i < 300; i++) el.__sim.tick(); circles.attr("cx", function (d) { return d.x; }).attr("cy", function (d) { return d.y; }); }
  };

  // Where the installs go: a zoomable sunburst (polarity, keyword hue, theme).
  VIZ.sunburst = function (el) {
    // One leaf per extension (bundled ones left out), grouped by the modes it ships, then by keyword hue.
    var byExt = {};
    T.filter(function (t) { return !t.bundled; }).forEach(function (t) { (byExt[t.extension] = byExt[t.extension] || []).push(t); });
    var exts = Object.keys(byExt).map(function (e) {
      var ts = byExt[e], dk = ts.find(function (t) { return t.polarity === "dark"; });
      return { t: dk || ts[0], modes: ts.length > 1 ? "dark and light" : ts[0].polarity + " only" };
    });
    var data = { name: "extensions", children: ["dark only", "dark and light", "light only"].map(function (mode) {
      var set = exts.filter(function (x) { return x.modes === mode; });
      return { name: mode, children: FAMILIES.map(function (f) {
        return { name: f, children: set.filter(function (x) { return hueFamily(x.t.cats.keyword) === f; }).map(function (x) { return { name: x.t.name, t: x.t, value: x.t.installs }; }) };
      }).filter(function (g) { return g.children.length; }) };
    }) };
    var w = el.clientWidth || 900, size = Math.min(w, 640), radius = size / 8.4; // centre + three rings fit inside size/2
    var rootN = d3.hierarchy(data).sum(function (d) { return d.value || 0; }).sort(function (a, b) { return b.value - a.value; });
    d3.partition().size([2 * Math.PI, rootN.height + 1])(rootN);
    rootN.each(function (d) { d.current = d; });
    var fillOf = function (d) {
      if (d.depth === 1) return d.data.name === "dark only" ? D.average.dark.page : d.data.name === "light only" ? D.average.light.page : css("--muted-foreground");
      if (d.depth === 2) return familyColor(d.data.name);
      return d.data.t ? d.data.t.cats.keyword.hex : css("--muted");
    };
    var arc = d3.arc().startAngle(function (d) { return d.x0; }).endAngle(function (d) { return d.x1; })
      .padAngle(function (d) { return Math.min((d.x1 - d.x0) / 2, 0.004); }).padRadius(radius * 1.5)
      .innerRadius(function (d) { return d.y0 * radius; }).outerRadius(function (d) { return Math.max(d.y0 * radius, d.y1 * radius - 1); });
    var visible = function (d) { return d.y1 <= 4 && d.y0 >= 1 && d.x1 > d.x0; };
    // A label only where the arc is wide enough along its circumference to hold it.
    var labelVisible = function (d) { return d.y1 <= 4 && d.y0 >= 1 && (d.x1 - d.x0) * ((d.y0 + d.y1) / 2) * radius > 14; };
    var inkOn = function (hex) { return oklch(d3.rgb(hex).formatHex()).l > 0.6 ? "#111111" : "#f5f5f5"; };
    var labelTransform = function (d) { var x = ((d.x0 + d.x1) / 2) * 180 / Math.PI, y = ((d.y0 + d.y1) / 2) * radius; return "rotate(" + (x - 90) + ") translate(" + y + ",0) rotate(" + (x < 180 ? 0 : 180) + ")"; };
    var svg = svgIn(el, w, size);
    var g = svg.append("g").attr("transform", "translate(" + w / 2 + "," + size / 2 + ")");
    var path = g.append("g").selectAll("path").data(rootN.descendants().slice(1)).join("path")
      .attr("fill", fillOf).attr("stroke", css("--border")).attr("stroke-width", 0.5)
      .attr("fill-opacity", function (d) { return visible(d.current) ? 0.95 : 0; })
      .attr("pointer-events", function (d) { return visible(d.current) ? "auto" : "none"; })
      .attr("d", function (d) { return arc(d.current); });
    var total = rootN.value;
    tips(path, el, function (d) { var chain = d.ancestors().reverse().slice(1).map(function (a) { return a.data.name; }).join(" › "); return [chain, fmt(d.value) + " extension installs (" + d3.format(".1%")(d.value / total) + " of the unbundled extensions)", d.children ? d.leaves().length + " themes · click to zoom" : "page " + d.data.t.page + " · keyword " + d.data.t.cats.keyword.hex]; });
    var label = g.append("g").attr("pointer-events", "none").attr("text-anchor", "middle").selectAll("text").data(rootN.descendants().slice(1)).join("text")
      .attr("dy", "0.35em").style("font-size", "10.5px").style("font-weight", 600).style("fill", function (d) { return inkOn(fillOf(d)); })
      .attr("fill-opacity", function (d) { return +labelVisible(d.current); }).attr("transform", function (d) { return labelTransform(d.current); })
      .text(function (d) { var n = d.data.name, room = Math.floor((d.y1 - d.y0) * radius / 6.2); return n.length > room ? n.slice(0, Math.max(3, room - 1)) + "…" : n; });
    var parent = g.append("circle").datum(rootN).attr("r", radius).attr("fill", "none").attr("pointer-events", "all").attr("data-interactive", "").style("cursor", "pointer");
    var centreText = g.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").attr("class", "lbl").text("extensions");
    function clicked(ev, p) {
      parent.datum(p.parent || rootN);
      centreText.text(p.depth ? p.data.name + " · zoom out" : "extensions");
      rootN.each(function (d) { d.target = { x0: Math.max(0, Math.min(1, (d.x0 - p.x0) / (p.x1 - p.x0))) * 2 * Math.PI, x1: Math.max(0, Math.min(1, (d.x1 - p.x0) / (p.x1 - p.x0))) * 2 * Math.PI, y0: Math.max(0, d.y0 - p.depth), y1: Math.max(0, d.y1 - p.depth) }; });
      var t = g.transition().duration(reduce() ? 0 : 750);
      path.transition(t).tween("data", function (d) { var i = d3.interpolate(d.current, d.target); return function (tt) { d.current = i(tt); }; })
        .filter(function (d) { return +this.getAttribute("fill-opacity") || visible(d.target); })
        .attr("fill-opacity", function (d) { return visible(d.target) ? 0.95 : 0; })
        .attr("pointer-events", function (d) { return visible(d.target) ? "auto" : "none"; })
        .attrTween("d", function (d) { return function () { return arc(d.current); }; });
      label.filter(function (d) { return +this.getAttribute("fill-opacity") || labelVisible(d.target); }).transition(t)
        .attr("fill-opacity", function (d) { return +labelVisible(d.target); }).attrTween("transform", function (d) { return function () { return labelTransform(d.current); }; });
    }
    path.filter(function (d) { return d.children; }).style("cursor", "pointer").on("click", clicked);
    parent.on("click", clicked);
    if (!reduce() && window.gsap) gsap.from(path.nodes(), { opacity: 0, scale: 0.6, transformOrigin: "0px 0px", duration: 0.7, ease: "power2.out", stagger: { amount: 0.6 } });
  };

  // The colour matrix: rows seriated by the colour-distance tree, a dendrogram alongside.
  var MX_COLS = [["page", "page"], ["sideBar", "sidebar"], ["lineHighlight", "current line"], ["ink", "text"], ["comment", "comment"], ["lineNumber", "line no."],
    ["keyword", "keyword"], ["storage", "storage"], ["string", "string"], ["function", "function"], ["type", "type"], ["number", "number"], ["constant", "constant"], ["property", "property"], ["operator", "operator"], ["punctuation", "punct."], ["error", "error"]];
  var mxColour = function (t, k) {
    if (k === "page") return t.page;
    if (k === "ink") return t.ink;
    if (k === "sideBar" || k === "lineHighlight" || k === "lineNumber" || k === "error") return t.ui[k];
    return t.cats[k] ? t.cats[k].hex : null;
  };
  VIZ.seriate = function (el) {
    // What changes from dark to light, role by role: the medians, then each extension that ships both.
    var w = Math.max(el.clientWidth || 1180, +(el.dataset.minw || 0)), nameW = 190, prh = 15, top = 30;
    var pairs = DARK.filter(function (t) { return LIGHT.some(function (u) { return u.extension === t.extension; }); }).map(function (t) { return { dark: t, light: LIGHT.find(function (u) { return u.extension === t.extension; }) }; });
    var dcw = (w - nameW - 10) / MX_COLS.length;
    var medianOf = function (hexes) {
      hexes = hexes.filter(Boolean); if (!hexes.length) return null;
      var labs = hexes.map(oklab), L = d3.median(labs, function (o) { return o.l; }), A = d3.median(labs, function (o) { return o.a; }), B = d3.median(labs, function (o) { return o.b; });
      return oklchHex(L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360);
    };
    var med = MX_COLS.map(function (c) { return { c: c, dark: medianOf(DARK.map(function (t) { return mxColour(t, c[0]); })), light: medianOf(LIGHT.map(function (t) { return mxColour(t, c[0]); })) }; });
    var py0 = top + 30 + 34 + 34;
    var h = py0 + pairs.length * prh + 10;
    var svg = svgIn(el, w, h), split = [];
    MX_COLS.forEach(function (c, j) { svg.append("text").attr("class", "lbl").attr("x", nameW + j * dcw + dcw / 2).attr("y", top - 10).attr("text-anchor", "middle").text(c[1]); });
    svg.append("text").attr("class", "lbl").attr("x", nameW - 10).attr("y", top + 19).attr("text-anchor", "end").text("median of 50 each");
    med.forEach(function (m, j) { split.push({ x: nameW + j * dcw, y: top, hgt: 28, dark: m.dark, light: m.light, label: "median dark → median light", c: m.c }); });
    svg.append("text").attr("x", nameW - 10).attr("y", top + 52).attr("text-anchor", "end").text("lightness change");
    svg.append("g").selectAll("text").data(med).join("text").attr("class", "lbl").attr("x", function (m, j) { return nameW + j * dcw + dcw / 2; }).attr("y", top + 52).attr("text-anchor", "middle")
      .text(function (m) { if (!m.dark || !m.light) return ""; var d = oklch(m.light).l - oklch(m.dark).l; return (d >= 0 ? "+" : "") + f2(d); });
    svg.append("text").attr("class", "lbl").attr("x", 0).attr("y", py0 - 10).text(pairs.length + " extensions ship both modes: each designer's own change");
    pairs.forEach(function (p, i) {
      var y = py0 + i * prh;
      svg.append("text").attr("x", nameW - 10).attr("y", y + prh - 4).attr("text-anchor", "end").text(short(p.dark.name));
      MX_COLS.forEach(function (c, j) { split.push({ x: nameW + j * dcw, y: y, hgt: prh - 2, dark: mxColour(p.dark, c[0]), light: mxColour(p.light, c[0]), label: p.dark.name + " → " + p.light.name, c: c }); });
    });
    var sg = svg.append("g").attr("shape-rendering", "crispEdges").selectAll("g").data(split).join("g");
    sg.append("rect").attr("x", function (d) { return d.x + 2; }).attr("y", function (d) { return d.y; }).attr("width", dcw / 2 - 2).attr("height", function (d) { return d.hgt; }).attr("fill", function (d) { return d.dark || "none"; });
    sg.append("rect").attr("x", function (d) { return d.x + dcw / 2; }).attr("y", function (d) { return d.y; }).attr("width", dcw / 2 - 2).attr("height", function (d) { return d.hgt; }).attr("fill", function (d) { return d.light || "none"; });
    tips(sg, el, function (d) { var dl = d.dark && d.light ? oklch(d.light).l - oklch(d.dark).l : null; return [d.label, d.c[1] + ": " + (d.dark || "not set") + " → " + (d.light || "not set"), dl == null ? "" : "lightness change " + (dl >= 0 ? "+" : "") + f2(dl)]; });
    // the claim in the heading, from the medians
    var acc = med.filter(function (m) { return ["keyword", "storage", "string", "function", "type", "number", "constant", "property"].indexOf(m.c[0]) >= 0 && m.dark && m.light; }).map(function (m) { return oklch(m.light).l - oklch(m.dark).l; });
    document.querySelectorAll('[data-n="accentDarken"]').forEach(function (n) { n.textContent = f2(-d3.max(acc)) + " to " + f2(-d3.min(acc)); });
    if (!reduce() && window.gsap) gsap.from(sg.nodes(), { opacity: 0, duration: 0.4, stagger: { amount: 1 } });
  };

  /** WCAG 2 contrast of two hex colours. */
  function wcagOf(a, b) {
    var lum = function (h) { var c = d3.rgb(h); return 0.2126 * toLin(c.r) + 0.7152 * toLin(c.g) + 0.0722 * toLin(c.b); };
    var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // Moves: Radix Colors' median light-to-dark change per step, coloured by the role class the step plays.
  var STEP_CLASS = { 1: "surface", 2: "surface", 3: "surface", 4: "surface", 5: "surface", 6: "edge", 7: "edge", 8: "edge", 9: "fill", 10: "fill", 11: "muted ink", 12: "ink" };
  var STEP_ROLE = { 1: "app background", 2: "subtle background", 3: "component background", 4: "hovered component", 5: "active component", 6: "subtle border", 7: "border", 8: "strong border", 9: "solid fill", 10: "hovered fill", 11: "low-contrast text", 12: "high-contrast text" };
  VIZ.moves = function (el) {
    var data = D.radixSteps, w = el.clientWidth || 1100, h = 360, m = { t: 20, r: 20, b: 64, l: 56 };
    var svg = svgIn(el, w, h);
    var x = d3.scaleBand(data.map(function (d) { return d.step; }), [m.l, w - m.r]).padding(0.25);
    var y = d3.scaleLinear([-0.9, 0.7], [h - m.b, m.t]);
    var classColour = { surface: css("--chart-1"), edge: css("--chart-2"), fill: css("--chart-3"), "muted ink": css("--muted-foreground"), ink: css("--foreground") };
    svg.append("g").attr("class", "axis").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(8));
    svg.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", css("--foreground"));
    svg.append("text").attr("x", m.l + 4).attr("y", m.t - 6).text("↑ lighter in dark mode · ↓ darker in dark mode (OKLCH L, light to dark)");
    var bars = svg.append("g").selectAll("rect").data(data).join("rect")
      .attr("x", function (d) { return x(d.step); }).attr("width", x.bandwidth())
      .attr("y", function (d) { return y(Math.max(0, d.dL.median)); }).attr("height", function (d) { return Math.max(2, Math.abs(y(d.dL.median) - y(0))); })
      .attr("rx", 3).attr("fill", function (d) { return classColour[STEP_CLASS[d.step]]; });
    svg.append("g").selectAll("line.w").data(data).join("line").attr("x1", function (d) { return x(d.step) + x.bandwidth() / 2; }).attr("x2", function (d) { return x(d.step) + x.bandwidth() / 2; })
      .attr("y1", function (d) { return y(d.dL.min); }).attr("y2", function (d) { return y(d.dL.max); }).attr("stroke", css("--foreground")).attr("stroke-width", 1.5);
    svg.append("g").selectAll("text.s").data(data).join("text").attr("x", function (d) { return x(d.step) + x.bandwidth() / 2; }).attr("y", h - m.b + 16).attr("text-anchor", "middle").attr("class", "lbl").text(function (d) { return d.step; });
    svg.append("g").selectAll("text.c").data(data).join("text").attr("x", function (d) { return x(d.step) + x.bandwidth() / 2; }).attr("y", h - m.b + 32).attr("text-anchor", "middle").text(function (d) { return STEP_CLASS[d.step]; });
    var fill = data.find(function (d) { return d.step === 9; });
    if (fill) svg.append("text").attr("class", "lbl").attr("x", x(9) + x.bandwidth() / 2).attr("y", y(0) - 10).attr("text-anchor", "middle").text("identical in " + fill.identical + " of " + fill.of);
    tips(bars, el, function (d) { return ["Step " + d.step + ": " + STEP_ROLE[d.step], "role class: " + STEP_CLASS[d.step], "median change " + (d.dL.median >= 0 ? "+" : "") + f2(d.dL.median) + " (range " + f2(d.dL.min) + " to " + f2(d.dL.max) + ")", "identical colour in both modes: " + d.identical + " of " + d.of + " scales"]; });
    if (!reduce() && window.gsap) gsap.from(bars.nodes(), { attr: { y: y(0), height: 0 }, duration: 0.8, ease: "power2.out", stagger: 0.06 });
  };

  // ------------------------------------------------------------------ hall of shame (cards)
  function drawShame() {
    var host = document.getElementById("shame");
    if (!host || host.__done) return;
    var minBy = function (xs, f) { return xs.filter(function (t) { return f(t) != null; }).sort(function (a, b) { return f(a) - f(b); })[0]; };
    var lowComment = minBy(T, function (t) { return t.commentLc; });
    var lowLine = minBy(T, function (t) { return t.lineNumberLc; });
    var loudPunct = T.filter(function (t) { return t.cats.punctuation.lc > t.inkLc + 1; }).sort(function (a, b) { return (b.cats.punctuation.lc - b.inkLc) - (a.cats.punctuation.lc - a.inkLc); })[0];
    var errStr = T.filter(function (t) { return t.errorStringHueGap != null && t.errorStringHueGap < 15; }).sort(function (a, b) { return a.errorStringHueGap - b.errorStringHueGap; });
    var cards = [];
    if (lowComment) cards.push({ t: lowComment, title: "Comments you have to squint at", big: f2(lowComment.commentWcag) + ":1", text: "Comment contrast in " + band(lowComment) + ": WCAG " + f2(lowComment.commentWcag) + ":1, APCA Lc " + f1(lowComment.commentLc) + ". " + count(DARK, function (t) { return t.commentLc < 30; }) + " of 50 dark themes put comments below Lc 30, APCA's floor for any text.", lines: [0, 3] });
    if (lowLine) { var lnW = d3.rgb(lowLine.ui.lineNumber) ? wcagOf(lowLine.ui.lineNumber, lowLine.page) : null;
      cards.push({ t: lowLine, title: "Line numbers in invisible ink", big: f2(lnW) + ":1", gutter: true, text: "Line numbers in " + band(lowLine) + " (" + lowLine.ui.lineNumber + " on " + lowLine.page + ") reach WCAG " + f2(lnW) + ":1; APCA reports Lc " + f1(lowLine.lineNumberLc) + (lowLine.lineNumberLc === 0 ? ", which means below the smallest contrast APCA measures" : "") + ". The median dark theme's line numbers sit at Lc " + f1(d3.median(DARK, function (t) { return t.lineNumberLc; })) + ".", lines: [11, 18] }); }
    if (loudPunct) cards.push({ t: loudPunct, title: "Semicolons louder than your code", big: N.punctLoud + " themes", text: N.punctLoud + " themes give punctuation more contrast than body text; the widest gap is in " + band(loudPunct) + " (punctuation Lc " + f1(loudPunct.cats.punctuation.lc) + " against text Lc " + f1(loudPunct.inkLc) + ").", lines: [6, 9] });
    if (errStr.length) cards.push({ t: errStr[0], title: "Is it a string, or an error?", big: f1(errStr[0].errorStringHueGap) + "°", text: errStr.length + " themes give errors and strings hues within 15°; in " + band(errStr[0]) + " they are " + f1(errStr[0].errorStringHueGap) + "° apart (error " + errStr[0].ui.error + ", string " + errStr[0].cats.string.hex + ").", lines: [15, 15] });
    host.innerHTML = cards.map(function (c, i) { return "<div class=\"card\"><h3><span>" + esc(c.title) + "</span><b>" + esc(c.big) + "</b></h3><p class=\"muted\" style=\"margin:.2rem 0 0;font-size:.88rem\">" + cz(c.text) + "</p>" + (c.lines ? "<pre class=\"specimen\" id=\"shame" + i + "\"></pre>" : "") + "</div>"; }).join("");
    cards.forEach(function (c, i) {
      var pre = document.getElementById("shame" + i);
      if (!pre) return;
      pre.style.backgroundColor = c.t.page;
      D.sample.slice(c.lines[0], c.lines[1] + 1).forEach(function (line, k) {
        var i0 = c.lines[0] + k;
        if (c.gutter) { var g = document.createElement("span"); g.textContent = String(i0 + 1).padStart(3, " ") + "  "; g.style.color = c.t.ui.lineNumber; pre.appendChild(g); }
        line.forEach(function (tk, j) { var s = document.createElement("span"); s.textContent = tk[0]; s.style.color = c.t.sample[i0][j][2] || c.t.ink; pre.appendChild(s); });
        pre.appendChild(document.createTextNode("\n"));
      });
      if (c.title.indexOf("error") >= 0) { var e = document.createElement("span"); e.textContent = "  ~ error: inactive user"; e.style.color = c.t.ui.error; pre.appendChild(e); }
    });
    host.__done = true;
  }

  // ------------------------------------------------------------------ explorer
  function drawExplorer() {
    var host = document.getElementById("explorer");
    if (!host || host.__done) return;
    var list = document.getElementById("exItems"), code = document.getElementById("exCode"), stats = document.getElementById("exStats"), filter = document.getElementById("exFilter");
    var current = ORDER[0];
    // A verdict per number, against the thresholds the deck uses: good, borderline (meets the minimum) or poor.
    var V = { good: ["ok", "✓ good"], fair: ["", "~ borderline"], poor: ["warn", "✕ poor"], info: ["", "·"] };
    var grade = function (v, good, min) { return v == null ? "info" : v >= good ? "good" : v >= min ? "fair" : "poor"; };
    var stat = function (v, label, verdict, why) { var b = V[verdict || "info"]; return "<div class=\"stat\"" + (why ? " title=\"" + esc(why) + "\"" : "") + "><b>" + esc(v) + "</b><span>" + esc(label) + "</span>" + (verdict && verdict !== "info" ? "<span class=\"badge " + b[0] + "\">" + b[1] + "</span>" : "") + "</div>"; };
    var show = function (t) {
      current = t;
      list.querySelectorAll(".item").forEach(function (it) { it.setAttribute("aria-selected", it.__t === t ? "true" : "false"); });
      paintSample(code, t.page, themeColour(t), !!window.gsap);
      if (host.__themePage) applyPageTheme(t);
      var merges = t.cvd.deutan.pairs.length + t.cvd.protan.pairs.length;
      var g = {
        body: grade(t.inkLc, 75, 60), comment: grade(t.commentLc, 45, 30), line: grade(t.lineNumberLc, 30, 15),
        cvd: merges === 0 ? "good" : "poor", wcag: grade(t.inkWcag, 7, 4.5),
        page: "info",
      };
      var pageWhy = "the page colour, shown for reference: the survey measures no verdict on it";
      var strong = [], weak = [];
      [["body text", g.body], ["comments", g.comment], ["line numbers", g.line], ["colour-vision safety", g.cvd]].forEach(function (x) { if (x[1] === "good") strong.push(x[0]); if (x[1] === "poor") weak.push(x[0]); });
      var summary = document.getElementById("exVerdict");
      if (summary) summary.innerHTML = (strong.length ? "<span class=\"badge ok\">Good</span> " + esc(strong.join(", ")) : "") + (weak.length ? " <span class=\"badge warn\">Weak</span> " + esc(weak.join(", ")) : "") + (!strong.length && !weak.length ? "<span class=\"badge\">Borderline across the board</span>" : "");
      stats.innerHTML = stat(f1(t.inkLc), "body text, APCA Lc", g.body, "survey cutoffs: good at Lc 75, minimum Lc 60; APCA's own minimum depends on font size and weight") + stat(f1(t.commentLc), "comments, APCA Lc", g.comment, "survey cutoffs: good at Lc 45, minimum Lc 30")
        + stat(t.lineNumberLc == null ? "not set" : f1(t.lineNumberLc), "line numbers, APCA Lc", g.line, "survey cutoffs: good at Lc 30, minimum Lc 15")
        + stat(t.cvd.deutan.pairs.length + " / " + t.cvd.protan.pairs.length, "syntax pairs merged: deutan / protan", g.cvd, "any merged pair loses a distinction for red-green colour-blind readers")
        + stat(f2(t.inkWcag) + ":1", "body text, WCAG", g.wcag, "good at 7:1 (AAA), minimum 4.5:1 (AA)") + stat(t.page, "page", g.page, pageWhy)
        + stat(fmt(t.installs), "installs") + stat(t.semantic.semanticTokenColors ? "yes" : "no", "semanticTokenColors");
    };
    var render = function () {
      var q = filter.value.trim().toLowerCase();
      list.innerHTML = "";
      ORDER.filter(function (t) { return !q || t.name.toLowerCase().indexOf(q) >= 0 || t.extension.toLowerCase().indexOf(q) >= 0; }).forEach(function (t, k, arr) {
        var it = document.createElement("div");
        it.className = "item"; it.setAttribute("role", "option"); it.tabIndex = 0; it.__t = t;
        it.innerHTML = "<i></i><div class=\"item-content\"><div class=\"item-title\">" + esc(t.name) + "</div><div class=\"item-desc\">" + t.polarity + " · #" + t.pos + "</div></div>";
        it.querySelector("i").style.background = t.page; it.querySelector("i").style.outline = "2px solid " + t.cats.keyword.hex;
        it.addEventListener("click", function () { show(t); });
        it.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); show(t); } });
        list.appendChild(it);
        if (k < arr.length - 1) { var sep = document.createElement("div"); sep.className = "item-sep"; sep.setAttribute("role", "separator"); list.appendChild(sep); }
      });
      list.querySelectorAll(".item").forEach(function (it) { it.setAttribute("aria-selected", it.__t === current ? "true" : "false"); });
    };
    var pageBtn = document.getElementById("exPage");
    if (pageBtn) pageBtn.addEventListener("click", function (ev) { ev.stopPropagation(); host.__themePage = !host.__themePage; pageBtn.classList.toggle("on", host.__themePage); pageBtn.setAttribute("aria-pressed", String(host.__themePage)); if (host.__themePage) applyPageTheme(current); else resetPageTheme(); });
    filter.addEventListener("input", render);
    filter.addEventListener("keydown", function (e) { e.stopPropagation(); });
    render(); show(current);
    host.__done = true;
  }

  fillN(); // the numbers computed by the chart definitions above
  // ------------------------------------------------------------------ wiring
  function drawSlide(slide) {
    if (!slide) return;
    slide.querySelectorAll("[data-viz]").forEach(function (el) { var f = VIZ[el.getAttribute("data-viz")]; if (f) { try { f(el); } catch (e) { console.error("viz " + el.getAttribute("data-viz"), e); } } });
    if (slide.querySelector("#shame")) drawShame();
    if (slide.querySelector("#gems")) drawGems();
    if (slide.querySelector("#builtins")) drawBuiltins();
    if (slide.querySelector("#fixBefore")) drawFix();
    if (slide.querySelector("#explorer")) drawExplorer();
  }
  var current = null;
  document.addEventListener("slidestart", function (e) { var hk = current && current.querySelector('[data-viz="hook"]'); if (hk && hk.__tl) hk.__tl.kill(); if (themedBy && e.detail.el !== current) resetPageTheme(); current = e.detail.el; drawSlide(current); });
  document.querySelectorAll("[data-reset-theme]").forEach(function (b) { b.addEventListener("click", function (ev) { ev.stopPropagation(); resetPageTheme(); }); });
  // The template activates the opening slide (#1, or the slide in the URL) without a slidestart, so
  // draw it once the layout exists.
  requestAnimationFrame(function () { if (!current) { current = document.querySelector("main.stage section.slide.active"); drawSlide(current); } });
  new MutationObserver(function () { if (current) drawSlide(current); }).observe(root, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", function () { clearTimeout(window.__vizT); window.__vizT = setTimeout(function () { if (current) drawSlide(current); }, 200); });

  document.querySelectorAll("[data-hook]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = document.querySelector('[data-viz="hook"]'), v = b.getAttribute("data-hook");
      if (v !== "replay") { el.__mode = v; document.querySelectorAll("[data-hook]").forEach(function (o) { o.classList.toggle("on", o === b); }); }
      VIZ.hook(el);
    });
  });
  document.querySelectorAll("[data-quad]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = document.querySelector('[data-viz="quad"]');
      el.__mode = b.getAttribute("data-quad");
      document.querySelectorAll("[data-quad]").forEach(function (o) { o.classList.toggle("on", o === b); });
      VIZ.quad(el);
    });
  });
  document.querySelectorAll("[data-bub]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = document.querySelector('[data-viz="bubbles"]');
      el.__group = b.getAttribute("data-bub");
      document.querySelectorAll("[data-bub]").forEach(function (o) { o.classList.toggle("on", o === b); });
      VIZ.bubbles(el);
    });
  });
  document.querySelectorAll("[data-paint]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = document.querySelector('[data-viz="bubbles"]');
      el.__paint = b.getAttribute("data-paint");
      document.querySelectorAll("[data-paint]").forEach(function (o) { o.classList.toggle("on", o === b); });
      VIZ.bubbles(el);
    });
  });
  document.querySelectorAll("[data-fam]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = document.querySelector('[data-viz="tree"]');
      el.__mode = b.getAttribute("data-fam");
      document.querySelectorAll("[data-fam]").forEach(function (o) { o.classList.toggle("on", o === b); });
      VIZ.tree(el);
    });
  });
  document.querySelectorAll("[data-mx]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = document.querySelector('[data-viz="seriate"]');
      el.__mode = b.getAttribute("data-mx");
      document.querySelectorAll("[data-mx]").forEach(function (o) { o.classList.toggle("on", o === b); });
      VIZ.seriate(el);
    });
  });
  var find = document.getElementById("findTheme");
  if (find) { find.addEventListener("input", function () { VIZ.quad(document.querySelector('[data-viz="quad"]')); }); find.addEventListener("keydown", function (e) { e.stopPropagation(); }); }
})();
