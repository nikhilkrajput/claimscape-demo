/* Claimscape data layer.
   With the server: JSON API with a session cookie.
   Without it (opened as a static page): the same calls are answered from this browser's storage,
   so the whole app still works for one person. Paper search (OpenAlex, Crossref) runs from the browser;
   patent search, watches and the local model need the server. */
(function () {
  "use strict";
  const DKEY = "claimscape.demo.v2";
  let mode = null; // "server" | "demo"

  async function server(method, path, body) {
    const r = await fetch(path, {
      method, credentials: "same-origin",
      headers: Object.assign({ "X-Requested-With": "claimscape" }, body !== undefined ? { "Content-Type": "application/json" } : {}),
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const ct = r.headers.get("Content-Type") || "";
    const j = ct.includes("json") ? await r.json() : await r.text();
    if (!r.ok) { const e = new Error((j && j.error) || r.statusText); e.status = r.status; e.modelDown = !!(j && j.model_down); throw e; }
    return j;
  }

  // ---------------- browser-only store
  const now = () => Date.now() / 1000;
  function db() {
    let d;
    try { d = JSON.parse(localStorage.getItem(DKEY) || "null"); } catch (e) { d = null; }
    if (!d) {
      d = { seq: 1, cases: [], versions: {}, comments: [], assets: [], deals: [], alerts: [] };
      const seeds = [];
      if (window.CS_SAMPLE) seeds.push({ title: window.CS_SAMPLE.invention.title, data: Object.assign({ sample: true, sourceLabel: "Sample case, invented records" }, JSON.parse(JSON.stringify(window.CS_SAMPLE))) });
      (window.CS_CASES || []).forEach(c => seeds.push({ title: c.invention.title, data: JSON.parse(JSON.stringify(c)) }));
      seeds.reverse().forEach(s => d.cases.push({ id: d.seq++, title: s.title, stage: "review", owner_id: 1, reviewer_id: null, version: 1, created: now(), updated: now(), archived: 0, summary: {}, docket: [], data: s.data }));
    }
    return d;
  }
  function put(d) { try { localStorage.setItem(DKEY, JSON.stringify(d)); } catch (e) { /* storage full or blocked */ } }
  const ME = { id: 1, name: "You", email: "", role: "owner", workspace: "This browser", must_change: false };


  // ---------------- paper search straight from the browser (OpenAlex and Crossref allow it; no keys)
  const STOPW = new Set(("a an the of to in on for and or with by from at as is are be been being said wherein comprising " +
    "comprises including configured adapted plurality least one each which that this such first second further means " +
    "unit device system method apparatus when than more based using use used via into within during before after " +
    "between its their it has have having can may also other any all so not no only our we your new").split(" "));
  const DECOYS = ["battery cooling plate", "solar inverter protection", "motor winding temperature", "wireless charging coil",
    "fuel cell humidifier", "led driver thermal", "power module baseplate", "supercapacitor balancing", "hydraulic pump wear",
    "seat heater control", "lidar window heating", "drone motor controller", "water filter membrane", "crop moisture sensor",
    "bearing vibration monitor", "glass coating hardness"];
  const qwords = t => (String(t || "").toLowerCase().match(/[a-z][a-z0-9\-]+/g) || []).filter(w => !STOPW.has(w) && w.length > 2);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function buildQueries(inv, stealth = true, decoys = 0) {
    // same rules as claimscape/queries.py
    const feats = (inv.features || []).filter(f => String(f).trim());
    if (!stealth) return [inv.title || ""].concat(feats).filter(Boolean);
    const df = {};
    feats.forEach(f => new Set(qwords(f)).forEach(w => { df[w] = (df[w] || 0) + 1; }));
    const qs = [];
    feats.forEach(f => {
      const ws = [...new Set(qwords(f))].sort((a, b) => (df[a] - df[b]) || (b.length - a.length)).slice(0, 4);
      if (ws.length) qs.push(ws.join(" ").replace(/-/g, " "));
    });
    const t = qwords(inv.title).slice(0, 4).join(" ");
    if (t) qs.push(t);
    return shuffle(qs.concat(shuffle(DECOYS.slice()).slice(0, Math.min(decoys, DECOYS.length))));
  }
  const unhtml = h => { const t = document.createElement("textarea"); t.innerHTML = String(h || "").replace(/<[^>]+>/g, " "); return t.value.replace(/\s+/g, " ").trim(); };
  const normDate = v => { const m = String(v || "").match(/(\d{4})-?(\d{2})-?(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; const y = String(v || "").match(/\d{4}/); return y ? `${y[0]}-01-01` : ""; };
  function paper(id, title, authors, venue, date, abstract, cites, url, source) {
    const abs = unhtml(abstract);
    return { id, title: unhtml(title), assignee: authors.length ? authors[0] + (authors.length > 1 ? " et al." : "") : (venue || "Unknown authors"),
      abstract: abs.slice(0, 1500), claim: (window.CS ? CS.splitClaim(abs) : []).slice(0, 6), filed: normDate(date), status: "literature",
      jur: [], cites: +cites || 0, family: 1, url, source, venue: venue || "" };
  }
  const BROWSER = {
    openalex: { name: "OpenAlex", host: "api.openalex.org", async run(q) {
      const j = await (await fetch("https://api.openalex.org/works?" + new URLSearchParams({ search: q, "per-page": 25 }))).json();
      return (j.results || []).map(w => {
        const pos = []; Object.entries(w.abstract_inverted_index || {}).forEach(([word, idx]) => idx.forEach(i => pos.push([i, word])));
        const doi = (w.doi || "").replace("https://doi.org/", "");
        return paper(doi ? "DOI:" + doi : String(w.id || "").split("/").pop(), w.title || "", (w.authorships || []).map(a => (a.author || {}).display_name || ""),
          ((w.primary_location || {}).source || {}).display_name || "", w.publication_date || w.publication_year, pos.sort((a, b) => a[0] - b[0]).map(x => x[1]).join(" "),
          w.cited_by_count, w.doi || w.id, "OpenAlex");
      });
    } },
    crossref: { name: "Crossref", host: "api.crossref.org", async run(q) {
      const j = await (await fetch("https://api.crossref.org/works?" + new URLSearchParams({ "query.bibliographic": q, rows: 15, select: "DOI,title,author,container-title,issued,abstract,is-referenced-by-count,URL" }))).json();
      return ((j.message || {}).items || []).map(it => {
        const parts = ((it.issued || {})["date-parts"] || [[]])[0] || [];
        return paper("DOI:" + (it.DOI || ""), (it.title || [""])[0], (it.author || []).map(a => `${a.given || ""} ${a.family || ""}`.trim()),
          (it["container-title"] || [""])[0], parts.map((p, i) => i ? String(p).padStart(2, "0") : String(p)).join("-"), it.abstract || "",
          it["is-referenced-by-count"], it.URL || "", "Crossref");
      });
    } }
  };
  const BROWSER_SOURCES = [
    { key: "google_patents", name: "Google Patents", kind: "patent", needs: [], ready: false, why: "needs the Claimscape server", about: "Worldwide patents. Google does not let a web page query it directly." },
    { key: "lens", name: "Lens.org", kind: "patent", needs: [], ready: false, why: "needs the Claimscape server and a key", about: "Worldwide patents with claims." },
    { key: "openalex", name: "OpenAlex", kind: "paper", needs: [], ready: true, about: "About 250 million research works with abstracts. Queried straight from this browser; no key." },
    { key: "crossref", name: "Crossref", kind: "paper", needs: [], ready: true, about: "Journal and conference metadata by DOI. Queried straight from this browser; no key." },
    { key: "arxiv", name: "arXiv", kind: "paper", needs: [], ready: false, why: "needs the Claimscape server", about: "Preprints. arXiv does not let a web page query it directly." }
  ];
  async function browserSearch(d, body) {
    const inv = body.invention || {}, queries = buildQueries(inv, body.stealth !== false, +body.decoys || 0);
    const want = (body.sources && body.sources.length ? body.sources : Object.keys(BROWSER)).filter(k => BROWSER[k]);
    const counts = {}, errors = [], seen = new Set(), recs = [];
    d.ledger = d.ledger || [];
    await Promise.all(want.map(async k => {
      const src = BROWSER[k]; counts[k] = 0;
      const pause = ms => new Promise(r => setTimeout(r, ms));
      let failed = 0;
      for (const q of queries) {
        d.ledger.unshift({ at: now(), host: src.host, what: src.name + " search", sent: q, name: "You" });
        let got = null;
        for (let attempt = 0; attempt < 2 && !got; attempt++) {
          try { got = await src.run(q); } catch (e) { if (attempt) failed++; else await pause(1500); }
        }
        (got || []).forEach(r => { counts[k]++; if (r.id && !seen.has(r.id)) { seen.add(r.id); recs.push(r); } });
        await pause(300);   // stay polite: these services are free and rate-limited
      }
      if (failed) errors.push(`${src.name}: ${failed} of ${queries.length} queries got no answer (the service may be busy; try again later)`);
    }));
    d.ledger = d.ledger.slice(0, 300);
    return { patents: recs, queries, errors, counts };
  }

  async function demo(method, path, body) {
    const d = db(), P = path.split("?")[0].replace(/\/$/, "");
    let m;
    const out = v => { put(d); return JSON.parse(JSON.stringify(v)); };
    const meta = c => { const { data, ...rest } = c; return rest; };
    if (P === "/api/status") return { server: false, demo: true, browserSearch: true, setup: false, user: ME, sources: BROWSER_SOURCES, links: LINKS, stages: STAGES, llm: null };
    if (P === "/api/search" && method === "POST") return out(await browserSearch(d, body || {}));
    if (P === "/api/cases" && method === "GET") return out(d.cases.map(c => Object.assign(meta(c), { owner_name: "You", open_comments: d.comments.filter(k => k.case_id === c.id && !k.resolved).length })).sort((a, b) => a.archived - b.archived || b.updated - a.updated));
    if (P === "/api/cases" && method === "POST") {
      const c = { id: d.seq++, title: body.title || (body.data && body.data.invention && body.data.invention.title) || "Untitled case", stage: body.stage || "draft", owner_id: 1, reviewer_id: null, version: 1, created: now(), updated: now(), archived: 0, summary: body.summary || {}, docket: body.docket || [], data: body.data || {} };
      d.cases.push(c); d.versions[c.id] = [{ version: 1, at: now(), note: "created", name: "You", data: c.data }];
      return out(c);
    }
    if ((m = P.match(/^\/api\/cases\/(\d+)$/))) {
      const c = d.cases.find(x => x.id === +m[1]);
      if (!c) throw Object.assign(new Error("No such case."), { status: 404 });
      if (method === "GET") return out(c);
      if (method === "PUT") {
        c.version += 1; c.data = body.data; c.summary = body.summary || {}; c.docket = body.docket || []; c.updated = now();
        c.title = body.title || (c.data.invention && c.data.invention.title) || c.title;
        (d.versions[c.id] = d.versions[c.id] || []).unshift({ version: c.version, at: now(), note: body.note || "", name: "You", data: c.data });
        d.versions[c.id] = d.versions[c.id].slice(0, 15);
        return out({ version: c.version, updated: c.updated });
      }
      if (method === "PATCH") { ["stage", "reviewer_id", "archived"].forEach(k => { if (k in body) c[k] = body[k]; }); return out(meta(c)); }
      if (method === "DELETE") { d.cases = d.cases.filter(x => x !== c); return out({ ok: true }); }
    }
    if ((m = P.match(/^\/api\/cases\/(\d+)\/versions$/))) return out((d.versions[+m[1]] || []).map(({ data, ...v }) => v));
    if ((m = P.match(/^\/api\/cases\/(\d+)\/versions\/(\d+)$/))) return out({ data: ((d.versions[+m[1]] || []).find(v => v.version === +m[2]) || {}).data });
    if ((m = P.match(/^\/api\/cases\/(\d+)\/comments$/))) {
      if (method === "GET") return out(d.comments.filter(k => k.case_id === +m[1]));
      const k = { id: d.seq++, case_id: +m[1], target: body.target || "case", user_id: 1, name: "You", body: body.body, at: now(), resolved: 0 };
      d.comments.push(k); return out(k);
    }
    if ((m = P.match(/^\/api\/comments\/(\d+)$/))) { const k = d.comments.find(x => x.id === +m[1]); if (k) k.resolved = body.resolved ? 1 : 0; return out({ ok: true }); }
    for (const name of ["assets", "deals"]) {
      if (P === "/api/" + name) {
        if (method === "GET") return out(d[name].slice().sort((a, b) => b.updated - a.updated));
        const r = Object.assign({ id: d.seq++, created: now(), updated: now() }, body); d[name].push(r); return out(r);
      }
      if ((m = P.match(new RegExp("^/api/" + name + "/(\\d+)$")))) {
        const r = d[name].find(x => x.id === +m[1]);
        if (method === "DELETE") { d[name] = d[name].filter(x => x !== r); return out({ ok: true }); }
        Object.assign(r, body, { updated: now() }); return out(r);
      }
    }
    if (P === "/api/alerts") return out(d.alerts);
    if (P === "/api/alerts/seen") { d.alerts.forEach(a => a.seen = 1); return out({ ok: true }); }
    if (P === "/api/team") return [Object.assign({ last_login: now() }, ME)];
    if (P === "/api/watches") { if (method === "GET") return []; }
    if (P === "/api/ledger") return out(d.ledger || []);
    if (P === "/api/audit") return [];
    if (P === "/api/settings") return {};
    if (P === "/api/ai/status") return { up: false, error: "No server" };
    if (P === "/api/ai/extract") return Object.assign(window.CSRules.extract(body.text || ""), { note: "Read by rules in this browser. Run the server with a local model for a better first draft." });
    throw Object.assign(new Error("This needs the Claimscape server (python -m claimscape). In this page you can still import records from files."), { status: 501, needsServer: true });
  }

  const STAGES = ["draft", "searching", "review", "ready-to-file", "filed", "granted", "licensed", "dropped"];
  const LINKS = [
    { name: "Google Patents", url: "https://patents.google.com/?q={q}", about: "Search, then use Download CSV and import the file." },
    { name: "WIPO PATENTSCOPE", url: "https://patentscope.wipo.int/search/en/result.jsf?query={q}", about: "PCT and national collections. Export as CSV and import." },
    { name: "Indian Patent Office (InPASS)", url: "https://iprsearch.ipindia.gov.in/PublicSearch/", about: "Indian applications and grants." },
    { name: "Espacenet", url: "https://worldwide.espacenet.com/patent/search?q={q}", about: "Export as CSV and import." },
    { name: "Lens.org", url: "https://www.lens.org/lens/search/patent/list?q={q}", about: "Export as CSV with claims and import." },
    { name: "Google Scholar", url: "https://scholar.google.com/scholar?q={q}", about: "Papers, theses and books." }
  ];

  // rule-based reader, used in this browser when the local model is not available
  window.CSRules = {
    extract(text) {
      const VERB = "(?:[a-z]+(?:s|es)|is|has|can|may|then)";
      const clauses = sentence => {
        let s = sentence.trim().replace(/\.$/, "").replace(/^(it|this|the (?:system|device|unit|method|controller|apparatus|invention))\s+/i, "");
        const m = s.match(/^(?:an?|the)?\s*([\w\- ]{3,70}?)\s+(?:that|which|who)\s+(.*)$/i);
        if (m && m[1].split(/\s+/).length <= 8) s = m[2];
        const out = [];
        s.split(new RegExp(",\\s*(?:and\\s+)?(?=" + VERB + "\\b)|\\s+and\\s+(?=" + VERB + "\\b)|;\\s*")).forEach(p => {
          p = p.replace(/^[ ,;]+|[ ,;]+$/g, "");
          if (p.length > 90) p.split(/\s+and\s+(?=(?:an?|the)\s)/).forEach(x => { x = x.trim(); if (x) out.push(x); });
          else if (p) out.push(p);
        });
        return out.filter(x => x.length > 12).map(x => x[0].toUpperCase() + x.slice(1));
      };
      text = String(text || "").replace(/[ \t]+/g, " ").trim();
      const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean);
      let title = lines.slice(0, 8).find(l => l.length > 12 && l.length < 120 && !/\.$/.test(l));
      if (!title) {
        const first = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)[0] || "";
        const m = first.match(/^(?:an?|the)?\s*(.{6,90}?)(?:\s+(?:that|which|to|using|with|,)\b|$)/i);
        title = (m ? m[1] : first).replace(/^[ ,.]+|[ ,.]+$/g, "").split(/\s+/).slice(0, 9).join(" ");
        title = title ? title[0].toUpperCase() + title.slice(1) : "Untitled invention";
      }
      const flat = lines.filter(l => l !== title).join(" ").replace(/\s+/g, " ");
      const ab = text.replace(/\s+/g, " ").match(/\babstract\b[:.\s]*(.{200,2000}?)(?=\b(keywords|introduction|1\.?\s+introduction)\b|$)/i);
      const sents = flat.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 25 && s.length < 500);
      const summary = (ab ? ab[1] : flat).split(/(?<=[.!?])\s+/).slice(0, 3).join(" ").slice(0, 700);
      const cue = /\b(we (propose|present|introduce|show|develop)|our (method|scheme|protocol|system|approach)|comprising|configured to|characteri[sz]ed|novel|the (method|system|device|apparatus) (comprises|includes|uses)|is used to|wherein|consists of|contribution)\b/i;
      const seen = new Set(), feats = [];
      const add = f => { const k = f.slice(0, 50).toLowerCase(); if (!seen.has(k) && feats.length < 8) { seen.add(k); feats.push(f.slice(0, 300)); } };
      const cued = sents.filter(s => cue.test(s));
      if (cued.length >= 3) cued.forEach(s => add(s.replace(/^(we|our|in this (paper|work),?)\s+/i, "")));
      for (const s of sents) { if (feats.length >= 8) break; clauses(s).forEach(add); }
      return { title: title.slice(0, 160), summary, features: feats, type: "product", detectability: "partial", by: "rules" };
    }
  };

  window.CSAPI = {
    async init() {
      // a static copy (for example on GitHub Pages) sets window.CS_STATIC and never looks for a server
      if (window.CS_STATIC) { mode = "demo"; return demo("GET", "/api/status"); }
      try {
        const r = await fetch("/api/status", { credentials: "same-origin" });
        if (!r.ok) throw new Error();
        const j = await r.json();
        if (!j.server) throw new Error();
        mode = "server"; return j;
      } catch (e) { mode = "demo"; return demo("GET", "/api/status"); }
    },
    get mode() { return mode; },
    call(method, path, body) { return mode === "server" ? server(method, path, body) : demo(method, path, body); },
    get(path) { return this.call("GET", path); },
    post(path, body) { return this.call("POST", path, body || {}); },
    put(path, body) { return this.call("PUT", path, body); },
    patch(path, body) { return this.call("PATCH", path, body); },
    del(path) { return this.call("DELETE", path); },
    resetDemo() { localStorage.removeItem(DKEY); }
  };
})();
