/* Claimscape analysis engine. Pure functions, no network, runs in the browser or in Node.
   It does three things:
   1. maps the invention's features against every record's claim elements and text,
   2. scores patentability (does prior art disclose your features?) and freedom to operate
      (do live patents in your markets read on your product?),
   3. turns those findings into a protection route, a draft claim, design-arounds,
      a licensing valuation and a dated action docket.
   All scores are screening heuristics for triage, not legal opinions. */
(function (root) {
  "use strict";

  // ---------- text ----------
  const STOP = new Set(("a an the of to in on for and or with by from at as is are be been being said wherein " +
    "comprising comprises comprise including includes include configured adapted plurality least one each which that " +
    "this such whereby thereof therein first second third further means unit device system method apparatus when than " +
    "more based using use used via into within during before after between its their it whose being has have having " +
    "can may also other any all wherein thereby so if not no only up out over under per about where while what them " +
    "they there these those then thus such both either upon").split(" "));
  const SUFFIX = ["ations", "ation", "ating", "ities", "ments", "ment", "ions", "ings", "ated", "ates", "ion", "ing",
    "ity", "ate", "ers", "ors", "ies", "er", "or", "es", "ed", "ly", "al", "s", "e"];

  function stem(w) {
    if (w.length <= 4) return w;
    for (const s of SUFFIX) if (w.endsWith(s) && w.length - s.length >= 3) return w.slice(0, -s.length);
    return w;
  }

  const BASE_LEX = {
    "machine learning": "classifier", "neural network": "classifier", "deep learning": "classifier",
    "microcontroller": "controller", "processor": "controller", "cpu": "controller",
    "disconnect": "isolate", "disconnecting": "isolate", "isolating": "isolate", "isolation": "isolate",
    "detector": "sensor", "detectors": "sensor", "sensing": "sensor"
  };

  function makeLexer(lexicon) {
    const lex = Object.assign({}, BASE_LEX, lexicon || {});
    const phrases = Object.keys(lex).sort((a, b) => b.length - a.length)
      .map(k => [new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]+") + "\\b", "gi"), " " + lex[k] + " "]);
    return function tokens(text) {
      let t = " " + String(text || "").toLowerCase() + " ";
      for (const [re, rep] of phrases) t = t.replace(re, rep);
      const uni = t.replace(/[^a-z0-9_]+/g, " ").split(" ")
        .filter(w => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);
      // adjacent pairs carry concepts ("time remain" is not "remain useful")
      const bi = [];
      for (let i = 1; i < uni.length; i++) bi.push(uni[i - 1] + "~" + uni[i]);
      return uni.concat(bi);
    };
  }

  // ---------- dates ----------
  function parseDate(s) {
    if (!s) return null;
    const m = String(s).match(/(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
    return m ? new Date(+m[1], (+m[2] || 1) - 1, +m[3] || 1) : null;
  }
  function addMonths(d, n) { const x = new Date(d.getFullYear(), d.getMonth() + n, d.getDate()); return x; }
  function ymd(d) { return d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : ""; }
  function years(a, b) { return (b - a) / (365.25 * 864e5); }

  // ---------- similarity ----------
  function idfTable(docsTokens) {
    const df = new Map(), N = docsTokens.length;
    for (const toks of docsTokens) for (const t of new Set(toks)) df.set(t, (df.get(t) || 0) + 1);
    const idf = new Map();
    for (const [t, n] of df) idf.set(t, Math.log((N + 1) / (n + 1)) + 1);
    return { idf: t => idf.get(t) || Math.log(N + 1) + 1, df };
  }
  // share of a's weighted content that also appears in b: words (idf squared, so distinctive
  // words decide) blended with adjacent word pairs (which carry the concept)
  function contain(a, b, idf) {
    const A = new Set(a), B = b instanceof Set ? b : new Set(b);
    let nu = 0, du = 0, nb = 0, db = 0;
    for (const t of A) {
      const w = idf(t) ** 2, hit = B.has(t);
      if (t.includes("~")) { db += w; if (hit) nb += w; } else { du += w; if (hit) nu += w; }
    }
    const u = du ? nu / du : 0, g = db ? nb / db : u;
    return 0.65 * u + 0.35 * g;
  }
  function vec(toks, idf) {
    const v = new Map();
    for (const t of toks) v.set(t, (v.get(t) || 0) + 1);
    let n = 0;
    for (const [t, c] of v) { const w = (1 + Math.log(c)) * idf(t); v.set(t, w); n += w * w; }
    n = Math.sqrt(n) || 1;
    for (const [t, w] of v) v.set(t, w / n);
    return v;
  }
  function cos(a, b) {
    let s = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a];
    for (const [t, w] of x) { const u = y.get(t); if (u) s += w * u; }
    return s;
  }

  const PRESENT = 0.5, PARTIAL = 0.3;
  // analyst overrides: grade -> score
  const G2S = [0.08, 0.4, 0.9];
  const grade = s => (s >= PRESENT ? 2 : s >= PARTIAL ? 1 : 0);

  // ---------- layout: classical MDS by power iteration ----------
  function mds(D) {
    const n = D.length;
    if (n < 3) return D.map((_, i) => [i, 0]);
    const D2 = D.map(r => r.map(d => d * d));
    const rm = D2.map(r => r.reduce((a, b) => a + b, 0) / n);
    const all = rm.reduce((a, b) => a + b, 0) / n;
    const B = D2.map((r, i) => r.map((d, j) => -0.5 * (d - rm[i] - rm[j] + all)));
    const eig = [];
    for (let k = 0; k < 2; k++) {
      let v = B.map((_, i) => Math.sin(i * 1.7 + k * 3.1 + 1));
      let lam = 0;
      for (let it = 0; it < 200; it++) {
        let w = B.map(r => r.reduce((s, b, j) => s + b * v[j], 0));
        for (const [, u] of eig) { const d = w.reduce((s, x, i) => s + x * u[i], 0); w = w.map((x, i) => x - d * u[i]); }
        const nrm = Math.sqrt(w.reduce((s, x) => s + x * x, 0)) || 1;
        lam = nrm; v = w.map(x => x / nrm);
      }
      eig.push([lam, v]);
    }
    return B.map((_, i) => [eig[0][1][i] * Math.sqrt(eig[0][0]), eig[1][1][i] * Math.sqrt(eig[1][0])]);
  }

  // ---------- main analysis ----------
  function analyze(input, opts) {
    opts = opts || {};
    const today = opts.today || new Date();
    const inv = input.invention;
    const ov = Object.assign({ disclose: {}, read: {}, notes: {} }, input.overrides || {});
    const tok = makeLexer(input.lexicon);
    const feats = inv.features.filter(f => String(f).trim()).map((text, i) => ({ id: "F" + (i + 1), text: String(text).trim() }));
    // records marked own:true are the applicant's own earlier disclosures (papers, talks, posts)
    const pats = input.patents.filter(p => !(input.ignoreOwn && p.own)).map(p => Object.assign({}, p, {
      claim: Array.isArray(p.claim) ? p.claim : splitClaim(p.claim || ""),
      jur: p.jur || [], filedD: parseDate(p.filed || p.priority)
    }));

    // tokens
    feats.forEach(f => f.toks = tok(f.text));
    const invToks = tok(inv.title + " " + inv.summary + " " + feats.map(f => f.text).join(" "));
    pats.forEach(p => {
      p.segs = [p.title, ...p.claim, ...String(p.abstract || "").split(/(?<=\.)\s+/)].filter(Boolean).map(s => tok(s));
      p.elToks = p.claim.map(tok);
      p.toks = tok([p.title, p.abstract, p.claim.join(" ")].join(" "));
      p.tokSet = new Set(p.toks);
    });
    const { idf } = idfTable([invToks, ...pats.map(p => p.toks)]);
    const prodSet = new Set(invToks);
    const prodSegs = feats.map(f => ({ id: f.id, toks: f.toks }))
      .concat(String(inv.summary || "").split(/(?<=\.)\s+/).filter(Boolean).map(s => ({ id: null, toks: tok(s) })));

    // life and status
    pats.forEach(p => {
      const paper = p.status === "literature";
      // a stated expiry (term adjustments, extensions) wins over filing date + 20 years
      p.expiry = paper ? null : parseDate(p.expires) || (p.filedD ? new Date(p.filedD.getFullYear() + 20, p.filedD.getMonth(), p.filedD.getDate()) : null);
      const dead = paper || p.status === "lapsed" || p.status === "expired" || p.status === "withdrawn" || (p.expiry && p.expiry <= today);
      p.alive = !dead;
      p.life = paper ? "paper" : dead ? (p.status === "lapsed" ? "lapsed" : "expired") : p.status === "pending" ? "pending" : "live";
      p.inMarket = paper ? [] : p.jur.filter(j => inv.markets.includes(j) || (j === "WO" && p.life === "pending"));
      p.strength = 1 + Math.log1p(p.cites || 0) / 2 + Math.log1p(p.family || 1) / 3;
      p.weight = p.strength * (p.life === "live" ? 1 : p.life === "pending" ? 0.7 : p.life === "paper" ? 0.5 : 0.3);
    });

    // patentability: is each of your features disclosed by a record?
    pats.forEach(p => {
      p.disclose = feats.map(f => {
        let s = 0;
        for (const seg of p.segs) s = Math.max(s, contain(f.toks, seg, idf));
        s = Math.max(s, 0.65 * contain(f.toks, p.tokSet, idf));
        const o = ov.disclose[p.id + "|" + f.id];
        return o === undefined ? s : G2S[o];
      });
      p.cover = p.disclose.reduce((a, s) => a + [0, 0.5, 1][grade(s)], 0) / (feats.length || 1);
    });
    feats.forEach((f, i) => {
      let best = null;
      for (const p of pats) if (!best || p.disclose[i] > best.disclose[i]) best = p;
      f.best = best ? { id: best.id, s: best.disclose[i] } : { id: null, s: 0 };
      f.novel = 1 - (best ? best.disclose[i] : 0);
      f.grade = best ? grade(best.disclose[i]) : 0;
      // distinctive words: your words that the closest records lack
      f.fresh = [...new Set(f.toks)].filter(t => !pats.some(p => p.disclose[i] >= PARTIAL && p.tokSet.has(t)))
        .sort((a, b) => idf(b) - idf(a)).slice(0, 4);
    });
    const ranked = [...pats].sort((a, b) => b.cover - a.cover);
    const single = ranked[0] || null;
    let pair = null;
    const top = ranked.slice(0, 14);
    for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
      const c = feats.reduce((a, _, k) => a + [0, 0.5, 1][grade(Math.max(top[i].disclose[k], top[j].disclose[k]))], 0) / feats.length;
      if (!pair || c > pair.cover) pair = { a: top[i].id, b: top[j].id, cover: c };
    }
    const core = feats.filter(f => f.grade === 0);
    const index = Math.round(100 * (0.45 * (1 - (single ? single.cover : 0)) + 0.35 * (1 - (pair ? pair.cover : 0)) + 0.2 * Math.min(1, core.length / 2)));

    // freedom to operate: do the claim elements of a record read on your product?
    pats.forEach(p => {
      p.elements = p.claim.map((el, k) => {
        let s = 0, by = null;
        let bf = 0;
        prodSegs.forEach(f => {
          const c = contain(p.elToks[k], f.toks, idf);
          if (c > s) s = c;
          if (f.id && c > bf) { bf = c; by = f.id; }   // closest feature, even when the summary matched better
        });
        const whole = 0.7 * contain(p.elToks[k], prodSet, idf);
        if (whole > s) s = whole;
        const o = ov.read[p.id + "|" + k];
        if (o !== undefined) s = G2S[o];
        return { text: el, s, g: grade(s), by: bf >= PARTIAL ? by : null, near: by, manual: o !== undefined };
      });
      const n = p.elements.length || 1;
      const g2 = p.elements.filter(e => e.g === 2).length, g1 = p.elements.filter(e => e.g >= 1).length;
      p.read = p.elements.reduce((a, e) => a + Math.min(1, e.s / PRESENT), 0) / n;
      let tier = "clear";
      if (g2 === n) tier = "critical"; else if (g1 === n) tier = "serious"; else if (g1 / n >= 0.6) tier = "warning";
      p.readTier = tier;
      p.fto = !p.alive ? "free" : p.inMarket.length === 0 ? (tier === "clear" ? "clear" : "elsewhere") : p.life === "pending" ? (tier === "clear" ? "clear" : "watch") : tier;
    });
    const rankTier = { critical: 5, serious: 4, warning: 3, watch: 2, elsewhere: 1, clear: 0, free: 0 };
    const blockers = pats.filter(p => ["critical", "serious", "warning"].includes(p.fto)).sort((a, b) => rankTier[b.fto] - rankTier[a.fto] || b.read - a.read);
    const watch = pats.filter(p => p.fto === "watch").sort((a, b) => b.read - a.read);
    const hard = blockers.filter(p => p.fto !== "warning");
    const clearSky = hard.length ? hard.reduce((m, p) => (p.expiry > m ? p.expiry : m), hard[0].expiry) : null;

    // design-arounds for each blocker
    blockers.forEach(p => {
      const avoid = [...p.elements].map((e, k) => ({ e, k })).sort((a, b) => a.e.s - b.e.s);
      const weakest = avoid[0];
      const feat = weakest.e.by ? feats.find(f => f.id === weakest.e.by) : null;
      p.escape = {
        element: weakest.e.text,
        weakest: weakest.e.s,
        feature: feat ? feat.id : null,
        moves: [
          `Leave out or change "${weakest.e.text}"${feat ? ` (your ${feat.id})` : ""}. A product that lacks any one element of a claim does not literally infringe it.`,
          `Wait it out: the patent ends about ${ymd(p.expiry)} if fees are paid.`,
          `Take a licence from ${p.assignee}, or offer a cross-licence using your own filings as currency.`,
          p.jur.includes("IN") ? "Check validity: in India, anyone can oppose a grant within one year of its publication, and revocation is possible later." : "Check validity in its jurisdictions against the earlier records on this map."
        ]
      };
    });

    // map layout
    const vecs = [vec(invToks, idf), ...pats.map(p => vec(p.toks, idf))];
    const D = vecs.map(a => vecs.map(b => Math.sqrt(Math.max(0, 2 - 2 * cos(a, b)))));
    const xy = mds(D);
    let [mx, Mx, my, My] = [Infinity, -Infinity, Infinity, -Infinity];
    xy.forEach(([x, y]) => { mx = Math.min(mx, x); Mx = Math.max(Mx, x); my = Math.min(my, y); My = Math.max(My, y); });
    const sx = v => 0.08 + 0.84 * (v - mx) / ((Mx - mx) || 1), sy = v => 0.1 + 0.8 * (v - my) / ((My - my) || 1);
    const you = { x: sx(xy[0][0]), y: sy(xy[0][1]) };
    pats.forEach((p, i) => { p.x = sx(xy[i + 1][0]); p.y = sy(xy[i + 1][1]); p.near = cos(vecs[0], vecs[i + 1]); });

    // players
    const by = new Map();
    pats.forEach(p => { const k = p.assignee || "Unknown"; if (!by.has(k)) by.set(k, []); by.get(k).push(p); });
    const players = [...by].map(([name, ps]) => {
      const live = ps.filter(p => p.alive).length, block = ps.filter(p => blockers.includes(p) && p.fto !== "warning").length;
      const close = ps.filter(p => p.fto === "warning").length;
      const near = Math.max(...ps.map(p => p.near)), last = Math.max(...ps.map(p => p.filedD ? p.filedD.getFullYear() : 0));
      const recent = ps.filter(p => p.filedD && years(p.filedD, today) < 4).length;
      let role = "Neighbour";
      if (block) role = "Blocker"; else if (close) role = "Close call"; else if (live === 0) role = "Fading"; else if (recent && near > 0.25) role = "Racing you"; else if (near > 0.2) role = "Licensee prospect";
      return { name, n: ps.length, live, block, near, last, recent, role, ids: ps.map(p => p.id) };
    }).sort((a, b) => b.near - a.near);

    // own disclosures are listed even when set aside, so the grace-period advice always shows
    const own = input.patents.filter(p => p.own).map(p => Object.assign({}, p, { filedD: parseDate(p.filed || p.priority) }))
      .filter(p => p.filedD).sort((x, y) => x.filedD - y.filedD);
    return { today, inv, ov, own, feats, pats, ranked, single, pair, core, index, blockers, watch, clearSky, you, players, idf, tok };
  }

  function splitClaim(text) {
    return String(text).replace(/^\s*\d+\.\s*/, "").split(/;|:\s|, wherein|, and\s|\bcomprising\b/i).map(s => s.trim()).filter(s => s.length > 8).slice(0, 8);
  }

  // ---------- density field for the terrain ----------
  // yearCut: show the landscape as it stood at the end of that year (null = today)
  function field(pats, n, yearCut, bw) {
    const g = new Float32Array(n * n);
    bw = bw || 0.075;
    for (const p of pats) {
      if (yearCut && p.filedD && p.filedD.getFullYear() > yearCut) continue;
      const w = !yearCut ? p.weight : p.strength * (p.expiry && p.expiry.getFullYear() <= yearCut ? 0.3 : 1);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const dx = i / (n - 1) - p.x, dy = j / (n - 1) - p.y;
        g[j * n + i] += w * Math.exp(-(dx * dx + dy * dy) / (2 * bw * bw));
      }
    }
    return g;
  }
  // marching squares: line segments for one level
  function contour(g, n, lv) {
    const segs = [];
    const at = (i, j) => g[j * n + i];
    const lerp = (a, b) => (lv - a) / ((b - a) || 1e-9);
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      const k = (a > lv) | ((b > lv) << 1) | ((c > lv) << 2) | ((d > lv) << 3);
      if (k === 0 || k === 15) continue;
      const T = [i + lerp(a, b), j], R = [i + 1, j + lerp(b, c)], B = [i + lerp(d, c), j + 1], L = [i, j + lerp(a, d)];
      const map = { 1: [L, T], 2: [T, R], 3: [L, R], 4: [R, B], 5: [L, T, R, B], 6: [T, B], 7: [L, B], 8: [B, L], 9: [T, B], 10: [T, R, B, L], 11: [R, B], 12: [R, L], 13: [T, R], 14: [L, T] };
      const s = map[k];
      for (let q = 0; q < s.length; q += 2) segs.push([s[q][0] / (n - 1), s[q][1] / (n - 1), s[q + 1][0] / (n - 1), s[q + 1][1] / (n - 1)]);
    }
    return segs;
  }

  // ---------- protection advice ----------
  const FEES = {
    // Indicative official fees in INR for e-filing in India (small entity / startup | others). Verify against the current schedule.
    IN_FORM1: [1600, 8000], IN_FORM18: [4000, 20000], IN_FORM18A: [8000, 60000], IN_FORM9: [2500, 12500],
    // Indicative professional and foreign costs in INR, broad ranges.
    AGENT_DRAFT: [60000, 250000], PCT: [120000, 300000], NATIONAL_EACH: [250000, 900000],
    DESIGN_IN: [1000, 4000], TM_IN: [4500, 9000], COPYRIGHT_IN: [500, 5000]
  };
  const small = e => ["individual", "startup", "msme", "academic"].includes(e);

  function advise(a) {
    const inv = a.inv, e = inv.entity, today = a.today, smallE = small(e) ? 0 : 1;
    const det = inv.detectability, type = inv.type;
    const novelty = a.index / 100;
    const fee = k => FEES[k][smallE];
    const opts = [];
    const patentFit = Math.round(100 * Math.min(1, 0.25 + 0.55 * novelty + (det === "visible" ? 0.25 : det === "partial" ? 0.1 : -0.25) + (type === "process" ? -0.1 : 0)));
    opts.push({ key: "patent", name: "Patent", fit: patentFit,
      why: [
        `${a.core.length} of ${a.feats.length} features have no close prior record${a.core.length ? ": " + a.core.map(f => f.id).join(", ") : ""}.`,
        det === "visible" ? "A rival's copy can be seen from the product, so a patent can be enforced." : det === "partial" ? "Copying is only partly visible, so evidence will take teardown or discovery." : "Copying is hard to see from outside, which makes a patent hard to enforce.",
        a.pair && a.pair.cover > 0.7 ? `Two records together cover ${Math.round(a.pair.cover * 100)}% of the features, so draft around the novel core to meet inventive step.` : "No pair of records covers most of the features, which helps inventive step."
      ], cost: fee("IN_FORM1") + fee("IN_FORM18") + FEES.AGENT_DRAFT[smallE] });
    const published = a.own.length > 0;
    let secretFit = Math.round(100 * Math.min(1, (det === "hidden" ? 0.85 : det === "partial" ? 0.5 : 0.15) + (type === "process" || type === "composition" ? 0.15 : 0)));
    if (published) secretFit = Math.min(secretFit, 35);
    const secrets = inv.secrets || "unpublished parameter values, calibration data and source code";
    opts.push({ key: "secret", name: "Trade secret", fit: secretFit,
      why: [published ? "Your own publication has already made the method public; only what it leaves out can stay secret." : det === "hidden" ? "Nobody can learn it from the product, so secrecy can outlast a 20-year patent." : "Anything a buyer can open and study stops being secret at launch.",
        `Keep ${secrets} secret even where the invention is patented.`], cost: 50000 });
    if (type === "software" || /classifier|software|model|algorithm/i.test(inv.summary + inv.features.join(" ")))
      opts.push({ key: "copyright", name: "Copyright on code", fit: 60, why: ["Source code and firmware are protected as literary works from creation; registration in India gives evidence of date and ownership.", "Covers copying of code, not the idea."], cost: FEES.COPYRIGHT_IN[smallE] });
    if (type === "product" || type === "design")
      opts.push({ key: "design", name: "Design registration", fit: type === "design" ? 85 : 30, why: ["Protects the visible shape of the product or its parts, 10 years plus 5 in India.", "Cheap and fast; does not cover how it works."], cost: fee("DESIGN_IN") });
    opts.push({ key: "mark", name: "Trademark", fit: 55, why: ["A product name buyers ask for keeps its value after patents expire.", "File the name before the launch announcement."], cost: FEES.TM_IN[smallE] });
    opts.push({ key: "publish", name: "Defensive publication", fit: Math.round(100 * Math.max(0.1, 0.5 - novelty * 0.4)), why: ["For features you will not patent, publishing stops others from patenting them.", "Use it only for side features: it gives up your own rights too."], cost: 0 });
    opts.sort((x, y) => y.fit - x.fit);

    // own earlier disclosure: grace periods differ by office
    let grace = null;
    if (a.own.length && a.own[0].filedD) {
      const d = a.own[0].filedD, us = addMonths(d, 12), left = Math.round((us - today) / 864e5);
      grace = {
        record: a.own[0], date: d, usBy: us, daysLeft: left,
        notes: [
          `Your own disclosure (${a.own[0].id}, ${ymd(d)}) is prior art against you. Every feature it discloses is no longer new in offices with no grace period.`,
          left > 0 ? `United States: a 12-month grace period covers the inventor's own disclosure, so a US application filed by ${ymd(us)} can still claim it (${left} days left).` : `United States: the 12-month grace period ended on ${ymd(us)}.`,
          "Europe (EPO): no grace period for a journal article. Only what the paper does not disclose can be patented there.",
          "India: Section 31 forgives only narrow cases, such as a paper read before a learned society; a journal article usually does not qualify. Ask a patent agent before relying on it.",
          "What is still open everywhere: improvements the paper does not describe. Examples are a specific hardware implementation, parameter values and calibration, and new applications."
        ]
      };
    }

    // route with dates from today
    const d0 = today, m = n => addMonths(d0, n);
    const foreign = inv.markets.filter(j => j !== "IN");
    const route = [
      { line: "patent", at: d0, label: "File Indian provisional", detail: "Form 1 + Form 2 (provisional). Sets your priority date.", cost: fee("IN_FORM1") + 15000 },
      { line: "patent", at: m(1), label: "Lock the novel core", detail: "Record lab notebooks; keep " + (a.core.length ? a.core : a.feats.filter(f => f.grade < 2)).map(f => f.id).join(", ") + " out of talks, papers and pitch decks until filed.", cost: 0 },
      { line: "patent", at: m(11), label: "File complete specification", detail: "Within 12 months of the provisional, with claims built on the novel core.", cost: FEES.AGENT_DRAFT[smallE] },
      { line: "patent", at: m(11), label: "Request examination", detail: small(e) ? "Startups and small entities may ask for expedited examination (Form 18A)." : "Form 18 within 48 months of priority.", cost: small(e) ? fee("IN_FORM18A") : fee("IN_FORM18") },
      foreign.length ? { line: "patent", at: m(12), label: "File PCT application", detail: "Keeps " + foreign.join(", ") + " open for 30 or 31 months from priority.", cost: FEES.PCT[smallE] } : null,
      { line: "patent", at: m(18), label: "Publication", detail: "Application is published; from now others can see it.", cost: 0 },
      foreign.length ? { line: "patent", at: m(30), label: "Enter national phase", detail: foreign.join(", ") + " (31 months for EP and India).", cost: FEES.NATIONAL_EACH[smallE] * foreign.length } : null,
      { line: "secret", at: m(0), label: "Secret register", detail: `List what stays secret: ${secrets}. NDAs and access logs.`, cost: 20000 },
      { line: "secret", at: m(3), label: "Supplier and staff clauses", detail: "Confidentiality and invention assignment in every contract.", cost: 30000 },
      { line: "brand", at: m(1), label: "File trademark", detail: inv.tmClasses || "Choose the Nice classes that match the product and its services.", cost: FEES.TM_IN[smallE] },
      { line: "brand", at: parseDate(inv.launch) || m(9), label: "Launch", detail: "Mark products 'patent pending' only after filing.", cost: 0 }
    ].filter(Boolean).sort((x, y) => x.at - y.at);

    if (grace) {
      if (grace.daysLeft > 0) route.push({ line: "patent", at: addMonths(grace.date, 11), label: "US grace period closing", detail: `The earliest application whose date a US patent can claim must be filed before ${ymd(grace.usBy)}, or your own paper counts against you in the US too.`, cost: 0 });
      route.sort((x, y) => x.at - y.at);
    }
    return { opts, route, fees: FEES, grace };
  }

  // ---------- draft claim ----------
  function draftClaim(a) {
    const inv = a.inv;
    const core = a.feats.filter(f => f.grade === 0), part = a.feats.filter(f => f.grade === 1), known = a.feats.filter(f => f.grade === 2);
    const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
    let head = a.feats.filter(f => f.grade < 2);
    if (!head.length) head = [...a.feats].sort((x, y) => y.novel - x.novel).slice(0, 2);
    const pre = known.filter(f => !head.includes(f));
    const lines = [];
    lines.push(`1. A ${lower(inv.title)}, comprising:`);
    pre.slice(0, 2).forEach(f => lines.push(`   ${lower(f.text)};`));
    lines.push(`   characterised by`);
    head.forEach((f, i) => lines.push(`   ${lower(f.text)}${i < head.length - 1 ? ";" + (i === head.length - 2 ? " and" : "") : "."}`));
    let n = 2;
    pre.slice(2).forEach(f => lines.push(`${n++}. The ${lower(inv.title)} of claim 1, further comprising ${lower(f.text)}.`));
    return {
      text: lines.join("\n"),
      notes: [
        `The independent claim puts ${head.map(f => f.id).join(", ")} in the characterising part because no single record on this map fully discloses ${head.length > 1 ? "them" : "it"}${core.length ? `; ${core.map(f => f.id).join(", ")} ${core.length > 1 ? "have" : "has"} no close record at all` : ""}.`,
        `Add fallback dependent claims that narrow ${head.map(f => f.id).join(", ")} with implementation detail (values, ranges, sequences), so a granted claim survives if the broad one is cut back.`,
        known.length ? `${known.map(f => f.id).join(", ")} ${known.length > 1 ? "are" : "is"} already disclosed (closest: ${known.map(f => f.best.id).join(", ")}). Keep ${known.length > 1 ? "them" : "it"} in the preamble or dependent claims.` : "No feature is fully disclosed by one record.",
        "Fewer elements in claim 1 means a broader claim that is easier to infringe and harder to design around. Every element you add is one a rival can drop.",
        "A registered patent agent should turn this into a filed claim set."
      ]
    };
  }

  // ---------- valuation: relief from royalty ----------
  function value(a, v) {
    const life = 20 - 1; // years from a filing made now, less about a year to launch
    const yearsN = Math.max(1, Math.min(v.years, life));
    const pGrant = Math.max(0.15, Math.min(0.9, 0.2 + a.index / 100 * 0.75));
    const rows = [];
    let npv = 0;
    for (let t = 1; t <= yearsN; t++) {
      const ramp = Math.min(1, t / 4);
      const base = v.base * Math.pow(1 + v.growth / 100, t - 1);
      const roy = base * (v.share / 100) * ramp * (v.royalty / 100);
      const pv = roy / Math.pow(1 + v.discount / 100, t);
      npv += pv;
      rows.push({ t, base, roy, pv });
    }
    return { rows, npv, risked: npv * pGrant, pGrant, yearsN };
  }

  // ---------- docket ----------
  function docket(a, adv) {
    const items = adv.route.map(r => ({ at: r.at, what: r.label, why: r.detail, cost: r.cost, kind: r.line }));
    a.blockers.forEach(p => items.push({ at: addMonths(a.today, 1), what: `Get an FTO opinion on ${p.id}`, why: `${p.assignee}: ${p.readTier === "critical" ? "every claim element appears in your product" : "most claim elements appear"}. Expiry ${ymd(p.expiry)}.`, cost: 80000, kind: "fto" }));
    a.watch.forEach(p => items.push({ at: addMonths(a.today, 3), what: `Watch ${p.id} until grant`, why: `Pending in ${p.inMarket.join(", ")}. Check the claims as granted; file third-party observations or a pre-grant opposition if prior art applies.`, cost: 0, kind: "fto" }));
    items.push({ at: addMonths(a.today, 6), what: "Re-run this landscape", why: "New applications publish 18 months after filing; repeat every six months.", cost: 0, kind: "watch" });
    return items.sort((x, y) => x.at - y.at);
  }

  const API = { analyze, field, contour, advise, draftClaim, value, docket, parseDate, ymd, addMonths, makeLexer, splitClaim, PRESENT, PARTIAL, FEES };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.CS = API;
})(this);
