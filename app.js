/* Claimscape dashboard. Draws every view from engine.js results. */
{
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtD = d => d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "–";
  const fmtM = d => d ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "–";
  const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
  const crore = n => n >= 100 ? `₹${Math.round(n).toLocaleString("en-IN")} crore` : n >= 1 ? `₹${n.toFixed(1)} crore` : `₹${Math.round(n * 100)} lakh`;
  const TIER = {
    critical: ["!", "Likely blocks"], serious: ["!", "Could block"], warning: ["?", "Close call"], watch: ["…", "Watch"],
    elsewhere: ["–", "Outside markets"], clear: ["✓", "Clear"], free: ["✓", "Free to use"]
  };
  const tierHtml = t => `<span class="tier ${t}"><i aria-hidden="true">${TIER[t][0]}</i>${TIER[t][1]}</span>`;
  const MARKETS = ["IN", "US", "EP", "CN", "JP", "KR", "GB", "BR"];

  // ---------- state ----------
  let state, A, ADV, server = null, history = [];
  const clone = o => JSON.parse(JSON.stringify(o));
  // the shell opens a case with CaseView.open(); edits go back through hooks.onChange
  let hooks = { onChange: null, caseId: null, canEdit: true };
  const jump = id => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };
  function save() { if (hooks.onChange) hooks.onChange(state); }
  function commit(mutate) {
    history.push(JSON.stringify(state));
    if (history.length > 40) history.shift();
    mutate(state);
    $("btnUndo").disabled = false;
    run();
    save();
  }
  $("btnUndo").addEventListener("click", () => {
    if (!history.length) return;
    state = JSON.parse(history.pop());
    $("btnUndo").disabled = !history.length;
    run();
    save();
  });

  // ---------- run ----------
  function run() {
    state.overrides = state.overrides || { disclose: {}, read: {}, notes: {} };
    A = CS.analyze({ invention: state.invention, patents: state.patents, lexicon: state.lexicon, overrides: state.overrides, ignoreOwn: !!state.ignoreOwn });
    ADV = CS.advise(A);
    drawHeader();
    drawVerdict();
    setupYears();
    drawTerrain();
    drawDNA();
    drawFTO();
    drawHorizon();
    drawProtect();
    drawValue();
    drawDocket();
    drawSources();
  }

  // ---------- header and verdict ----------
  function drawHeader() {
    $("caseTitle").textContent = state.invention.title;
    $("caseSel").hidden = true;
    $("caseTitle").hidden = false;
    const own = A.own[0];
    $("ownBox").hidden = !own;
    $("keyPaper").hidden = !state.patents.some(p => p.status === "literature");
    if (own) {
      $("tgOwn").checked = !state.ignoreOwn;
      const us = fmtD(CS.addMonths(own.filedD, 12));
      $("ownWhy").textContent = state.ignoreOwn
        ? `Set aside: this is the US view, where the 12-month grace period covers your own paper until ${us}. India and Europe give no such grace.`
        : `Counted: this is the India and Europe view, where your paper (${fmtD(own.filedD)}) is prior art like any other. Untick it for the US view.`;
    }
    const b = $("dataBadge");
    b.textContent = state.sample ? "Sample records, invented for the demo" : `${state.patents.length} records · ${state.sourceLabel || "imported"}`;
    b.className = "badge" + (state.sample ? " sample" : "");
    $("btnSearch").hidden = !(server && server.sources && server.sources.some(s => s.ready)) || !hooks.canEdit;
    $("btnAiClaims").hidden = !(server && server.ai);
  }

  function featList(ids) { return ids.length ? ids.join(", ") : "none"; }

  function drawVerdict() {
    const top = A.blockers[0];
    const mk = A.inv.markets.join(", ");
    let head;
    if (top) {
      const els = top.elements.filter(e => e.by && e.g >= 1).map(e => e.by);
      const where = top.inMarket.length > 1 ? top.inMarket.slice(0, -1).join(", ") + " and " + top.inMarket.slice(-1) : top.inMarket[0];
      head = `${top.id}, held by ${top.assignee}, ${top.fto === "warning" ? "comes close to" : "fences"} ${els.length ? "your " + featList([...new Set(els)].sort()) : "this ground"} in ${where} until ${top.expiry.getFullYear()}`;
    } else if (A.watch.length) {
      head = `No granted patent blocks you in ${mk}, but ${A.watch.length} pending application${A.watch.length > 1 ? "s" : ""} could`;
    } else head = `Open ground: no live patent in ${mk} reads on this design`;
    $("headline").textContent = head;
    const core = A.core.map(f => f.id), sim = A.feats.filter(f => f.grade === 1).map(f => f.id);
    $("subline").textContent = core.length
      ? `${featList(core)} ${core.length > 1 ? "have" : "has"} no close prior record, so the claim should be built on ${core.length > 1 ? "them" : "it"}.`
      : `Every feature has a near neighbour on record; the case for a patent rests on the combination${sim.length ? ` and on how ${featList(sim)} differ${sim.length > 1 ? "" : "s"}` : ""}.`;

    $("idx").textContent = A.index;
    const word = A.index >= 70 ? "Strong case" : A.index >= 45 ? "Arguable case" : "Weak case";
    $("idxWhy").textContent = `${word}. The closest single record (${A.single ? A.single.id : "none"}) covers ${A.single ? Math.round(A.single.cover * 100) : 0}% of your features; the best pair covers ${A.pair ? Math.round(A.pair.cover * 100) : 0}%.`;
    if (!A.pats.length) {
      // nothing has been checked yet: never present an empty landscape as a strong case
      $("headline").textContent = "No prior art loaded yet";
      $("subline").textContent = hooks.canEdit === false ? "Ask an editor to search or import records for this case." : "Search the databases or import records in the Sources section; until then nothing has been checked.";
      $("idx").textContent = "–";
      $("idxWhy").textContent = "Not scored: no records to compare against.";
    }

    const hard = A.blockers.filter(p => p.fto !== "warning").length;
    const rows = [
      ["Freedom to operate", A.blockers.length ? `${tierHtml(A.blockers[0].fto)} <span>${hard} serious, ${A.blockers.length - hard} close call${A.blockers.length - hard === 1 ? "" : "s"} in ${esc(mk)}</span>` : `${tierHtml("clear")} <span>in ${esc(mk)}</span>`],
      ["Pending threats", A.watch.length ? `${A.watch.length} <span>${esc(A.watch.map(p => p.id).join(", "))}</span>` : "None"],
      ["Clear date", A.clearSky ? `${fmtM(A.clearSky)} <span>when the last serious blocker ends</span>` : "Now <span>nothing serious stands in the way</span>"],
      ["Closest record", A.single ? `${esc(A.single.id)} <span>${esc(A.single.assignee)}, ${Math.round(A.single.cover * 100)}% of features</span>` : "–"],
      ["Records mapped", `${A.pats.length} <span>${A.pats.filter(p => p.alive).length} alive, ${A.pats.filter(p => !p.alive && p.life !== "paper").length} expired or lapsed${A.pats.some(p => p.life === "paper") ? `, ${A.pats.filter(p => p.life === "paper").length} paper` : ""}</span>`]
    ];
    if (!A.pats.length) rows.splice(0, 3, ["Freedom to operate", "Not checked <span>no records yet</span>"]);
    $("readouts").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    $("featStrip").innerHTML = A.feats.map(f => `<div class="fs${f.grade === 0 ? " core" : ""}" title="${esc(f.text)}"><b>${f.id}</b><div class="bar"><b style="width:${A.pats.length ? Math.round(f.novel * 100) : 0}%"></b></div><em>${A.pats.length ? Math.round(f.novel * 100) : "–"}</em></div>`).join("");
  }

  // ---------- terrain ----------
  const cv = $("terrain"), ctx = cv.getContext("2d");
  let hits = [], yearCut = null, maxField = 1, hover = null;
  const N = 96;
  function cssv(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888"; }
  function resolve(name) {
    // light-dark() needs resolving through a real element
    const el = document.createElement("i");
    el.style.color = `var(${name})`;
    document.body.appendChild(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  }
  function setupYears() {
    const yrs = A.pats.map(p => p.filedD && p.filedD.getFullYear()).filter(Boolean);
    const now = A.today.getFullYear();
    const r = $("year");
    r.min = Math.min(...yrs, now - 1);
    r.max = now;
    if (!yearCut) r.value = now;
    $("yearOut").textContent = r.value;
    const g = CS.field(A.pats, N, null);
    maxField = Math.max(...g, 0.001);
  }
  function drawTerrain() {
    if (!A || !cv.clientWidth) return;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!W) return;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pad = 18, X = x => pad + x * (W - 2 * pad), Y = y => pad + y * (H - 2 * pad);
    const g = CS.field(A.pats, N, yearCut);
    const ramp = ["--t0", "--t1", "--t2", "--t3", "--t4", "--t5", "--t6"].map(resolve);
    const levels = [0.06, 0.14, 0.25, 0.38, 0.54, 0.72];
    // filled bands, drawn into a small bitmap and scaled up smoothly
    const off = document.createElement("canvas");
    off.width = N; off.height = N;
    const oc = off.getContext("2d"), img = oc.createImageData(N, N);
    const rgb = ramp.map(c => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return m; });
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = g[j * N + i] / maxField;
      let b = 0; while (b < levels.length && v > levels[b]) b++;
      const c = rgb[b], o = (j * N + i) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    oc.putImageData(img, 0, 0);
    ctx.fillStyle = ramp[0];
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, X(0), Y(0), W - 2 * pad, H - 2 * pad);
    // contour lines
    const ink = resolve("--contour");
    ctx.strokeStyle = ink;
    levels.forEach((lv, k) => {
      ctx.globalAlpha = 0.25 + k * 0.1;
      ctx.lineWidth = k % 2 ? 1.4 : 0.8;
      ctx.beginPath();
      for (const s of CS.contour(g, N, lv * maxField)) { ctx.moveTo(X(s[0]), Y(s[1])); ctx.lineTo(X(s[2]), Y(s[3])); }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    placedLabels = [[Y0(A.you, X, Y)[0] - 50, Y0(A.you, X, Y)[1] + 14, Y0(A.you, X, Y)[0] + 50, Y0(A.you, X, Y)[1] + 38]];
    // open ground near you: the lowest cell within reach
    let best = null;
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
      const x = i / (N - 1), y = j / (N - 1), d = Math.hypot(x - A.you.x, y - A.you.y);
      if (d < 0.09 || d > 0.3) continue;
      const v = g[j * N + i];
      if (!best || v < best.v) best = { x, y, v };
    }
    const inkC = resolve("--ink"), muteC = resolve("--mute"), bgC = resolve("--bg");
    if (best) {
      ctx.setLineDash([4, 4]); ctx.strokeStyle = inkC; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(X(best.x), Y(best.y), 26, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      label("Open ground", X(best.x), Y(best.y) + 40, inkC, bgC, 12, true);
    }

    // records
    hits = [];
    const show = p => (!yearCut || !p.filedD || p.filedD.getFullYear() <= yearCut) && ($("tgDead").checked || p.alive || p.life === "paper");
    const col = { critical: resolve("--crit"), serious: resolve("--seri"), warning: resolve("--warn") };
    const sorted = [...A.pats].filter(show).sort((a, b) => (a.alive - b.alive) || a.near - b.near);
    for (const p of sorted) {
      const x = X(p.x), y = Y(p.y), r = 4 + p.strength * 1.4;
      const deadNow = !p.alive || (yearCut && p.expiry && p.expiry.getFullYear() <= yearCut);
      ctx.lineWidth = 2;
      if (p.life === "paper") {
        ctx.fillStyle = resolve("--slate"); ctx.strokeStyle = bgC;
        ctx.beginPath(); ctx.moveTo(x, y - r - 2); ctx.lineTo(x + r + 2, y); ctx.lineTo(x, y + r + 2); ctx.lineTo(x - r - 2, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (deadNow) {
        ctx.strokeStyle = muteC; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
      } else if (p.life === "pending") {
        ctx.setLineDash([3, 2]); ctx.strokeStyle = col[p.readTier] && p.inMarket.length ? col[p.readTier] : inkC;
        ctx.fillStyle = bgC; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = col[p.fto] || inkC; ctx.strokeStyle = bgC;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      }
      hits.push({ p, x, y, r: Math.max(r, 12) });
    }
    if ($("tgLabels").checked) {
      const imp = p => A.blockers.includes(p) ? 3 + p.read : p === A.single ? 2.5 : A.watch.includes(p) ? 1 + p.read : 0;
      const lab = sorted.filter(p => imp(p) > 0).sort((x, y) => imp(y) - imp(x)).slice(0, 10);
      for (const p of lab) label(p.id, X(p.x), Y(p.y) - 6 - (4 + p.strength * 1.4), inkC, bgC, 12, false, true);
    }
    // owners
    if ($("tgPlayers").checked) {
      for (const pl of A.players) {
        const ps = A.pats.filter(p => pl.ids.includes(p.id));
        const cx = ps.reduce((s, p) => s + X(p.x), 0) / ps.length, cy = ps.reduce((s, p) => s + Y(p.y), 0) / ps.length;
        label(pl.name, cx, cy + 22, inkC, bgC, 13, true, true);
      }
    }
    // you
    const ux = X(A.you.x), uy = Y(A.you.y), slab = cssv("--slab");
    for (let k = 3; k >= 1; k--) { ctx.strokeStyle = inkC; ctx.globalAlpha = 0.18 * k; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ux, uy, 10 + k * 9, 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = slab; ctx.strokeStyle = "#101418"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ux, uy, 9, 0, 7); ctx.fill(); ctx.stroke();
    label("Your invention", ux, uy + 30, "#101418", slab, 13, true);
    hits.push({ you: true, x: ux, y: uy, r: 14 });
    if (hover && hover.p) {
      ctx.strokeStyle = inkC; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hover.x, hover.y, hover.r * 0.9 + 4, 0, 7); ctx.stroke();
    }
  }
  let placedLabels = [];
  const Y0 = (you, X, Y) => [X(you.x), Y(you.y)];
  function label(t, x, y, fg, bg, size, bold, optional) {
    ctx.font = `${bold ? 700 : 600} ${size}px Manrope, system-ui, sans-serif`;
    const w = ctx.measureText(t).width;
    const W = cv.clientWidth;
    x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x));
    const box = [x - w / 2 - 4, y - size + 1, x + w / 2 + 4, y + 6];
    if (optional && placedLabels.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) {
      // try below the point instead
      const dy = size + 14;
      const box2 = [box[0], box[1] + dy, box[2], box[3] + dy];
      if (placedLabels.some(b => box2[0] < b[2] && box2[2] > b[0] && box2[1] < b[3] && box2[3] > b[1])) return;
      y += dy; box[1] += dy; box[3] += dy;
    }
    placedLabels.push(box);
    ctx.fillStyle = bg; ctx.globalAlpha = 0.9;
    ctx.fillRect(x - w / 2 - 4, y - size + 1, w + 8, size + 5);
    ctx.globalAlpha = 1; ctx.fillStyle = fg; ctx.textAlign = "center";
    ctx.fillText(t, x, y);
  }
  function hitAt(ev) {
    const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    let best = null, bd = Infinity;
    for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h; } }
    return { h: best, x, y };
  }
  cv.addEventListener("pointermove", ev => {
    const { h, x, y } = hitAt(ev), tip = $("tip");
    if (h !== hover) { hover = h; drawTerrain(); }
    if (!h) { tip.hidden = true; return; }
    tip.hidden = false;
    if (h.you) tip.innerHTML = `<b>${esc(A.inv.title)}</b><span class="m">${A.feats.length} features · index ${A.index}</span>`;
    else {
      const p = h.p;
      tip.innerHTML = `<b>${esc(p.id)} · ${esc(p.title)}</b><span class="m">${esc(p.assignee)} · filed ${esc(p.filed || "?")} · ${esc(p.jur.join(", "))}</span><br>${tierHtml(p.fto)} <span class="m">· discloses ${Math.round(p.cover * 100)}% of your features</span>`;
    }
    const W = cv.clientWidth;
    tip.style.left = Math.min(x + 14, W - 300) + "px";
    tip.style.top = (y + 14) + "px";
  });
  cv.addEventListener("pointerleave", () => { $("tip").hidden = true; hover = null; drawTerrain(); });
  cv.addEventListener("click", ev => { const { h } = hitAt(ev); if (h && h.p) openPatent(h.p.id); });
  $("year").addEventListener("input", e => {
    const v = +e.target.value;
    yearCut = v >= A.today.getFullYear() ? null : v;
    $("yearOut").textContent = v;
    drawTerrain();
  });
  let timer = null;
  $("btnPlay").addEventListener("click", () => {
    const r = $("year");
    if (timer) { clearInterval(timer); timer = null; $("btnPlay").textContent = "Play"; return; }
    if (+r.value >= +r.max) r.value = r.min;
    $("btnPlay").textContent = "Pause";
    timer = setInterval(() => {
      r.value = +r.value + 1;
      r.dispatchEvent(new Event("input"));
      if (+r.value >= +r.max) { clearInterval(timer); timer = null; $("btnPlay").textContent = "Play"; }
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 10 : 450);
  });
  ["tgPlayers", "tgDead", "tgLabels"].forEach(id => $(id).addEventListener("change", drawTerrain));
  const terrainObserver = new ResizeObserver(() => drawTerrain());
  terrainObserver.observe(cv);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => state && run());
  const themeObserver = new MutationObserver(() => state && run());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // ---------- patent drawer ----------
  function openPatent(id) {
    const p = A.pats.find(x => x.id === id);
    if (!p) return;
    const note = A.ov.notes[p.id] || Object.entries(A.ov.notes).filter(([k]) => k.startsWith(p.id + "|")).map(([, v]) => v).join(" ");
    $("patentBody").innerHTML = `
      <h2>${esc(p.id)}</h2>
      <p><b>${esc(p.title)}</b></p>
      <p class="note">${esc(p.assignee)} · ${p.life === "paper" ? `published ${esc(p.filed || "?")} · ${esc(p.source || "literature")}` : `filed ${esc(p.filed || "?")} · ends about ${fmtD(p.expiry)}`} · ${esc(p.life)} · ${esc(p.jur.join(", "))}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">source</a>` : ""}</p>
      <p>${tierHtml(p.fto)}</p>
      <p class="pAbs">${esc(p.abstract || "")}</p>
      ${note ? `<p><b>Review note:</b> ${esc(note)}</p>` : ""}
      <h3>Claim 1, element by element</h3>
      <div class="pEls">${p.elements.map((e, k) => `<div class="pEl"><b>e${k + 1}</b><span>${esc(e.text)}<br><span class="note">${e.g === 2 ? "In your product" : e.g === 1 ? "Similar in your product" : "Not in your product"}${e.near ? " · closest feature " + e.near : ""}${e.manual ? " · your review" : ""}</span></span><em>${Math.round(e.s * 100)}%</em><div class="bar"><b style="width:${Math.round(Math.min(1, e.s) * 100)}%"></b></div></div>`).join("") || "<p class='note'>No claim text in this record.</p>"}</div>
      <h3>Which of your features it discloses</h3>
      <div class="pEls">${A.feats.map((f, i) => `<div class="pEl"><b>${f.id}</b><span>${esc(f.text)}</span><em>${Math.round(p.disclose[i] * 100)}%</em><div class="bar"><b style="width:${Math.round(Math.min(1, p.disclose[i]) * 100)}%"></b></div></div>`).join("")}</div>
      <div class="pActs">
        ${server && server.ai ? `<button class="ghost small" id="pExplain">Explain this with the local model</button>` : ""}
        ${hooks.canEdit && p.status === "literature" ? `<button class="ghost small" id="pOwn">${p.own ? "Not our own disclosure" : "This is our own disclosure"}</button>` : ""}
        ${hooks.canEdit ? `<button class="ghost small danger" id="pDrop">Remove from this case</button>` : ""}
      </div>
      <div id="pAi" class="aiOut" hidden></div>
      <div id="pCmts"></div>`;
    const id0 = p.id;
    $("pExplain")?.addEventListener("click", async e => {
      e.target.disabled = true; e.target.textContent = "Reading…"; $("pAi").hidden = false; $("pAi").textContent = "The local model is reading the claim…";
      try {
        const rec = state.patents.find(x => x.id === id0);
        const j = await api("/api/ai/explain", { invention: state.invention, record: rec, verdict: TIER[p.fto][1] });
        $("pAi").textContent = j.text;
      } catch (err) { $("pAi").textContent = err.message; }
      e.target.remove();
    });
    $("pOwn")?.addEventListener("click", () => { $("dlgPatent").close(); commit(s => { const r = s.patents.find(x => x.id === id0); r.own = !r.own; if (r.own) s.ignoreOwn = false; }); });
    $("pDrop")?.addEventListener("click", () => { $("dlgPatent").close(); commit(s => { s.patents = s.patents.filter(x => x.id !== id0); }); });
    if (hooks.onPatent) hooks.onPatent(p, $("pCmts"));
    $("dlgPatent").showModal();
  }

  // ---------- claim DNA ----------
  function drawDNA() {
    const cols = [...A.pats].sort((a, b) => (b.cover + b.near * 0.5) - (a.cover + a.near * 0.5)).slice(0, 10);
    const g = $("dnaGrid");
    g.style.gridTemplateColumns = `minmax(220px,2.4fr) repeat(${cols.length}, minmax(46px,1fr)) minmax(110px,1.2fr)`;
    let h = `<div></div>` + cols.map(p => `<div class="ch${p.alive ? "" : " dead"}" data-p="${esc(p.id)}" title="${esc(p.title)}">${/^[A-Z]{2}\d/.test(p.id) ? esc(p.id.slice(0, 2)) + "<br>" + esc(p.id.slice(2)) : esc(p.id)}<small>${esc(p.life)}</small></div>`).join("") + `<div class="ch" style="text-align:left;padding-left:12px">Novelty</div>`;
    A.feats.forEach((f, i) => {
      h += `<div class="rh"><b>${f.id}</b>${esc(f.text)}</div>`;
      h += cols.map(p => {
        const s = p.disclose[i], gr = s >= CS.PRESENT ? 2 : s >= CS.PARTIAL ? 1 : 0, man = (p.id + "|" + f.id) in A.ov.disclose;
        return `<div class="cell"><button class="bead g${gr}${man ? " man" : ""}" data-k="${esc(p.id)}|${f.id}" data-g="${gr}" aria-label="${esc(p.id)} and ${f.id}: ${["absent", "similar", "disclosed"][gr]}${man ? ", your review" : ""}. Click to change." title="${Math.round(s * 100)}% · click to change"></button></div>`;
      }).join("");
      h += `<div class="nov${f.grade === 0 ? " core" : ""}"><div class="bar"><b style="width:${Math.round(f.novel * 100)}%"></b></div>${Math.round(f.novel * 100)}</div>`;
    });
    g.innerHTML = h;
    const sp = A.single, pr = A.pair;
    $("dnaTitle").textContent = A.core.length ? `${featList(A.core.map(f => f.id))} ${A.core.length > 1 ? "are" : "is"} new to the record` : "Each feature has a neighbour; the combination is the invention";
    $("dnaNote").textContent = `Closest single record: ${sp ? `${sp.id}, ${Math.round(sp.cover * 100)}% of features` : "none"}. Best pair: ${pr ? `${pr.a} with ${pr.b}, ${Math.round(pr.cover * 100)}%` : "none"}. ${Object.keys(A.ov.disclose).length} match${Object.keys(A.ov.disclose).length === 1 ? "" : "es"} set by review.`;
  }
  $("dnaGrid").addEventListener("click", e => {
    const b = e.target.closest("button.bead");
    if (b) {
      const k = b.dataset.k, next = (+b.dataset.g + 2) % 3; // disclosed -> similar -> absent -> disclosed
      commit(s => { s.overrides.disclose[k] = next; });
      return;
    }
    const c = e.target.closest(".ch[data-p]");
    if (c) openPatent(c.dataset.p);
  });

  // ---------- FTO ----------
  function drawFTO() {
    const groups = [
      ["Live in your markets", A.blockers],
      ["Pending in your markets", A.watch],
      ["Close, but only outside your markets", A.pats.filter(p => p.fto === "elsewhere")],
      ["Expired or lapsed, and close: free to use", A.pats.filter(p => !p.alive && p.life !== "paper" && p.readTier !== "clear")]
    ];
    const row = p => {
      const n = p.elements.length;
      return `<div class="ftoRow">
        <div>${tierHtml(p.fto)}</div>
        <div><h4>${esc(p.id)} · ${esc(p.title)}</h4><div class="m">${esc(p.assignee)} · filed ${esc(p.filed || "?")}</div>
          <div class="chips">${p.jur.map(j => `<span class="chip${A.inv.markets.includes(j) ? " on" : ""}">${esc(j)}</span>`).join("")}</div></div>
        <div><div class="els">${p.elements.map((e, k) => `<button class="g${e.g}${e.manual ? " man" : ""}" data-k="${esc(p.id)}|${k}" data-g="${e.g}" title="e${k + 1}: ${esc(e.text)} (${Math.round(e.s * 100)}%) · click to change" aria-label="Element ${k + 1} of ${esc(p.id)}: ${["absent", "similar", "present"][e.g]}"></button>`).join("")}</div>
          <div class="elsCap">${p.elements.filter(e => e.g === 2).length} of ${n} elements present, ${p.elements.filter(e => e.g === 1).length} similar</div></div>
        <div class="exp">${p.life === "paper" ? "Published<br><b>" + fmtM(p.filedD) + "</b>" : p.alive ? "Ends about<br><b>" + fmtM(p.expiry) + "</b>" : "Ended<br><b>" + esc(p.life) + "</b>"}</div>
        ${p.escape ? `<details><summary>Ways round it</summary><ol>${p.escape.moves.map(m => `<li>${esc(m)}</li>`).join("")}</ol></details>` : ""}
        ${A.ov.notes[p.id] ? `<p class="m" style="grid-column:1/-1">Review note: ${esc(A.ov.notes[p.id])}</p>` : ""}
      </div>`;
    };
    $("ftoList").innerHTML = groups.filter(([, ps]) => ps.length).map(([t, ps]) => `<div class="ftoGroup">${t}</div>` + ps.map(row).join("")).join("")
      || `<p>No live patent or pending application on this map reads on your product in ${esc(A.inv.markets.join(", "))}.</p>`;
    const n = A.blockers.length;
    $("ftoTitle").textContent = n ? `${n} live patent${n > 1 ? "s" : ""} in your markets need${n > 1 ? "" : "s"} a closer look` : "No live patent in your markets reads on your product";
  }
  $("ftoList").addEventListener("click", e => {
    const b = e.target.closest(".els button");
    if (!b) return;
    const [id, k] = b.dataset.k.split("|"), next = (+b.dataset.g + 2) % 3;
    commit(s => { s.overrides.read[id + "|" + k] = next; });
  });

  // ---------- horizon ----------
  function drawHorizon() {
    const t0 = A.today, span = 22, t1 = new Date(t0.getFullYear() + span, t0.getMonth(), t0.getDate());
    const pct = d => Math.max(0, Math.min(100, (d - t0) / (t1 - t0) * 100));
    const rows = [...A.blockers, ...A.watch, ...A.pats.filter(p => p.fto === "elsewhere")];
    const mine = CS.addMonths(t0, 240);
    let h = `<div class="horRow"><div class="lab"><b>Your patent, if filed today</b><span>20 years to ${fmtM(mine)}</span></div><div class="track"><div class="b mine" style="left:0;width:${pct(mine)}%"></div></div></div>`;
    h += rows.map(p => `<div class="horRow"><div class="lab"><b>${esc(p.id)} · ${esc(p.assignee)}</b><span>${TIER[p.fto][1]}${p.fto === "elsewhere" ? " (" + esc(p.jur.join(", ")) + ")" : ""}</span></div><div class="track"><div class="b ${p.fto}" style="left:0;width:${pct(p.expiry)}%"></div><span class="end" style="left:${pct(p.expiry)}%">${p.expiry.getFullYear()}</span></div></div>`).join("");
    const ticks = [];
    for (let y = t0.getFullYear() + 1; y <= t1.getFullYear(); y += 2) ticks.push(`<span style="left:${pct(new Date(y, 0, 1))}%">${y}</span>`);
    const cl = A.clearSky ? `<div class="horLine" style="left:calc(var(--lab) + (100% - var(--lab)) * ${pct(A.clearSky) / 100})"><em>Clear ${A.clearSky.getFullYear()}</em></div>` : "";
    $("horChart").innerHTML = `<div class="horGrid" style="padding-top:24px">${cl}${h}</div><div class="horAxis">${ticks.join("")}</div>`;
    if (A.clearSky) {
      const overlap = Math.max(0, (A.clearSky - t0) / (mine - t0));
      $("horTitle").textContent = `The way is clear from ${fmtM(A.clearSky)}, ${Math.round(overlap * 100)}% into your own term`;
    } else $("horTitle").textContent = "Nothing serious stands between you and launch";
  }

  // ---------- protect ----------
  function drawProtect() {
    const inv = A.inv;
    $("qType").value = inv.type; $("qDet").value = inv.detectability; $("qEnt").value = inv.entity;
    $("qMkts").innerHTML = MARKETS.map(m => `<label><input type="checkbox" value="${m}"${inv.markets.includes(m) ? " checked" : ""}>${m}</label>`).join("");
    $("fitBars").innerHTML = ADV.opts.map(o => `<details><summary><span>${esc(o.name)}</span><span class="bar"><b style="width:${o.fit}%"></b></span><em>${o.fit}</em></summary><ul>${o.why.map(w => `<li>${esc(w)}</li>`).join("")}<li>Indicative cost: ${o.cost ? inr(o.cost) : "nil"}</li></ul></details>`).join("");
    $("proTitle").textContent = `${ADV.opts[0].name} fits best, ${ADV.opts[1].name.toLowerCase()} alongside`;
    const g = ADV.grace;
    $("graceBox").hidden = !g;
    if (g) $("graceBox").innerHTML = `<h3>Your own paper is prior art against you</h3>
      <p>${g.daysLeft > 0 ? `<span class="days">${g.daysLeft} days</span> left in the US grace period (to ${fmtD(g.usBy)}). Filing an Indian provisional now fixes a date the later US application can claim.` : `The US grace period ended on ${fmtD(g.usBy)}.`}</p>
      <ul>${g.notes.filter((n, i) => i !== 1).map(n => `<li>${esc(n)}</li>`).join("")}</ul>`;
    drawMetro();
    const c = CS.draftClaim(A);
    $("claimText").textContent = c.text;
    $("claimNotes").innerHTML = c.notes.map(n => `<li>${esc(n)}</li>`).join("");
    const total = ADV.route.reduce((s, r) => s + (r.cost || 0), 0);
    const bud = inv.budget || 0;
    $("routeCost").textContent = `Route total about ${inr(total)} over ${Math.round((ADV.route[ADV.route.length - 1].at - A.today) / (30.4 * 864e5))} months${bud ? `, against a budget of ${inr(bud)}${total > bud ? ": over budget, so drop a market or delay national phase" : ""}` : ""}. Official fees are indicative; check the current schedules.`;
  }
  function drawMetro() {
    const rails = [["patent", "Patent", "var(--ink)"], ["secret", "Secrecy", "var(--slate)"], ["brand", "Brand", "var(--seri)"]];
    const R = ADV.route, idx = k => R.map((r, i) => r.line === k ? i : -1).filter(i => i >= 0);
    const span = Object.fromEntries(rails.map(([k]) => { const ii = idx(k); return [k, [ii[0], ii[ii.length - 1]]]; }));
    let h = `<div></div>` + rails.map(([, n, c]) => `<div class="mh" style="--c:${c}">${n}</div>`).join("") + `<div></div>`;
    R.forEach((r, i) => {
      h += `<div class="md" role="listitem">${fmtM(r.at)}</div>`;
      h += rails.map(([k, , c]) => {
        const [a, b] = span[k], on = a !== undefined && i >= a && i <= b;
        return `<div class="rail${on ? " on" : ""}${i === a ? " first" : ""}${i === b ? " last" : ""}" style="--c:${c}">${r.line === k ? "<i></i>" : ""}</div>`;
      }).join("");
      h += `<div class="mt"><b>${esc(r.label)}${r.cost ? `<em>${inr(r.cost)}</em>` : ""}</b><span>${esc(r.detail)}</span></div>`;
    });
    $("metro").innerHTML = h;
  }
  ["qType", "qDet", "qEnt"].forEach(id => $(id).addEventListener("change", e => {
    const key = { qType: "type", qDet: "detectability", qEnt: "entity" }[id];
    commit(s => { s.invention[key] = e.target.value; });
  }));
  $("qMkts").addEventListener("change", () => {
    const m = [...$("qMkts").querySelectorAll("input:checked")].map(i => i.value);
    if (!m.length) return;
    commit(s => { s.invention.markets = m; });
  });
  $("btnCopyClaim").addEventListener("click", () => copy($("claimText").textContent));

  // ---------- value ----------
  const VK = ["base", "growth", "royalty", "share", "discount", "years"];
  function drawValue() {
    const v = A.inv.value || (A.inv.value = { base: 1000, growth: 10, royalty: 3, share: 10, discount: 14, years: 12 });
    VK.forEach(k => { const el = $("v" + k[0].toUpperCase() + k.slice(1)); el.value = v[k]; });
    drawValueOut();
    drawOrbit();
    drawPlays();
  }
  function drawValueOut() {
    const v = A.inv.value;
    VK.forEach(k => { $("o" + k[0].toUpperCase() + k.slice(1)).textContent = k === "base" ? v.base.toLocaleString("en-IN") : v[k]; });
    const r = CS.value(A, v);
    $("npv").textContent = crore(r.risked);
    $("npvSub").textContent = `Present value of royalties, weighted by a ${Math.round(r.pGrant * 100)}% chance of grant. Unweighted: ${crore(r.npv)} over ${r.yearsN} years.`;
    const max = Math.max(...r.rows.map(x => x.roy), 1e-9);
    $("valBars").innerHTML = r.rows.map(x => `<div style="height:${x.roy / max * 100}%" title="Year ${x.t}: royalty ${crore(x.roy)}, worth ${crore(x.pv)} today"></div>`).join("");
    $("valLast").textContent = "Year " + r.yearsN;
    $("valTitle").textContent = `Licensing could be worth about ${crore(r.risked)} today`;
  }
  $("valForm").addEventListener("submit", e => e.preventDefault());
  $("valForm").addEventListener("input", e => {
    const k = VK.find(k => e.target.id === "v" + k[0].toUpperCase() + k.slice(1));
    if (!k) return;
    state.invention.value[k] = +e.target.value;
    A.inv.value = state.invention.value;
    save();
    drawValueOut();
  });
  function drawOrbit() {
    const svg = $("orbit"), W = 560, H = 460, cx = W / 2, cy = H / 2;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const n = A.players.length;
    // order owners round the circle by where their filings sit on the map, then spread them evenly
    const withAng = A.players.map(pl => {
      const ps = A.pats.filter(p => pl.ids.includes(p.id));
      const mx = ps.reduce((a, p) => a + p.x, 0) / ps.length - A.you.x, my = ps.reduce((a, p) => a + p.y, 0) / ps.length - A.you.y;
      return { pl, ang: Math.atan2(my, mx) };
    }).sort((a, b) => a.ang - b.ang);
    const start = withAng.length ? withAng[0].ang : 0;
    const rank = [...A.players].sort((a, b) => b.near - a.near).map(p => p.name);
    let s = [70, 130, 190].map(r => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--line)" stroke-dasharray="3 4"/>`).join("");
    s += `<text x="${cx}" y="${cy - 196}" font-size="12" text-anchor="middle" fill="var(--mute)">further from your ground</text>`;
    const roleCol = { "Blocker": "var(--crit)", "Close call": "var(--warn)", "Racing you": "var(--seri)", "Licensee prospect": "var(--slate)", "Neighbour": "var(--mute)", "Fading": "var(--line)" };
    const pos = withAng.map(({ pl }, i) => {
      const ang = start + i * 2 * Math.PI / n, r = 58 + rank.indexOf(pl.name) / Math.max(1, n - 1) * 132;
      return { pl, ang, x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, sz: 6 + Math.sqrt(pl.n) * 3.5 };
    });
    const boxes = pos.map(q => [q.x - q.sz, q.y - q.sz, q.x + q.sz, q.y + q.sz]).concat([[cx - 14, cy - 14, cx + 14, cy + 34]]);
    pos.forEach(({ pl, ang, x, y, sz }) => {
      const c = Math.cos(ang), right = c >= -0.2, lx = x + (right ? sz + 6 : -sz - 6);
      // keep owner labels from overlapping: nudge down until clear
      const wl = Math.max(pl.name.length, 22) * 7;
      let ly = y;
      const hit = yy => boxes.some(b => (right ? lx : lx - wl) < b[2] && (right ? lx + wl : lx) > b[0] && yy - 14 < b[3] && yy + 18 > b[1]);
      for (let k = 0; k < 6 && hit(ly); k++) ly += 16;
      boxes.push([right ? lx : lx - wl, ly - 14, right ? lx + wl : lx, ly + 18]);
      s += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/>`;
      s += `<g><title>${esc(pl.name)}: ${pl.n} records, ${pl.live} alive, latest filing ${pl.last}. ${pl.role}.</title>
        <circle cx="${x}" cy="${y}" r="${sz}" fill="${roleCol[pl.role]}" stroke="var(--bg)" stroke-width="2"/>
        <text x="${lx}" y="${ly - 1}" font-size="13" font-weight="700" text-anchor="${right ? "start" : "end"}" fill="var(--ink)">${esc(pl.name)}</text>
        <text x="${lx}" y="${ly + 14}" font-size="12" text-anchor="${right ? "start" : "end"}" fill="var(--mute)">${esc(pl.role)} · ${pl.live} live</text></g>`;
    });
    s += `<circle cx="${cx}" cy="${cy}" r="12" fill="var(--slab)" stroke="#101418" stroke-width="2.5"/><text x="${cx}" y="${cy + 30}" font-size="12" font-weight="800" text-anchor="middle" fill="var(--ink)">You</text>`;
    svg.innerHTML = s;
  }
  function drawPlays() {
    const by = r => A.players.filter(p => p.role === r).map(p => p.name);
    const block = [...by("Blocker"), ...by("Close call")], race = by("Racing you"), pros = by("Licensee prospect");
    const plays = [];
    if (block.length) plays.push(["Cross-licence with blockers", `${block.join(", ")} hold${block.length > 1 ? "" : "s"} patents that touch your product. A granted claim of your own on ${featList(A.feats.filter(f => f.grade < 2).map(f => f.id))} is the cheapest currency for a cross-licence.`]);
    if (pros.length || race.length) plays.push(["License out", `Companies filing near you are the natural licensees: ${[...race, ...pros].slice(0, 4).join(", ")}. Offer non-exclusive licences by field of use (vehicles, stationary storage, two-wheelers) to keep several payers.`]);
    plays.push(["Exclusive licence or sale", "One partner pays more for exclusivity; agree an upfront fee, minimum royalties and a clawback if they do not commercialise."]);
    plays.push(["Sell the module, keep the know-how", "Make the hardware yourself and keep the trained model and thresholds as trade secrets; buyers pay for the result, not the method."]);
    if (race.length) plays.push(["File first, then talk", `${race.join(", ")} filed near you in the last four years. File before any discussion with them, and use NDAs.`]);
    plays.push(["Raise money on it", "A filed application with a clean landscape map supports valuation in a funding round; granted patents can back IP-secured loans where lenders accept them."]);
    $("plays").innerHTML = plays.map(([t, d]) => `<div class="play"><h4>${esc(t)}</h4><p>${esc(d)}</p></div>`).join("");
  }

  // ---------- docket ----------
  let docketItems = [];
  function drawDocket() {
    docketItems = CS.docket(A, ADV);
    const kind = { patent: "Patent", secret: "Secrecy", brand: "Brand", fto: "Clearance", watch: "Watch" };
    $("docketRows").innerHTML = docketItems.map(d => `<tr><td>${fmtD(d.at)}</td><td><b>${esc(d.what)}</b><span class="k2">${kind[d.kind] || d.kind}</span></td><td>${esc(d.why)}</td><td>${d.cost ? inr(d.cost) : "–"}</td></tr>`).join("");
    const t = docketItems.reduce((s, d) => s + (d.cost || 0), 0);
    $("docketTotal").textContent = `${docketItems.length} actions, about ${inr(t)} in all. Costs are indicative, for planning, not quotes.`;
  }
  function docketMd() {
    const lines = [`# ${A.inv.title}: IP action docket`, "", `Patentability index ${A.index}/100. ${$("headline").textContent}.`, "", "| Date | Action | Why | Cost |", "|---|---|---|---|"];
    docketItems.forEach(d => lines.push(`| ${CS.ymd(d.at)} | ${d.what} | ${d.why.replace(/\|/g, "/")} | ${d.cost ? inr(d.cost) : "-"} |`));
    return lines.join("\n");
  }
  $("btnCopyDocket").addEventListener("click", () => copy(docketMd()));
  $("btnCopyJson").addEventListener("click", () => copy(JSON.stringify({ invention: state.invention, overrides: state.overrides, lexicon: state.lexicon, patents: state.patents }, null, 1)));
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); $("copyMsg").textContent = "Copied."; }
    catch (e) { $("copyMsg").textContent = "Copy was blocked by the browser."; }
    setTimeout(() => { $("copyMsg").textContent = ""; }, 2500);
  }

  // ---------- sources ----------
  const CSQuery = () => (A ? A.feats.slice(0, 2).map(f => f.toks.filter(t => !t.includes("~")).slice(0, 3).join(" ")).join(" ") : "");
  function drawSources() {
    $("srcLine").textContent = state.sample
      ? "Showing a sample case. Its 28 records, owners and numbers are invented to show how the tool works."
      : `Showing ${state.patents.length} records from ${state.sourceLabel || "your import"}.`;
    if (server && server.sources && server.sources.length) {
      $("liveBox").innerHTML = server.sources.map(s => `<div class="src"><span>${esc(s.name)} <small class="note">${s.kind === "paper" ? "papers" : "patents"}</small></span><b>${s.ready ? "Ready" : s.why ? "Server only" : s.needs.length ? "Needs a key" : "Off"}</b></div>`).join("") +
        `<div class="src"><span>Local model</span><b>${server.ai ? "Ready" : "Not reachable"}</b></div>`;
      $("btnReview").hidden = !server.ai || !hooks.canEdit;
    } else {
      $("liveBox").innerHTML = `<p>Searching databases and the local model run through the Claimscape server (<code>python -m claimscape</code>). This page is running without it, so nothing has left this browser. You can still import files.</p>`;
    }
    const q = encodeURIComponent(CSQuery());
    $("linkBox").innerHTML = (server && server.links || []).map(l => `<a href="${esc(l.url.replace("{q}", q))}" target="_blank" rel="noopener" title="${esc(l.about)}">${esc(l.name)}</a>`).join("");
    if (server && (server.server || server.browserSearch)) api("/api/ledger").then(led => {
      $("ledger").innerHTML = led.length ? led.slice(0, 40).map(l => `<div><b>${esc(new Date(l.at * 1000).toLocaleString())}</b> → ${esc(l.host)} · ${esc(l.what)}<br><span class="note">${esc(l.sent)}</span></div>`).join("") : "<div>Nothing yet.</div>";
    }).catch(() => {});
    else $("ledger").innerHTML = "<div>Nothing has left this browser.</div>";
  }
  const api = (path, body) => body ? CSAPI.post(path, body) : CSAPI.get(path);
  function mergeRecords(s, recs, label) {
    const have = new Set(s.patents.map(p => p.id));
    const fresh = recs.filter(p => p.id && !have.has(p.id)).map(p => Object.assign({ jur: [], status: "granted", cites: 0, family: 1, claim: [] }, p));
    if (s.sample) { s.patents = []; s.sample = false; s.overrides = { disclose: {}, read: {}, notes: {} }; }
    s.patents = s.patents.concat(fresh);
    s.sourceLabel = s.sourceLabel && s.sourceLabel !== label ? s.sourceLabel.replace(/ and more$/, "") + " and more" : label;
    return fresh.length;
  }
  $("btnSearch").addEventListener("click", async () => {
    const b = $("btnSearch"); b.disabled = true; b.textContent = "Searching…";
    try {
      const j = await api("/api/search", { invention: state.invention, stealth: $("stealth").checked, decoys: +$("decoys").value });
      let n = 0;
      commit(s => { n = mergeRecords(s, j.patents, "search"); });
      $("importMsg").textContent = `${j.patents.length} records found with ${j.queries.length} queries; ${n} were new to this case.${j.errors.length ? " Errors: " + j.errors.join("; ") : ""}`;
      jump("sources");
    } catch (e) { $("importMsg").textContent = "Search failed: " + e.message; jump("sources"); }
    b.disabled = false; b.textContent = "Search again";
  });
  $("btnReview").addEventListener("click", async () => {
    const b = $("btnReview"); b.disabled = true; b.textContent = "Local model is reading…";
    try {
      const top = [...A.pats].sort((a, b) => (b.cover + b.read) - (a.cover + a.read)).slice(0, 12)
        .map(p => ({ id: p.id, title: p.title, abstract: p.abstract, claim: p.claim, status: p.status }));
      const j = await api("/api/ai/review", { invention: state.invention, patents: top });
      commit(s => {
        Object.assign(s.overrides.disclose, j.overrides.disclose);
        Object.assign(s.overrides.read, j.overrides.read);
        Object.assign(s.overrides.notes, j.overrides.notes);
      });
      $("importMsg").textContent = `Local model set ${Object.keys(j.overrides.disclose).length + Object.keys(j.overrides.read).length} grades. Undo reverts them.`;
    } catch (e) { $("importMsg").textContent = "Review failed: " + e.message; }
    b.disabled = false; b.textContent = "Review top matches with the local model";
  });

  // imports
  function parseCSV(text) {
    const rows = [];
    let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    if (rows.length && /^search url/i.test(rows[0][0] || "")) rows.shift();
    const head = (rows.shift() || []).map(h => h.toLowerCase());
    const col = (r, ...keys) => { for (const k of keys) { const i = head.findIndex(h => h.includes(k)); if (i >= 0 && r[i]) return r[i]; } return ""; };
    return rows.filter(r => r.length > 2).map(r => {
      const id = col(r, "publication number", "lens id", "id", "number"), st = col(r, "legal status", "status").toLowerCase();
      const date = (col(r, "priority date", "earliest priority", "filing", "application date").match(/\d{4}-\d{2}-\d{2}/) || [""])[0];
      return {
        id, title: col(r, "title"), abstract: col(r, "abstract"), claim: CS.splitClaim(col(r, "first claim", "claims", "claim")),
        assignee: col(r, "assignee", "applicant", "owner").split(/[,;]/)[0].trim(), filed: date,
        status: /inactive|expired|lapsed|discontinued/.test(st) ? "lapsed" : /pend/.test(st) ? "pending" : (col(r, "grant date") || /active/.test(st)) ? "granted" : "pending",
        jur: [col(r, "jurisdiction") || (id.match(/^[A-Z]{2}/) || [""])[0]].filter(Boolean),
        cites: parseInt(col(r, "cited by", "cites")) || 0, family: 1, url: col(r, "result link", "url", "link")
      };
    }).filter(p => p.id && p.title);
  }
  function takeRecords(recs, label) {
    if (!recs.length) { $("importMsg").textContent = "No usable records found. A record needs at least an id and a title."; return; }
    let n = 0;
    commit(s => { n = mergeRecords(s, recs, label); });
    $("importMsg").textContent = `Read ${recs.length} records from ${label}; ${n} were new to this case.${recs.some(p => !p.claim || !p.claim.length) ? " Some have no claim text, so freedom-to-operate is weaker for them." : ""}`;
  }
  function readFile(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        if (/\.json$/i.test(file.name)) {
          const j = JSON.parse(fr.result);
          takeRecords(Array.isArray(j) ? j : j.patents || [], file.name);
        } else takeRecords(parseCSV(fr.result), file.name);
      } catch (e) { $("importMsg").textContent = "Could not read " + file.name + ": " + e.message; }
    };
    fr.readAsText(file);
  }
  $("fileIn").addEventListener("change", e => e.target.files[0] && readFile(e.target.files[0]));
  const drop = $("drop");
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); e.dataTransfer.files[0] && readFile(e.dataTransfer.files[0]); });
  $("btnPaste").addEventListener("click", () => {
    try { const j = JSON.parse($("pasteIn").value); takeRecords(Array.isArray(j) ? j : j.patents || [], "pasted JSON"); }
    catch (e) { $("importMsg").textContent = "That is not valid JSON: " + e.message; }
  });
  $("tgOwn").addEventListener("change", e => commit(s => { s.ignoreOwn = !e.target.checked; }));
  $("btnSample").hidden = true;
  $("btnIds").addEventListener("click", async () => {
    const ids = $("idsIn").value.toUpperCase().split(/[^A-Z0-9]+/).filter(x => x.length > 4);
    if (!ids.length) return;
    const b = $("btnIds"); b.disabled = true; b.textContent = "Fetching…";
    try { const j = await api("/api/fetch", { ids }); takeRecords(j.patents, "patent numbers"); $("idsIn").value = ""; }
    catch (e) { $("importMsg").textContent = e.message; }
    b.disabled = false; b.textContent = "Fetch";
  });

  // ---------- invention editor ----------
  $("btnEdit").addEventListener("click", () => {
    const i = state.invention;
    $("fTitle").value = i.title; $("fSummary").value = i.summary; $("fFeatures").value = i.features.join("\n");
    $("fType").value = i.type; $("fDet").value = i.detectability; $("fEnt").value = i.entity;
    $("fLaunch").value = i.launch || ""; $("fBudget").value = i.budget || ""; $("fMarkets").value = i.markets.join(", ");
    $("dlgEdit").showModal();
  });
  $("editForm").addEventListener("submit", e => {
    if (e.submitter && e.submitter.value !== "save") return;
    const feats = $("fFeatures").value.split("\n").map(s => s.replace(/^\s*[-*•\d.)]+\s*/, "").trim()).filter(Boolean);
    const mk = $("fMarkets").value.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
    commit(s => {
      const changedFeats = feats.join("|") !== s.invention.features.join("|");
      Object.assign(s.invention, {
        title: $("fTitle").value.trim() || "Untitled invention", summary: $("fSummary").value.trim(), features: feats.length ? feats : s.invention.features,
        type: $("fType").value, detectability: $("fDet").value, entity: $("fEnt").value,
        launch: $("fLaunch").value, budget: +$("fBudget").value || 0, markets: mk.length ? mk : ["IN"]
      });
      if (changedFeats) s.overrides.disclose = {};
    });
  });

  // ---------- table labels on phones ----------
  const stackObserver = new MutationObserver(() => {
    for (const c of document.querySelectorAll(".stack td:not([data-l])")) {
      let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
      c.dataset.l = c.closest("table").rows[0].cells[i]?.textContent || "";
    }
  });
  stackObserver.observe(document.body, { childList: true, subtree: true });

  // ---------- calendar ----------
  $("btnIcs").addEventListener("click", () => {
    const d8 = d => CS.ymd(d).replace(/-/g, ""), e = s => String(s).replace(/([,;\\])/g, "\\$1");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Claimscape//Docket//EN"];
    docketItems.forEach((d, i) => lines.push("BEGIN:VEVENT", `UID:cs-${i}-${d8(d.at)}@claimscape`, `DTSTAMP:${d8(new Date())}T000000Z`, `DTSTART;VALUE=DATE:${d8(d.at)}`,
      `SUMMARY:${e(d.what + ": " + A.inv.title).slice(0, 200)}`, `DESCRIPTION:${e(d.why).slice(0, 800)}`, "BEGIN:VALARM", "TRIGGER:-P7D", "ACTION:DISPLAY", `DESCRIPTION:${e(d.what)}`, "END:VALARM", "END:VEVENT"));
    lines.push("END:VCALENDAR");
    download(lines.join("\r\n"), "text/calendar", "claimscape-docket.ics");
  });
  function download(text, type, name) {
    const u = URL.createObjectURL(new Blob([text], { type }));
    const l = document.createElement("a"); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000);
  }

  // ---------- local model: claim set ----------
  $("btnAiClaims").addEventListener("click", async () => {
    const b = $("btnAiClaims"); b.disabled = true; b.textContent = "The local model is drafting…";
    try {
      const closest = [...A.pats].sort((x, y) => y.cover - x.cover).slice(0, 5).map(p => ({ id: p.id, title: p.title, abstract: p.abstract }));
      const j = await api("/api/ai/claims", { invention: state.invention, core: A.core.map(f => f.id), closest });
      $("claimText").textContent = j.text;
      $("claimNotes").innerHTML = "<li>Drafted by the local model from the features and the closest records. A patent agent must review it before filing.</li>";
    } catch (e) { $("claimNotes").innerHTML = `<li>${esc(e.message)}</li>`; }
    b.disabled = false; b.textContent = "Draft a full claim set with the local model";
  });

  // ---------- public interface for the shell ----------
  window.CaseView = {
    open(data, opts) {
      hooks = Object.assign({ onChange: null, caseId: null, canEdit: true }, opts || {});
      state = JSON.parse(JSON.stringify(data));
      state.invention = state.invention || { title: "Untitled", summary: "", features: [], markets: ["IN"] };
      state.patents = state.patents || [];
      history = [];
      $("btnUndo").disabled = true;
      run();
      window.scrollTo(0, 0);
    },
    setServer(s) { server = s; if (state) { drawHeader(); drawSources(); } },
    get state() { return state; },
    get analysis() { return { A, ADV, docket: docketItems, state }; },
    commit, openPatent, jump, download,
    hooks: () => hooks
  };
  document.addEventListener("click", e => {
    const a = e.target.closest("a[data-jump]");
    if (a) { e.preventDefault(); jump(a.getAttribute("href").slice(1)); }
  });
}
