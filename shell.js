/* Claimscape app shell: sign-in, home, guided new case, case workspace, portfolio, licensing, team, activity. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtD = d => { d = d instanceof Date ? d : CS.parseDate(d); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "–"; };
  const inr = n => "₹" + Math.round(+n || 0).toLocaleString("en-IN");
  const ago = t => { const s = Date.now() / 1000 - t; return s < 90 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " days ago"; };
  const API = window.CSAPI;
  const STAGE_NAMES = { draft: "Draft", searching: "Searching", review: "In review", "ready-to-file": "Ready to file", filed: "Filed", granted: "Granted", licensed: "Licensed", dropped: "Dropped" };
  const MARKETS = [["IN", "India"], ["US", "United States"], ["EP", "Europe (EPO)"], ["CN", "China"], ["JP", "Japan"], ["KR", "Korea"], ["GB", "United Kingdom"], ["BR", "Brazil"], ["AU", "Australia"], ["CA", "Canada"]];
  const TIERW = { critical: "Likely blocks", serious: "Could block", warning: "Close call", watch: "Watch", clear: "Clear" };

  let ST = null, ME = null, CUR = null, saveTimer = null, saving = false, team = [];
  const cache = { analysis: new Map() };

  // ---------------------------------------------------------------- helpers
  function toast(msg, ms = 3500) {
    const t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, ms);
  }
  function show(view) {
    document.querySelectorAll(".view").forEach(v => { v.hidden = v.id !== view; });
    document.body.dataset.view = view;
    $("panel").hidden = true;
    const key = { vHome: "home", vNew: "new", vPortfolio: "portfolio", vDeals: "deals", vTeam: "team", vActivity: "activity", vClients: "clients" }[view];
    document.querySelectorAll("#appnav a").forEach(a => a.classList.toggle("on", a.dataset.nav === key));
  }
  function analyse(data) {
    return CS.analyze({ invention: data.invention, patents: data.patents || [], lexicon: data.lexicon, overrides: data.overrides, ignoreOwn: !!data.ignoreOwn });
  }
  function summaryOf(A, ADV) {
    return {
      index: A.pats.length ? A.index : null, fto: !A.pats.length ? null : A.blockers[0] ? A.blockers[0].fto : A.watch.length ? "watch" : "clear",
      blockers: A.blockers.filter(p => p.fto !== "warning").length, close: A.blockers.filter(p => p.fto === "warning").length,
      watch: A.watch.length, records: A.pats.length, core: A.core.map(f => f.id), markets: A.inv.markets,
      clearSky: A.clearSky ? CS.ymd(A.clearSky) : null, graceDays: ADV.grace ? ADV.grace.daysLeft : null,
      top: A.blockers[0] ? `${A.blockers[0].id} (${A.blockers[0].assignee})` : null
    };
  }
  function caseFacts(c) {
    // summary + docket for a stored case; computed in the browser when the stored copy is missing
    if (c.summary && c.summary.index !== undefined && c.docket && c.docket.length) return { summary: c.summary, docket: c.docket };
    if (cache.analysis.has(c.id + ":" + c.version)) return cache.analysis.get(c.id + ":" + c.version);
    return null;
  }
  async function factsFor(c) {
    let f = caseFacts(c);
    if (f) return f;
    const full = c.data ? c : await API.get(`/api/cases/${c.id}`);
    const A = analyse(full.data), ADV = CS.advise(A);
    f = { summary: summaryOf(A, ADV), docket: CS.docket(A, ADV).map(d => ({ at: CS.ymd(d.at), what: d.what, why: d.why, cost: d.cost, kind: d.kind })) };
    cache.analysis.set(c.id + ":" + c.version, f);
    return f;
  }
  function nextDue(a) {
    // indicative renewal or maintenance date for a portfolio asset
    const today = new Date(), filed = CS.parseDate(a.filed), granted = CS.parseDate(a.granted), exp = CS.parseDate(a.expires);
    if (exp && exp < today) return null;
    const jur = String(a.jur || "").toUpperCase();
    if (a.kind === "patent" || a.kind === "application") {
      if (jur === "US" && granted) {
        for (const y of [3.5, 7.5, 11.5]) { const d = CS.addMonths(granted, y * 12); if (d > today) return { at: d, what: `US maintenance fee (${y} years)` }; }
        return null;
      }
      if (!filed) return null;
      for (let y = 2; y < 20; y++) { const d = CS.addMonths(filed, y * 12); if (d > today) return { at: d, what: `Renewal for year ${y + 1}` + (a.status === "pending" ? " (accrues; paid once granted)" : "") }; }
      return null;
    }
    if (a.kind === "trademark" && filed) { for (let y = 10; y < 100; y += 10) { const d = CS.addMonths(filed, y * 12); if (d > today) return { at: d, what: "Trademark renewal (10 years)" }; } }
    if (a.kind === "design" && filed) { const d = CS.addMonths(filed, 120); if (d > today) return { at: d, what: "Design extension (5 more years)" }; }
    return null;
  }
  const canEdit = () => ME && (ME.role === "owner" || ME.role === "editor");

  // generic form dialog
  function formDialog({ title, fields, values = {}, onSave, onDelete, saveLabel = "Save", noCancel = false }) {
    $("genTitle").textContent = title;
    $("genForm").querySelector("button[value=cancel]").hidden = noCancel;
    $("genMsg").textContent = "";
    $("genDel").hidden = !onDelete;
    $("genForm").querySelector("button[value=save]").textContent = saveLabel;
    $("genBody").innerHTML = fields.map(f => {
      const v = values[f.k] ?? f.value ?? "";
      const req = f.required ? " required" : "";
      if (f.type === "select") return `<label>${esc(f.label)} <select name="${f.k}"${req}>${f.options.map(([ov, ol]) => `<option value="${esc(ov)}"${String(ov) === String(v) ? " selected" : ""}>${esc(ol)}</option>`).join("")}</select></label>`;
      if (f.type === "textarea") return `<label>${esc(f.label)} <textarea name="${f.k}" rows="${f.rows || 3}"${req}>${esc(v)}</textarea></label>`;
      if (f.type === "html") return f.html;
      return `<label>${esc(f.label)} <input name="${f.k}" type="${f.type || "text"}" value="${esc(v)}"${req}${f.step ? ` step="${f.step}"` : ""}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ""}${f.auto ? ` autocomplete="${f.auto}"` : ""}></label>`;
    }).join("");
    const dlg = $("dlgForm");
    dlg.returnValue = "";
    dlg.oncancel = noCancel ? (e => e.preventDefault()) : null;
    dlg.showModal();
    return new Promise(resolve => {
      const form = $("genForm");
      const handler = async e => {
        const how = e.submitter ? e.submitter.value : "save";
        if (how === "cancel") { form.removeEventListener("submit", handler); resolve(null); return; }
        e.preventDefault();
        try {
          if (how === "delete") { await onDelete(); }
          else {
            const out = {};
            fields.forEach(f => { if (f.k && f.type !== "html") { const el = form.elements[f.k]; out[f.k] = f.type === "number" ? (el.value === "" ? null : +el.value) : el.value.trim(); } });
            await onSave(out);
          }
          form.removeEventListener("submit", handler); dlg.close(); resolve(true);
        } catch (err) { $("genMsg").textContent = err.message; }
      };
      form.addEventListener("submit", handler);
    });
  }

  // ---------------------------------------------------------------- boot and routing
  async function boot() {
    ST = await API.init();
    ME = ST.user;
    if (API.mode === "server" && ME) {
      try { ST.ai = (await API.get("/api/ai/status")).up; } catch (e) { ST.ai = false; }
    }
    CaseView.setServer(ST.server || ST.browserSearch ? ST : { links: ST.links });
    chrome();
    addEventListener("hashchange", route);
    route();
    if (API.mode === "server" && ME) { pollAlerts(); setInterval(pollAlerts, 120000); }
  }
  function chrome() {
    const signed = !!ME;
    $("appnav").hidden = !signed;
    $("btnUser").hidden = !signed;
    $("btnBell").hidden = !(signed && API.mode === "server");
    $("modeBadge").hidden = API.mode !== "demo";
    $("modeBadge").textContent = "On this browser only";
    $("modeBadge").title = window.CS_STATIC ? "Demo: your cases stay in this browser. Paper search runs from here; patent search, AI and team work need the Claimscape server." : "No Claimscape server: cases are kept in this browser. Run python -m claimscape for search, the local model and team work.";
    if (signed) {
      $("btnUser").textContent = ME.name;
      $("userLine").textContent = API.mode === "server" ? `${ME.email} · ${ME.role} in ${ME.workspace}${ME.admin ? " · server administrator" : ""}` : "Working in this browser, without a server.";
      $("btnPw").hidden = $("btnLogout").hidden = API.mode !== "server";
      document.querySelector('#appnav a[data-nav="new"]').hidden = !canEdit();
      document.querySelector('#appnav a[data-nav="clients"]').hidden = !ME.admin;
      if (API.mode === "server" && ME.workspaces > 1) workspaceList();
    }
  }
  function route() {
    const h = location.hash.replace(/^#\/?/, "");
    if (/^[a-z]+$/.test(h) && document.getElementById(h) && CUR) return; // in-page jump
    if (h.startsWith("invite/")) return inviteView(h.slice(7));
    if (API.mode === "server" && !ME) return authView();
    if (ME && ME.must_change) return changePw(true);
    const [a, b, c] = h.split("/");
    if (a === "case" && b) return c === "report" ? reportView(+b) : caseView(+b);
    if (a === "new") return newView();
    if (a === "portfolio") return portfolioView();
    if (a === "deals") return dealsView();
    if (a === "team") return teamView();
    if (a === "activity") return activityView();
    if (a === "clients" && ME && ME.admin) return clientsView();
    return homeView();
  }
  function go(path) { if (location.hash === "#/" + path) route(); else location.hash = "#/" + path; }

  // ---------------------------------------------------------------- auth
  function authView() {
    show("vAuth");
    const setup = ST.setup;
    $("authTitle").textContent = setup ? "Set up Claimscape" : "Sign in";
    $("authLede").textContent = setup ? "Create the owner account for your company. You can add your team afterwards." : "Sign in to your workspace.";
    $("lName").hidden = $("lWs").hidden = !setup;
    $("aName").required = $("aWs").required = setup;
    $("lCode").hidden = !(setup && ST.setup_code);
    $("aCode").required = !!(setup && ST.setup_code);
    $("aEmail").readOnly = false;
    operatorNote();
    $("aGo").textContent = setup ? "Create account" : "Sign in";
    $("aPw").autocomplete = setup ? "new-password" : "current-password";
    $("authForm").onsubmit = async e => {
      e.preventDefault();
      $("authMsg").textContent = "";
      try {
        const body = { email: $("aEmail").value, password: $("aPw").value };
        if (setup) Object.assign(body, { name: $("aName").value, workspace: $("aWs").value, code: $("aCode").value });
        await API.post(setup ? "/api/setup" : "/api/login", body);
        location.hash = "#/home";
        location.reload();
      } catch (err) { $("authMsg").textContent = err.message; }
    };
  }
  function operatorNote() {
    const op = ST.operator || {};
    $("authOp").hidden = !op.name;
    $("authOp").textContent = op.name ? `This service is run by ${op.name}${op.contact ? `. Questions about your data: ${op.contact}` : ""}. Each company's cases are kept in its own private workspace.` : "";
  }
  async function inviteView(tok) {
    show("vAuth");
    $("lWs").hidden = $("lCode").hidden = true;
    $("aWs").required = $("aCode").required = false;
    operatorNote();
    let info;
    try { info = await API.get(`/api/invite/${encodeURIComponent(tok)}`); }
    catch (err) {
      $("authTitle").textContent = "Invitation";
      $("authLede").textContent = err.message;
      $("authForm").hidden = true;
      return;
    }
    $("authForm").hidden = false;
    $("authTitle").textContent = `Join ${info.workspace}`;
    $("authLede").textContent = info.existing
      ? `You already have an account as ${info.email}. Enter its password to add this workspace, where you will be ${info.role === "owner" ? "an owner" : `an ${info.role}`}.`
      : `You are invited as ${info.role === "owner" ? "an owner" : `an ${info.role}`}. Give your name and choose a password of 10 characters or more.`;
    $("lName").hidden = info.existing;
    $("aName").required = !info.existing;
    $("aEmail").value = info.email;
    $("aEmail").readOnly = true;
    $("aPw").value = "";
    $("aPw").autocomplete = info.existing ? "current-password" : "new-password";
    $("aGo").textContent = info.existing ? "Join the workspace" : "Create account and join";
    $("authForm").onsubmit = async e => {
      e.preventDefault();
      $("authMsg").textContent = "";
      try {
        await API.post("/api/invite/accept", { token: tok, name: $("aName").value, password: $("aPw").value });
        location.hash = "#/home";
        location.reload();
      } catch (err) { $("authMsg").textContent = err.message; }
    };
  }
  async function workspaceList() {
    const list = await API.get("/api/workspaces").catch(() => []);
    $("wsList").hidden = list.length < 2;
    $("wsList").innerHTML = `<p class="note">Switch workspace</p>` + list.map(w => `<button class="ghost small${w.name === ME.workspace ? " on" : ""}" data-ws="${w.id}">${esc(w.name)} <span class="note">${esc(w.role)}</span></button>`).join("");
    $("wsList").querySelectorAll("[data-ws]").forEach(b => b.addEventListener("click", async () => {
      await API.post("/api/switch", { workspace: +b.dataset.ws });
      location.hash = "#/home"; location.reload();
    }));
  }
  async function showInvite(url, who) {
    await formDialog({
      title: "Send this invitation link", saveLabel: "Done", noCancel: true,
      fields: [{ type: "html", html: `<p>Send this link to <b>${esc(who)}</b> by email or chat. It works once, only for that email address, for 7 days.</p><div class="linkRow"><input readonly id="invUrl" value="${esc(url)}"><button type="button" class="ghost small" id="invCopy">Copy</button></div>` }],
      onSave: async () => {}
    });
  }
  document.addEventListener("click", async e => {
    if (e.target.id !== "invCopy") return;
    const i = $("invUrl");
    i.select();
    try { await navigator.clipboard.writeText(i.value); toast("Link copied."); } catch (err) { document.execCommand("copy"); toast("Link copied."); }
  });
  $("btnUser").addEventListener("click", e => { e.stopPropagation(); $("userPop").hidden = !$("userPop").hidden; $("alertPop").hidden = true; });
  $("btnLogout").addEventListener("click", async () => { await API.post("/api/logout"); location.hash = ""; location.reload(); });
  $("btnPw").addEventListener("click", () => { $("userPop").hidden = true; changePw(false); });
  document.addEventListener("click", e => { if (!e.target.closest(".pop")) { $("userPop").hidden = true; $("alertPop").hidden = true; } });
  async function changePw(forced) {
    if (forced) show("vHome");
    await formDialog({
      title: forced ? "Choose your own password" : "Change password", noCancel: forced,
      fields: [{ k: "old", label: forced ? "Temporary password" : "Current password", type: "password", required: true, auto: "current-password" },
        { k: "new", label: "New password (10 characters or more)", type: "password", required: true, auto: "new-password" }],
      onSave: async v => { await API.post("/api/password", v); ME.must_change = false; toast("Password changed."); }
    });
    if (forced) route();
  }

  // ---------------------------------------------------------------- alerts
  async function pollAlerts() {
    try {
      const al = await API.get("/api/alerts");
      const unseen = al.filter(a => !a.seen);
      $("bellN").hidden = !unseen.length; $("bellN").textContent = unseen.length > 99 ? "99+" : unseen.length;
      $("alertPop").innerHTML = `<div class="popHead"><b>Alerts</b>${unseen.length ? `<button class="ghost small" id="alSeen">Mark all read</button>` : ""}</div>` +
        (al.length ? al.slice(0, 40).map(a => `<a class="alert${a.seen ? "" : " new"}" href="#/case/${a.case_id}"><b>${esc(a.title)}</b><span>${esc(a.detail)}</span><small>${ago(a.at)}</small></a>`).join("") : `<p class="note">No alerts yet. Watches on your cases report new filings and papers here, and deadlines show up 30 days ahead.</p>`);
      $("alSeen")?.addEventListener("click", async e => { e.stopPropagation(); await API.post("/api/alerts/seen", { all: true }); pollAlerts(); });
    } catch (e) { /* signed out */ }
  }
  $("btnBell").addEventListener("click", e => { e.stopPropagation(); $("alertPop").hidden = !$("alertPop").hidden; $("userPop").hidden = true; });

  // ---------------------------------------------------------------- home
  async function homeView() {
    show("vHome");
    const v = $("vHome");
    v.innerHTML = `<p class="note">Loading…</p>`;
    const [cases, assets, deals] = await Promise.all([API.get("/api/cases"), API.get("/api/assets"), API.get("/api/deals")]);
    const live = cases.filter(c => !c.archived);
    const facts = await Promise.all(live.map(c => factsFor(c).catch(() => ({ summary: {}, docket: [] }))));
    const today = new Date(), soon = CS.addMonths(today, 3);
    const due = [];
    live.forEach((c, i) => (facts[i].docket || []).forEach(d => { const at = CS.parseDate(d.at); if (at && at >= CS.addMonths(today, -0.5) && at <= soon) due.push({ at, what: d.what, where: c.title, href: `#/case/${c.id}` }); }));
    assets.forEach(a => { const n = nextDue(a); if (n && n.at <= soon) due.push({ at: n.at, what: n.what, where: a.title, href: "#/portfolio" }); });
    deals.forEach(d => { const at = CS.parseDate(d.next_date); if (at && at <= soon && !["signed", "lost"].includes(d.stage)) due.push({ at, what: d.next_step || "Licensing follow-up", where: d.party, href: "#/deals" }); });
    due.sort((x, y) => x.at - y.at);
    const blockers = facts.reduce((s, f) => s + (f.summary.blockers || 0), 0);
    const pipe = deals.filter(d => !["signed", "lost"].includes(d.stage));
    const hour = today.getHours(), hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const attention = live.filter((c, i) => (facts[i].summary.blockers || 0) > 0 || (facts[i].summary.graceDays ?? 999) < 120).length;
    v.innerHTML = `
      <div class="homeHead">
        <div><p class="eyebrow">${esc(ME.workspace)}</p><h1>${hello}${ME.name && ME.name !== "You" ? ", " + esc(ME.name.split(" ")[0]) : ""}</h1>
          <p class="lede">${live.length ? `${live.length} active case${live.length > 1 ? "s" : ""}${attention ? `, ${attention} need${attention > 1 ? "" : "s"} attention` : ", none needs attention right now"}.` : "Start by describing something you are building or researching."}</p></div>
        ${canEdit() ? `<a class="btn primary big" href="#/new">Start a new case</a>` : ""}
      </div>
      <div class="kpis">
        <div class="kpi"><b>${live.length}</b><span>Active cases</span></div>
        <div class="kpi${blockers ? " hot" : ""}"><b>${blockers}</b><span>Patents that could block you</span></div>
        <div class="kpi"><b>${due.length}</b><span>Deadlines in the next 3 months</span></div>
        <div class="kpi"><b>${assets.length}</b><span>Rights in your portfolio</span></div>
        <div class="kpi"><b>${pipe.length}</b><span>Open licensing deals</span></div>
      </div>
      <div class="homeGrid">
        <div>
          <div class="listHead"><h2>Cases</h2>
            <div class="filters"><input id="caseQ" type="search" placeholder="Filter cases" aria-label="Filter cases">
              <select id="caseStage" aria-label="Stage"><option value="">All stages</option>${Object.entries(STAGE_NAMES).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select>
              <label class="chk"><input type="checkbox" id="caseArch"> Archived</label></div></div>
          <div id="caseCards" class="cards"></div>
        </div>
        <aside>
          <h2>Coming up</h2>
          <div class="due">${due.length ? due.slice(0, 12).map(d => `<a href="${d.href}" class="dueRow${d.at < today ? " late" : ""}"><time>${fmtD(d.at)}</time><b>${esc(d.what)}</b><span>${esc(d.where)}</span></a>`).join("") : `<p class="note">Nothing due in the next three months.</p>`}</div>
          ${API.mode === "server" ? `<p><a class="ghost small btn" href="/api/calendar.ics">Download all deadlines (.ics)</a></p>` : ""}
          ${API.mode === "demo" ? (window.CS_STATIC ? `<div class="hint"><b>This is a demo.</b> The example case and its records are invented. Your cases stay in this browser; paper search sends only a few keywords to OpenAlex and Crossref. Patent search, the AI features, alerts and team accounts come with the Claimscape server.</div>` : `<div class="hint"><b>Working without a server.</b> Cases stay in this browser. Run <code>python -m claimscape</code> for patent and paper search, the local model, alerts and team accounts.</div>`) : ""}
        </aside>
      </div>`;
    const draw = () => {
      const q = $("caseQ").value.toLowerCase(), st = $("caseStage").value, arch = $("caseArch").checked;
      const list = cases.map((c, i) => [c, live.indexOf(c) >= 0 ? facts[live.indexOf(c)] : null])
        .filter(([c]) => (!!c.archived === arch) && (!st || c.stage === st) && (!q || c.title.toLowerCase().includes(q)));
      $("caseCards").innerHTML = list.length ? list.map(([c, f]) => caseCard(c, f)).join("") : cases.length ? `<p class="note">No cases match.</p>` : `
        <div class="howto"><div><b>1</b><h3>Describe it</h3><p class="note">Paste a description, abstract or draft, or upload a document. Claimscape proposes claim-style features.</p></div>
          <div><b>2</b><h3>Search and map</h3><p class="note">Patent and paper databases are searched; the closest claims are read element by element against your design.</p></div>
          <div><b>3</b><h3>Decide and act</h3><p class="note">See what blocks you and what is new, then follow a dated filing route, track renewals and find licensees.</p></div></div>
        ${canEdit() && (window.CS_SAMPLE || (window.CS_CASES || []).length) ? `<button class="ghost" id="loadEx">Load the example cases to explore</button>` : ""}`;
      $("loadEx")?.addEventListener("click", async () => {
        const ex = [];
        if (window.CS_SAMPLE) ex.push(Object.assign({ sample: true, sourceLabel: "Sample case, invented records" }, JSON.parse(JSON.stringify(window.CS_SAMPLE))));
        (window.CS_CASES || []).forEach(c => ex.push(JSON.parse(JSON.stringify(c))));
        for (const data of ex) {
          const A = analyse(data), ADV = CS.advise(A);
          await API.post("/api/cases", { title: data.invention.title, data, stage: "review", summary: summaryOf(A, ADV), docket: CS.docket(A, ADV).map(d => ({ at: CS.ymd(d.at), what: d.what, why: d.why, cost: d.cost, kind: d.kind })) });
        }
        homeView();
      });
    };
    ["caseQ", "caseStage", "caseArch"].forEach(id => $(id).addEventListener("input", draw));
    draw();
  }
  function caseCard(c, f) {
    const s = (f && f.summary) || {};
    const next = f && (f.docket || []).map(d => ({ at: CS.parseDate(d.at), what: d.what })).filter(d => d.at && d.at >= new Date()).sort((a, b) => a.at - b.at)[0];
    const idx = s.index ?? "–", deg = typeof s.index === "number" ? s.index * 3.6 : 0;
    return `<a class="ccard" href="#/case/${c.id}">
      <div class="ring" style="--deg:${deg}deg"><b>${idx}</b></div>
      <div class="cbody">
        <h3>${esc(c.title)}</h3>
        <div class="chips"><span class="stage s-${c.stage}">${STAGE_NAMES[c.stage] || c.stage}</span>${s.fto ? `<span class="tier ${s.fto}">${TIERW[s.fto] || s.fto}</span>` : ""}${s.graceDays > 0 ? `<span class="chip warnc">US grace: ${s.graceDays} days</span>` : ""}</div>
        <p class="note">${s.records ?? "?"} records · ${s.blockers || 0} could block · ${s.watch || 0} pending to watch${s.core && s.core.length ? ` · new: ${s.core.join(", ")}` : ""}</p>
        <p class="note">${next ? `Next: ${esc(next.what)}, ${fmtD(next.at)}` : ""}${c.open_comments ? ` · ${c.open_comments} open comment${c.open_comments > 1 ? "s" : ""}` : ""} · updated ${ago(c.updated)}</p>
      </div></a>`;
  }

  // ---------------------------------------------------------------- new case wizard
  let W = null;
  function freshWizard() {
    return {
      step: 0, text: "", by: "", note: "",
      inv: { title: "", summary: "", features: ["", "", ""], type: "product", detectability: "partial", entity: "startup", markets: ["IN"], launch: "", budget: 500000, value: { base: 500, growth: 15, royalty: 3, share: 10, discount: 15, years: 12 } },
      own: [], sources: (ST.sources || []).filter(s => s.ready).map(s => s.key), stealth: true, decoys: 0, ids: "",
      found: null, counts: {}, errors: [], queries: [], keep: new Set(), ours: new Set(), busy: false
    };
  }
  const STEPS = ["Describe it", "Markets and applicant", "Earlier disclosures", "Search", "Open the map"];
  function newView() {
    if (!canEdit()) { toast("Your role can view cases but not create them."); return go("home"); }
    show("vNew");
    if (!W) W = freshWizard();
    drawWizard();
  }
  function drawWizard() {
    const v = $("vNew");
    v.innerHTML = `<div class="wiz">
      <ol class="stepper">${STEPS.map((s, i) => `<li class="${i === W.step ? "on" : i < W.step ? "done" : ""}"><button data-step="${i}" ${i > W.step ? "disabled" : ""}><i>${i + 1}</i>${s}</button></li>`).join("")}</ol>
      <div class="wizBody" id="wizBody"></div>
    </div>`;
    v.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => { W.step = +b.dataset.step; drawWizard(); }));
    [stepDescribe, stepMarkets, stepOwn, stepSearch, stepFinish][W.step]($("wizBody"));
  }
  function wizNav(body, { back = true, nextLabel = "Continue", onNext, extra = "" }) {
    body.insertAdjacentHTML("beforeend", `<div class="wizBar">${back && W.step ? `<button class="ghost" id="wBack">Back</button>` : `<a class="ghost btn" href="#/home">Cancel</a>`}<span class="sp"></span>${extra}<button class="primary" id="wNext">${nextLabel}</button></div>`);
    $("wBack")?.addEventListener("click", () => { W.step--; drawWizard(); });
    $("wNext").addEventListener("click", async () => { if (await onNext() !== false) { W.step++; drawWizard(); window.scrollTo(0, 0); } });
  }
  function stepDescribe(body) {
    const i = W.inv;
    body.innerHTML = `
      <h1>What are you building or researching?</h1>
      <p class="lede">Paste a description, an abstract or a draft, or upload a document. Claimscape reads it and proposes claim-style features. You stay in control of every word.</p>
      <div class="two">
        <div>
          <label>Description, abstract or draft <textarea id="wText" rows="12" placeholder="For example: a sensor unit for battery packs that detects thermal runaway early by fusing gas, pressure and temperature signals…">${esc(W.text)}</textarea></label>
          <div class="row2"><label class="drop small"><input type="file" id="wFile" accept=".txt,.md,.docx,.pdf"><span>Upload .docx, .pdf, .txt</span></label>
            <button class="primary" id="wRead">${ST.ai ? "Read it with the local model" : "Propose features"}</button></div>
          <p id="wMsg" class="note" role="status">${esc(W.note)}</p>
        </div>
        <div>
          <label>Title <input id="wTitle" value="${esc(i.title)}" placeholder="Short and neutral"></label>
          <label>Summary <textarea id="wSum" rows="4" placeholder="What it is, the problem it solves, where it is used">${esc(i.summary)}</textarea></label>
          <div class="featEd"><span class="lbl">Features, written like claim parts or steps</span>
            <ol id="wFeats">${i.features.map((f, k) => `<li><textarea rows="2" data-k="${k}" placeholder="${k === 0 ? "e.g. a gas sensor inside the pack enclosure that measures vented electrolyte" : ""}">${esc(f)}</textarea><span class="fbtn"><button class="ghost small" data-up="${k}" aria-label="Move up">↑</button><button class="ghost small" data-rm="${k}" aria-label="Remove">✕</button></span></li>`).join("")}</ol>
            <button class="ghost small" id="wAdd">Add a feature</button>
            <p class="note">Tip: the most important feature first. Each feature should be something a rival's product could be checked for.</p>
          </div>
        </div>
      </div>`;
    const sync = () => {
      W.text = $("wText").value; i.title = $("wTitle").value; i.summary = $("wSum").value;
      i.features = [...document.querySelectorAll("#wFeats textarea")].map(t => t.value);
    };
    body.addEventListener("input", sync);
    $("wAdd").addEventListener("click", () => { sync(); i.features.push(""); drawWizard(); });
    body.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => { sync(); i.features.splice(+b.dataset.rm, 1); drawWizard(); }));
    body.querySelectorAll("[data-up]").forEach(b => b.addEventListener("click", () => { sync(); const k = +b.dataset.up; if (k) [i.features[k - 1], i.features[k]] = [i.features[k], i.features[k - 1]]; drawWizard(); }));
    $("wFile").addEventListener("change", async e => {
      const f = e.target.files[0]; if (!f) return;
      $("wMsg").textContent = "Reading " + f.name + "…";
      try {
        if (/\.(txt|md)$/i.test(f.name)) W.text = await f.text();
        else {
          const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(f); });
          W.text = (await API.post("/api/extract-text", { name: f.name, b64 })).text;
        }
        $("wText").value = W.text; $("wMsg").textContent = `Read ${W.text.length.toLocaleString()} characters from ${f.name}.`;
      } catch (err) { $("wMsg").textContent = err.needsServer ? "Word and PDF files need the server. Paste the text instead." : err.message; }
    });
    $("wRead").addEventListener("click", async () => {
      sync();
      const src = W.text.trim() || [i.title, i.summary].join("\n");
      if (src.length < 40) { $("wMsg").textContent = "Paste a few sentences first."; return; }
      const b = $("wRead"); b.disabled = true; b.textContent = "Reading…";
      try {
        const r = await API.post("/api/ai/extract", { text: src });
        Object.assign(i, { title: r.title || i.title, summary: r.summary || i.summary, features: (r.features || []).length ? r.features : i.features });
        if (r.type) i.type = r.type; if (r.detectability) i.detectability = r.detectability;
        W.note = r.note || (r.by === "model" ? "Proposed by the local model. Check and edit each feature." : "Proposed by rules. Check and edit each feature.");
      } catch (err) { W.note = err.message; }
      drawWizard();
    });
    wizNav(body, {
      onNext: () => {
        sync();
        i.features = i.features.map(f => f.trim()).filter(Boolean);
        if (!i.title.trim() || i.features.length < 2) { $("wMsg").textContent = "Give it a title and at least two features."; if (!i.features.length) i.features = ["", ""]; return false; }
      }
    });
  }
  function stepMarkets(body) {
    const i = W.inv;
    body.innerHTML = `
      <h1>Where will you sell or license it, and who is applying?</h1>
      <p class="lede">Only patents alive in your markets can block you, and fees depend on who applies.</p>
      <fieldset class="mchips"><legend>Markets</legend>${MARKETS.map(([k, n]) => `<label class="mchip"><input type="checkbox" value="${k}"${i.markets.includes(k) ? " checked" : ""}><span><b>${k}</b>${n}</span></label>`).join("")}</fieldset>
      <div class="row3">
        <label>Applicant <select id="wEnt">${[["startup", "Startup"], ["msme", "Small or medium company"], ["individual", "Individual"], ["academic", "University or institute"], ["large", "Large company"]].map(([k, n]) => `<option value="${k}"${i.entity === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>Kind of invention <select id="wType">${[["product", "Product"], ["process", "Process or method"], ["software", "Software"], ["composition", "Composition or material"], ["design", "Design"]].map(([k, n]) => `<option value="${k}"${i.type === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>Can a rival's copy be seen? <select id="wDet">${[["visible", "Yes, from the product"], ["partial", "Only by teardown"], ["hidden", "No, it stays inside"]].map(([k, n]) => `<option value="${k}"${i.detectability === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      </div>
      <div class="row3">
        <label>Planned launch <input type="date" id="wLaunch" value="${esc(i.launch)}"></label>
        <label>Protection budget, ₹ <input type="number" id="wBudget" min="0" step="10000" value="${i.budget}"></label>
        <label>Yearly sales the invention could touch, ₹ crore <input type="number" id="wBase" min="1" step="10" value="${i.value.base}"></label>
      </div>`;
    wizNav(body, {
      onNext: () => {
        i.markets = [...body.querySelectorAll(".mchips input:checked")].map(x => x.value);
        if (!i.markets.length) { toast("Pick at least one market."); return false; }
        Object.assign(i, { entity: $("wEnt").value, type: $("wType").value, detectability: $("wDet").value, launch: $("wLaunch").value, budget: +$("wBudget").value || 0 });
        i.value.base = +$("wBase").value || 100;
      }
    });
  }
  function stepOwn(body) {
    body.innerHTML = `
      <h1>Has any of it been made public already?</h1>
      <p class="lede">A paper, preprint, thesis, talk, demo, sale or web post counts. In India and Europe it is prior art against your own patent; the US gives you 12 months. Claimscape plans around it.</p>
      <div id="ownRows" class="ownRows">${W.own.map((o, k) => `<div class="ownRow"><label>Date <input type="date" data-k="${k}" data-f="date" value="${esc(o.date)}"></label>
        <label>What <select data-k="${k}" data-f="kind">${["Journal paper", "Preprint", "Conference talk", "Thesis", "Product demo or sale", "Web or social post"].map(x => `<option${o.kind === x ? " selected" : ""}>${x}</option>`).join("")}</select></label>
        <label>Title or description <input data-k="${k}" data-f="title" value="${esc(o.title)}"></label>
        <label>Link <input data-k="${k}" data-f="url" value="${esc(o.url)}" placeholder="https://doi.org/…"></label>
        <label>How much it shows <select data-k="${k}" data-f="scope"><option value="all"${o.scope === "all" ? " selected" : ""}>Everything described</option><option value="part"${o.scope === "part" ? " selected" : ""}>Only the summary</option></select></label>
        <button class="ghost small" data-rm="${k}">Remove</button></div>`).join("")}</div>
      <button class="ghost" id="ownAdd">${W.own.length ? "Add another" : "Yes, add a disclosure"}</button>
      <p class="note">${W.own.length ? "" : "If nothing is public yet, keep it that way until you file: continue."}</p>`;
    const sync = () => body.querySelectorAll("[data-f]").forEach(el => { W.own[+el.dataset.k][el.dataset.f] = el.value; });
    $("ownAdd").addEventListener("click", () => { sync(); W.own.push({ date: "", kind: "Journal paper", title: W.inv.title, url: "", scope: "all" }); drawWizard(); });
    body.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => { sync(); W.own.splice(+b.dataset.rm, 1); drawWizard(); }));
    wizNav(body, {
      onNext: () => { sync(); if (W.own.some(o => !o.date)) { toast("Give each disclosure a date."); return false; } }
    });
  }
  function stepSearch(body) {
    const srv = API.mode === "server", canSearch = (ST.sources || []).some(s => s.ready);
    const src = ST.sources || [];
    body.innerHTML = `
      <h1>Search for what already exists</h1>
      <p class="lede">${srv ? "Claimscape searches the databases you tick and reads the closest patents in full. Stealth mode sends only a few keywords per feature, never your description." : canSearch ? "This page can search research papers directly (OpenAlex and Crossref; only a few keywords per feature are sent). For patents, export results from Google Patents, Lens or Espacenet and import the file here; direct patent search comes with the Claimscape server." : "Searching databases needs the Claimscape server. Here you can add records from exported files, or continue and add them later."}</p>
      ${canSearch ? `<div class="srcPick">${["patent", "paper"].map(kind => `<fieldset><legend>${kind === "patent" ? "Patent databases" : "Research papers"}</legend>${src.filter(s => s.kind === kind).map(s => `<label class="chk${s.ready ? "" : " off"}" title="${esc(s.about)}"><input type="checkbox" value="${s.key}"${W.sources.includes(s.key) ? " checked" : ""}${s.ready ? "" : " disabled"}> ${esc(s.name)}${s.ready ? "" : ` <small>(${esc(s.why || "needs a key: Team and settings")})</small>`}</label>`).join("")}</fieldset>`).join("")}</div>
      <div class="row3"><label class="chk"><input type="checkbox" id="wStealth"${W.stealth ? " checked" : ""}> Stealth queries</label>
        <label>Decoy queries <select id="wDecoy"><option value="0">None</option><option value="2"${W.decoys === 2 ? " selected" : ""}>2</option><option value="4"${W.decoys === 4 ? " selected" : ""}>4</option></select></label>
        ${srv ? `<label>Patent numbers you already know <input id="wIds" value="${esc(W.ids)}" placeholder="US6285999B1, EP1000000B1"></label>` : ""}</div>
      <button class="primary" id="wGo">${W.found ? "Search again" : "Search now"}</button>` : ""}
      <label class="drop small"><input type="file" id="wImp" accept=".csv,.json"><span>Import a CSV or JSON export</span></label>
      <div class="links">${(ST.links || []).map(l => `<a target="_blank" rel="noopener" title="${esc(l.about)}" href="${esc(l.url.replace("{q}", encodeURIComponent(W.inv.title)))}">${esc(l.name)}</a>`).join("")}</div>
      <p id="wsMsg" class="note" role="status"></p>
      <div id="wFound"></div>`;
    const drawFound = () => {
      if (!W.found) return;
      const tmp = CS.analyze({ invention: W.inv, patents: W.found, overrides: {} });
      const order = [...tmp.pats].sort((a, b) => (b.cover + b.read) - (a.cover + a.read));
      const meLast = (ME.name || "").split(" ").pop().toLowerCase();
      $("wFound").innerHTML = `<div class="foundHead"><b>${W.found.length} records</b> ${Object.entries(W.counts).filter(([, n]) => n).map(([k, n]) => `<span class="chip">${esc((src.find(s => s.key === k) || { name: k }).name)} ${n}</span>`).join(" ")}
        <span class="sp"></span><button class="ghost small" id="wAll">Keep all</button><button class="ghost small" id="wTop">Keep the closest 60</button></div>
        ${W.errors.length ? `<p class="err">${esc(W.errors.join("; "))}</p>` : ""}
        <div class="found">${order.map(p => {
          const mine = p.status === "literature" && meLast.length > 2 && String(p.assignee).toLowerCase().includes(meLast);
          return `<label class="frow"><input type="checkbox" data-id="${esc(p.id)}"${W.keep.has(p.id) ? " checked" : ""}>
          <span class="fs">${Math.round(Math.max(p.cover, p.read) * 100)}</span>
          <span><b>${esc(p.id)}</b> ${esc(p.title)}<br><small>${esc(p.assignee)} · ${esc(p.filed)} · ${p.status === "literature" ? "paper" : esc(p.life)} · ${esc((p.jur || []).join(", "))} · ${esc(p.source || "")}</small></span>
          ${p.status === "literature" ? `<button class="ghost small${W.ours.has(p.id) ? " on" : ""}" data-ours="${esc(p.id)}">${W.ours.has(p.id) ? "Ours" : mine ? "Looks like ours: mark" : "Mark as ours"}</button>` : ""}</label>`;
        }).join("")}</div>`;
      $("wFound").querySelectorAll("[data-id]").forEach(c => c.addEventListener("change", () => { c.checked ? W.keep.add(c.dataset.id) : W.keep.delete(c.dataset.id); }));
      $("wFound").querySelectorAll("[data-ours]").forEach(b => b.addEventListener("click", e => { e.preventDefault(); const id = b.dataset.ours; W.ours.has(id) ? W.ours.delete(id) : (W.ours.add(id), W.keep.add(id)); drawFound(); }));
      $("wAll").addEventListener("click", () => { W.found.forEach(p => W.keep.add(p.id)); drawFound(); });
      $("wTop").addEventListener("click", () => { W.keep = new Set(order.slice(0, 60).map(p => p.id).concat([...W.ours])); drawFound(); });
    };
    const add = (recs, counts) => {
      const have = new Set((W.found || []).map(p => p.id));
      const fresh = recs.filter(p => p.id && !have.has(p.id));
      W.found = (W.found || []).concat(fresh);
      const tmp = CS.analyze({ invention: W.inv, patents: W.found, overrides: {} });
      [...tmp.pats].sort((a, b) => (b.cover + b.read) - (a.cover + a.read)).slice(0, 60).forEach(p => W.keep.add(p.id));
      Object.entries(counts || {}).forEach(([k, n]) => { W.counts[k] = (W.counts[k] || 0) + n; });
      drawFound();
      return fresh.length;
    };
    $("wGo")?.addEventListener("click", async () => {
      W.sources = [...body.querySelectorAll(".srcPick input:checked")].map(x => x.value);
      W.stealth = $("wStealth").checked; W.decoys = +$("wDecoy").value; W.ids = $("wIds") ? $("wIds").value : "";
      const b = $("wGo"); b.disabled = true; b.textContent = "Searching… this takes about a minute";
      $("wsMsg").textContent = "Searching " + W.sources.length + " sources and reading the closest patents in full…";
      try {
        const ids = W.ids.toUpperCase().split(/[^A-Z0-9]+/).filter(x => x.length > 4);
        const [res, known] = await Promise.all([
          W.sources.length ? API.post("/api/search", { invention: W.inv, stealth: W.stealth, decoys: W.decoys, sources: W.sources }) : Promise.resolve({ patents: [], counts: {}, errors: [], queries: [] }),
          ids.length ? API.post("/api/fetch", { ids }) : Promise.resolve({ patents: [] })
        ]);
        W.errors = res.errors; W.queries = res.queries;
        known.patents.forEach(p => W.keep.add(p.id));
        const n = add(known.patents.concat(res.patents), Object.assign({}, res.counts, ids.length ? { numbers: known.patents.length } : {}));
        $("wsMsg").textContent = `${n} records found${res.queries.length ? ` with ${res.queries.length} queries: ${res.queries.map(q => "“" + q + "”").join(", ")}` : ""}.`;
      } catch (err) { $("wsMsg").textContent = "Search failed: " + err.message; }
      b.disabled = false; b.textContent = "Search again";
    });
    $("wImp").addEventListener("change", async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const t = await f.text();
        let recs;
        if (/\.json$/i.test(f.name)) { const j = JSON.parse(t); recs = Array.isArray(j) ? j : j.patents || []; }
        else recs = srv ? (await API.post("/api/csv", { text: t, name: f.name })).patents : CSVImport(t);
        recs.forEach(p => W.keep.add(p.id));
        const n = add(recs.map(p => Object.assign({ jur: [], status: "granted", cites: 0, family: 1, claim: [], source: f.name }, p)), { [f.name]: recs.length });
        $("wsMsg").textContent = `${n} records added from ${f.name}.`;
      } catch (err) { $("wsMsg").textContent = "Could not read " + f.name + ": " + err.message; }
    });
    drawFound();
    wizNav(body, { nextLabel: "Continue", onNext: () => { W.ids = $("wIds") ? $("wIds").value : W.ids; } });
  }
  function CSVImport(text) {
    // minimal CSV reader for the browser-only mode (Google Patents, Lens, Espacenet exports)
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; } else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    if (rows.length && /^search url/i.test(rows[0][0] || "")) rows.shift();
    const head = (rows.shift() || []).map(h => h.toLowerCase());
    const col = (r, ...ks) => { for (const k of ks) { const i = head.findIndex(h => h.includes(k)); if (i >= 0 && r[i]) return r[i]; } return ""; };
    return rows.filter(r => r.length > 2).map(r => {
      const id = col(r, "publication number", "lens id", "id", "number"), st = col(r, "legal status", "status").toLowerCase();
      return { id, title: col(r, "title"), abstract: col(r, "abstract"), claim: CS.splitClaim(col(r, "first claim", "claims", "claim")),
        assignee: col(r, "assignee", "applicant", "owner").split(/[,;]/)[0].trim(), filed: (col(r, "priority date", "earliest priority", "filing", "application date").match(/\d{4}-\d{2}-\d{2}/) || [""])[0],
        status: /inactive|expired|lapsed/.test(st) ? "lapsed" : /pend/.test(st) ? "pending" : "granted", jur: [(id.match(/^[A-Z]{2}/) || [""])[0]].filter(Boolean), url: col(r, "result link", "url") };
    }).filter(p => p.id && p.title);
  }
  function stepFinish(body) {
    const kept = (W.found || []).filter(p => W.keep.has(p.id));
    body.innerHTML = `
      <h1>Ready to map ${esc(W.inv.title)}</h1>
      <ul class="sumList">
        <li><b>${W.inv.features.length}</b> features</li>
        <li><b>${W.inv.markets.join(", ")}</b> markets</li>
        <li><b>${kept.length}</b> records kept${W.ours.size ? `, ${W.ours.size} marked as your own` : ""}</li>
        <li><b>${W.own.length}</b> earlier disclosure${W.own.length === 1 ? "" : "s"} entered</li>
      </ul>
      ${ST.ai && kept.length ? `<label class="chk"><input type="checkbox" id="wRev" checked> Let the local model read the 12 closest claims and grade them (a few minutes, runs in the background)</label>` : ""}
      ${!kept.length ? `<p class="note">No records yet. The case opens empty; add records from the Sources section or search again later.</p>` : ""}`;
    wizNav(body, {
      nextLabel: "Create the case and open the map",
      onNext: async () => {
        const b = $("wNext"); b.disabled = true; b.textContent = "Creating…";
        const own = W.own.map((o, k) => ({
          id: `OWN-${k + 1}`, own: true, status: "literature", title: `${o.title || W.inv.title} (${o.kind.toLowerCase()})`, assignee: "Your team",
          filed: o.date, jur: [], cites: 0, family: 1, url: o.url, source: o.kind,
          abstract: o.scope === "all" ? W.inv.summary + " " + W.inv.features.join(". ") : W.inv.summary,
          claim: o.scope === "all" ? W.inv.features.slice() : CS.splitClaim(W.inv.summary)
        }));
        const patents = own.concat(kept.map(p => W.ours.has(p.id) ? Object.assign({}, p, { own: true }) : p));
        const data = { invention: W.inv, patents, lexicon: {}, overrides: { disclose: {}, read: {}, notes: {} }, sourceLabel: Object.keys(W.counts).length ? "searched " + fmtD(new Date()) : "your records" };
        const A = analyse(data), ADV = CS.advise(A);
        const c = await API.post("/api/cases", { title: W.inv.title, data, stage: kept.length ? "review" : "draft", summary: summaryOf(A, ADV), docket: CS.docket(A, ADV).map(d => ({ at: CS.ymd(d.at), what: d.what, why: d.why, cost: d.cost, kind: d.kind })) });
        const review = $("wRev") && $("wRev").checked;
        W = null;
        location.hash = `#/case/${c.id}`;
        if (review) setTimeout(() => $("btnReview").click(), 800);
        return false;
      }
    });
  }

  // ---------------------------------------------------------------- case workspace
  async function caseView(id) {
    show("vCase");
    if (!CUR || CUR.id !== id) {
      let c;
      try { c = await API.get(`/api/cases/${id}`); } catch (e) { toast(e.message); return go("home"); }
      CUR = c;
      CaseView.open(c.data, { caseId: c.id, canEdit: canEdit(), onChange: queueSave, onPatent: recordComments });
    }
    $("caseTitle").textContent = CUR.title;
    $("stageSel").hidden = false;
    $("stageSel").disabled = !canEdit();
    $("stageSel").innerHTML = (ST.stages || Object.keys(STAGE_NAMES)).map(s => `<option value="${s}"${s === CUR.stage ? " selected" : ""}>${STAGE_NAMES[s] || s}</option>`).join("");
    $("btnTools").hidden = false;
    $("btnEdit").hidden = !canEdit();
    $("saveState").textContent = "";
  }
  function queueSave(state) {
    if (!CUR) return;
    $("saveState").textContent = "Unsaved changes";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow(state), 1200);
  }
  async function saveNow(state, note) {
    if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow(state, note), 800); return; }
    saving = true;
    $("saveState").textContent = "Saving…";
    try {
      const { A, ADV, docket } = CaseView.analysis;
      const r = await API.put(`/api/cases/${CUR.id}`, {
        version: CUR.version, data: state, note: note || "", title: state.invention.title,
        summary: summaryOf(A, ADV), docket: docket.map(d => ({ at: CS.ymd(d.at), what: d.what, why: d.why, cost: d.cost, kind: d.kind }))
      });
      CUR.version = r.version; CUR.data = state; CUR.title = state.invention.title;
      $("caseTitle").textContent = CUR.title;
      $("saveState").textContent = "Saved";
    } catch (e) {
      $("saveState").textContent = e.status === 409 ? "Not saved: changed elsewhere" : "Not saved";
      toast(e.message, 8000);
    }
    saving = false;
  }
  $("stageSel").addEventListener("change", async e => {
    try { await API.patch(`/api/cases/${CUR.id}`, { stage: e.target.value }); CUR.stage = e.target.value; toast("Stage set to " + STAGE_NAMES[CUR.stage] + "."); }
    catch (err) { toast(err.message); }
  });
  $("btnReport").addEventListener("click", () => { location.hash = `#/case/${CUR.id}/report`; });

  // team review panel
  $("btnTools").addEventListener("click", () => { $("panel").hidden = !$("panel").hidden; if (!$("panel").hidden) drawPanel(); });
  $("btnPanelX").addEventListener("click", () => { $("panel").hidden = true; });
  async function drawPanel() {
    const server = API.mode === "server";
    $("revWrap").hidden = !server;
    if (server) {
      team = await API.get("/api/team");
      $("revSel").innerHTML = `<option value="">Nobody yet</option>` + team.map(u => `<option value="${u.id}"${u.id === CUR.reviewer_id ? " selected" : ""}>${esc(u.name)} (${u.role})</option>`).join("");
      $("revSel").disabled = !canEdit();
    }
    $("askForm").hidden = !ST.ai; $("askNote").hidden = !!ST.ai || API.mode !== "server";
    drawComments();
    drawWatches();
    drawHistory();
  }
  $("revSel").addEventListener("change", async e => { await API.patch(`/api/cases/${CUR.id}`, { reviewer_id: +e.target.value || null }); CUR.reviewer_id = +e.target.value || null; toast("Reviewer set."); });
  async function drawComments() {
    const list = await API.get(`/api/cases/${CUR.id}/comments`);
    $("cmtList").innerHTML = list.length ? list.map(k => `<div class="cmt${k.resolved ? " done" : ""}"><b>${esc(k.name)}</b> <small>${ago(k.at)}${k.target !== "case" ? ` · on <a href="#" data-rec="${esc(k.target)}">${esc(k.target)}</a>` : ""}</small><p>${esc(k.body)}</p><button class="ghost small" data-res="${k.id}" data-v="${k.resolved ? 0 : 1}">${k.resolved ? "Reopen" : "Resolve"}</button></div>`).join("") : `<p class="note">No comments yet. Comment on the case here, or on a single record from its details.</p>`;
    $("cmtList").querySelectorAll("[data-res]").forEach(b => b.addEventListener("click", async () => { await API.patch(`/api/comments/${b.dataset.res}`, { resolved: +b.dataset.v }); drawComments(); }));
    $("cmtList").querySelectorAll("[data-rec]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); CaseView.openPatent(a.dataset.rec); }));
  }
  $("cmtForm").addEventListener("submit", async e => {
    e.preventDefault();
    const body = $("cmtIn").value.trim(); if (!body) return;
    await API.post(`/api/cases/${CUR.id}/comments`, { target: "case", body });
    $("cmtIn").value = ""; drawComments();
  });
  async function recordComments(p, box) {
    if (!CUR) return;
    const list = (await API.get(`/api/cases/${CUR.id}/comments`)).filter(k => k.target === p.id);
    box.innerHTML = `<h3>Comments on ${esc(p.id)}</h3>` + list.map(k => `<div class="cmt"><b>${esc(k.name)}</b> <small>${ago(k.at)}</small><p>${esc(k.body)}</p></div>`).join("") +
      `<form class="cmtForm"><textarea rows="2" placeholder="Add a comment for the team"></textarea><button class="ghost small">Post</button></form>`;
    box.querySelector("form").addEventListener("submit", async e => {
      e.preventDefault();
      const t = e.target.querySelector("textarea").value.trim(); if (!t) return;
      await API.post(`/api/cases/${CUR.id}/comments`, { target: p.id, body: t });
      recordComments(p, box);
    });
  }
  $("askForm").addEventListener("submit", async e => {
    e.preventDefault();
    const q = $("askIn").value.trim(); if (!q) return;
    const { A, ADV } = CaseView.analysis;
    const ctx = [`Invention: ${A.inv.title}. ${A.inv.summary}`, "Features: " + A.feats.map(f => `${f.id} ${f.text} (novelty ${Math.round(f.novel * 100)}%, closest ${f.best.id})`).join("; "),
      `Markets: ${A.inv.markets.join(", ")}. Patentability index ${A.index}/100.`,
      "Blockers: " + (A.blockers.map(p => `${p.id} (${p.assignee}, ${p.fto}, ends ${CS.ymd(p.expiry)}, in ${p.inMarket.join("/")}): ${p.title}. ${A.ov.notes[p.id] || ""}`).join(" | ") || "none"),
      "Pending to watch: " + (A.watch.map(p => `${p.id} (${p.assignee}): ${p.title}`).join(" | ") || "none"),
      ADV.grace ? "Own disclosure: " + ADV.grace.notes.join(" ") : "",
      "Protection fit: " + ADV.opts.map(o => `${o.name} ${o.fit}`).join(", "),
      "Closest records: " + [...A.pats].sort((a, b) => b.cover - a.cover).slice(0, 8).map(p => `${p.id} ${p.title} (${p.life}, covers ${Math.round(p.cover * 100)}%)`).join(" | ")].join("\n");
    $("askOut").hidden = false; $("askOut").textContent = "Thinking…";
    try { $("askOut").textContent = (await API.post("/api/ai/ask", { question: q, context: ctx })).text; }
    catch (err) { $("askOut").textContent = err.message; }
  });
  async function drawWatches() {
    if (API.mode !== "server") { $("watchBox").innerHTML = `<p class="note">Watches need the server.</p>`; return; }
    const ws = (await API.get("/api/watches")).filter(w => w.case_id === CUR.id);
    $("watchBox").innerHTML = (ws.length ? ws.map(w => `<div class="watch"><p>Every ${w.every_hours} h · ${esc(w.sources.join(", "))}<br><small>${w.last_run ? "Last run " + ago(w.last_run) : "Not run yet"} · ${w.active ? "on" : "paused"}</small></p>
      <span><button class="ghost small" data-run="${w.id}">Run now</button><button class="ghost small" data-act="${w.id}" data-v="${w.active ? 0 : 1}">${w.active ? "Pause" : "Resume"}</button><button class="ghost small" data-del="${w.id}">Delete</button></span></div>`).join("")
      : `<p class="note">Get an alert when a new patent or paper close to this case is published.</p>`) + (canEdit() ? `<button class="ghost small" id="wAddW">${ws.length ? "Add another watch" : "Watch this case"}</button>` : "");
    $("wAddW")?.addEventListener("click", async () => { await API.post("/api/watches", { case_id: CUR.id }); toast("Watch added. It runs once a day."); drawWatches(); });
    $("watchBox").querySelectorAll("[data-run]").forEach(b => b.addEventListener("click", async () => { b.disabled = true; b.textContent = "Running…"; try { const r = await API.post(`/api/watches/${b.dataset.run}/run`); toast(`${r.new} new record${r.new === 1 ? "" : "s"}.`); pollAlerts(); } catch (e) { toast(e.message); } drawWatches(); }));
    $("watchBox").querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", async () => { await API.patch(`/api/watches/${b.dataset.act}`, { active: +b.dataset.v }); drawWatches(); }));
    $("watchBox").querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => { await API.del(`/api/watches/${b.dataset.del}`); drawWatches(); }));
  }
  async function drawHistory() {
    const vs = await API.get(`/api/cases/${CUR.id}/versions`);
    $("histList").innerHTML = vs.slice(0, 25).map(v => `<div class="hrow"><span><b>v${v.version}</b> ${esc(v.name || "")} · ${ago(v.at)}${v.note ? " · " + esc(v.note) : ""}</span>${v.version !== CUR.version && canEdit() ? `<button class="ghost small" data-v="${v.version}">Restore</button>` : `<small>current</small>`}</div>`).join("");
    $("histList").querySelectorAll("[data-v]").forEach(b => b.addEventListener("click", async () => {
      const { data } = await API.get(`/api/cases/${CUR.id}/versions/${b.dataset.v}`);
      CaseView.commit(s => { Object.keys(s).forEach(k => delete s[k]); Object.assign(s, JSON.parse(JSON.stringify(data))); });
      clearTimeout(saveTimer); await saveNow(CaseView.state, `restored v${b.dataset.v}`);
      toast(`Restored version ${b.dataset.v} as a new version.`); drawHistory();
    }));
  }

  // ---------------------------------------------------------------- report
  async function reportView(id) {
    if (!CUR || CUR.id !== id) await caseView(id);
    show("vReport");
    CSReport.render($("vReport"), CUR, CaseView.analysis, { workspace: ME.workspace, by: ME.name });
  }

  // ---------------------------------------------------------------- portfolio
  const KINDS = [["patent", "Patent"], ["application", "Patent application"], ["design", "Design"], ["trademark", "Trademark"], ["copyright", "Copyright"], ["secret", "Trade secret"], ["domain", "Domain name"]];
  async function portfolioView() {
    show("vPortfolio");
    const v = $("vPortfolio");
    const [assets, cases] = await Promise.all([API.get("/api/assets"), API.get("/api/cases")]);
    const rows = assets.map(a => ({ a, due: nextDue(a) })).sort((x, y) => (x.due ? x.due.at : 9e15) - (y.due ? y.due.at : 9e15));
    const soon = rows.filter(r => r.due && r.due.at <= CS.addMonths(new Date(), 3)).length;
    const total = assets.reduce((s, a) => s + (+a.value || 0), 0);
    const filedCases = cases.filter(c => ["filed", "granted", "licensed"].includes(c.stage) && !assets.some(a => a.case_id === c.id));
    v.innerHTML = `
      <div class="homeHead"><div><h1>Portfolio</h1><p class="lede">Every right you hold, with the next renewal or maintenance date. Dates follow common office rules and are indicative; check each office's record.</p></div>
        ${canEdit() ? `<button class="primary big" id="pAdd">Add a right</button>` : ""}</div>
      <div class="kpis"><div class="kpi"><b>${assets.length}</b><span>Rights held</span></div><div class="kpi${soon ? " hot" : ""}"><b>${soon}</b><span>Renewals in 3 months</span></div>
        <div class="kpi"><b>${inr(total)}</b><span>Book value you entered</span></div><div class="kpi"><b>${new Set(assets.map(a => a.jur).filter(Boolean)).size}</b><span>Jurisdictions</span></div></div>
      ${filedCases.length && canEdit() ? `<div class="hint">Cases marked filed or granted but not yet here: ${filedCases.map(c => `<button class="ghost small" data-fromcase="${c.id}">${esc(c.title)}</button>`).join(" ")}</div>` : ""}
      <div class="scroll"><table class="tbl stack"><thead><tr><th>Right</th><th>Kind</th><th>Number</th><th>Where</th><th>Filed</th><th>Status</th><th>Next due</th><th>Ends</th><th>Value</th></tr></thead>
      <tbody>${rows.length ? rows.map(({ a, due }) => `<tr data-id="${a.id}" class="${canEdit() ? "click" : ""}"><td><b>${esc(a.title)}</b>${a.case_id ? `<br><a href="#/case/${a.case_id}" class="note">open case</a>` : ""}</td><td>${esc((KINDS.find(k => k[0] === a.kind) || [0, a.kind])[1])}</td><td>${esc(a.number)}</td><td>${esc(a.jur)}</td><td>${fmtD(a.filed)}</td><td>${esc(a.status)}</td>
        <td${due && due.at <= CS.addMonths(new Date(), 3) ? ' class="hotc"' : ""}>${due ? `${fmtD(due.at)}<br><small>${esc(due.what)}</small>` : "–"}</td><td>${fmtD(a.expires)}</td><td>${a.value ? inr(a.value) : "–"}</td></tr>`).join("") : `<tr><td colspan="9" class="note">No rights recorded yet.</td></tr>`}</tbody></table></div>`;
    const edit = (a = {}) => formDialog({
      title: a.id ? "Edit right" : "Add a right", values: a,
      fields: [{ k: "title", label: "Title", required: true }, { k: "kind", label: "Kind", type: "select", options: KINDS },
        { k: "number", label: "Application or registration number" }, { k: "jur", label: "Jurisdiction (IN, US, EP …)" },
        { k: "filed", label: "Filing date", type: "date" }, { k: "granted", label: "Grant or registration date", type: "date" },
        { k: "expires", label: "Ends", type: "date" }, { k: "status", label: "Status", type: "select", options: [["pending", "Pending"], ["granted", "Granted or registered"], ["opposed", "Opposed"], ["lapsed", "Lapsed"], ["expired", "Expired"]] },
        { k: "value", label: "Book value, ₹", type: "number" }, { k: "case_id", label: "Linked case", type: "select", options: [["", "None"]].concat(cases.map(c => [c.id, c.title])) },
        { k: "notes", label: "Notes", type: "textarea" }],
      onSave: async o => { o.case_id = o.case_id ? +o.case_id : null; o.jur = (o.jur || "").toUpperCase(); if (!o.expires && o.filed && ["patent", "application"].includes(o.kind)) o.expires = CS.ymd(CS.addMonths(CS.parseDate(o.filed), 240)); a.id ? await API.put(`/api/assets/${a.id}`, o) : await API.post("/api/assets", o); },
      onDelete: a.id ? async () => { await API.del(`/api/assets/${a.id}`); } : null
    }).then(r => r && portfolioView());
    $("pAdd")?.addEventListener("click", () => edit());
    v.querySelectorAll("tr.click").forEach(tr => tr.addEventListener("click", e => { if (!e.target.closest("a")) edit(assets.find(a => a.id === +tr.dataset.id)); }));
    v.querySelectorAll("[data-fromcase]").forEach(b => b.addEventListener("click", () => {
      const c = cases.find(x => x.id === +b.dataset.fromcase);
      edit({ title: c.title, kind: c.stage === "granted" ? "patent" : "application", jur: "IN", status: c.stage === "granted" ? "granted" : "pending", case_id: c.id, filed: CS.ymd(new Date()) });
    }));
  }

  // ---------------------------------------------------------------- licensing deals
  const DSTAGES = [["prospect", "Prospects"], ["contacted", "Contacted"], ["nda", "Under NDA"], ["term-sheet", "Term sheet"], ["signed", "Signed"], ["lost", "Lost"]];
  async function dealsView() {
    show("vDeals");
    const v = $("vDeals");
    const [deals, cases] = await Promise.all([API.get("/api/deals"), API.get("/api/cases")]);
    const signed = deals.filter(d => d.stage === "signed");
    v.innerHTML = `
      <div class="homeHead"><div><h1>Licensing</h1><p class="lede">Track who could pay to use your inventions, from first prospect to signed licence. Claimscape suggests prospects from the owners circling each case.</p></div>
        ${canEdit() ? `<span><button class="ghost" id="dSuggest">Suggest prospects from a case</button> <button class="primary big" id="dAdd">Add a deal</button></span>` : ""}</div>
      <div class="kpis"><div class="kpi"><b>${deals.filter(d => !["signed", "lost"].includes(d.stage)).length}</b><span>Open deals</span></div><div class="kpi"><b>${signed.length}</b><span>Signed</span></div>
        <div class="kpi"><b>${inr(signed.reduce((s, d) => s + (+d.upfront || 0), 0))}</b><span>Upfront fees signed</span></div></div>
      <div class="kanban">${DSTAGES.map(([k, n]) => `<div class="col" data-stage="${k}"><h3>${n} <small>${deals.filter(d => d.stage === k).length}</small></h3>
        ${deals.filter(d => d.stage === k).map(d => `<div class="deal" draggable="${canEdit()}" data-id="${d.id}"><b>${esc(d.party)}</b><span>${esc((cases.find(c => c.id === d.case_id) || {}).title || "No case")}</span>
          <small>${esc(d.kind)}${d.royalty ? ` · ${d.royalty}% royalty` : ""}${d.upfront ? ` · ${inr(d.upfront)} upfront` : ""}</small>
          ${d.next_step ? `<small class="${CS.parseDate(d.next_date) && CS.parseDate(d.next_date) < new Date() ? "hotc" : ""}">Next: ${esc(d.next_step)}${d.next_date ? ", " + fmtD(d.next_date) : ""}</small>` : ""}</div>`).join("")}</div>`).join("")}</div>`;
    const edit = (d = {}) => formDialog({
      title: d.id ? "Edit deal" : "Add a deal", values: Object.assign({ stage: "prospect", kind: "licence-out" }, d),
      fields: [{ k: "party", label: "Company or person", required: true }, { k: "case_id", label: "Case", type: "select", options: [["", "None"]].concat(cases.map(c => [c.id, c.title])) },
        { k: "kind", label: "Kind", type: "select", options: [["licence-out", "We license out"], ["licence-in", "We license in"], ["cross-licence", "Cross-licence"], ["assignment", "Sale or assignment"], ["joint-development", "Joint development"]] },
        { k: "stage", label: "Stage", type: "select", options: DSTAGES }, { k: "royalty", label: "Royalty, %", type: "number", step: "0.1" }, { k: "upfront", label: "Upfront fee, ₹", type: "number" },
        { k: "next_step", label: "Next step" }, { k: "next_date", label: "By", type: "date" }, { k: "notes", label: "Notes", type: "textarea" }],
      onSave: async o => { o.case_id = o.case_id ? +o.case_id : null; d.id ? await API.put(`/api/deals/${d.id}`, o) : await API.post("/api/deals", o); },
      onDelete: d.id ? async () => { await API.del(`/api/deals/${d.id}`); } : null
    }).then(r => r && dealsView());
    $("dAdd")?.addEventListener("click", () => edit());
    v.querySelectorAll(".deal").forEach(el => {
      el.addEventListener("click", () => canEdit() && edit(deals.find(d => d.id === +el.dataset.id)));
      el.addEventListener("dragstart", e => e.dataTransfer.setData("text/plain", el.dataset.id));
    });
    v.querySelectorAll(".col").forEach(col => {
      col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("over"); });
      col.addEventListener("dragleave", () => col.classList.remove("over"));
      col.addEventListener("drop", async e => { e.preventDefault(); await API.put(`/api/deals/${e.dataTransfer.getData("text/plain")}`, { stage: col.dataset.stage }); dealsView(); });
    });
    $("dSuggest")?.addEventListener("click", async () => {
      const live = cases.filter(c => !c.archived);
      if (!live.length) return toast("Create a case first.");
      await formDialog({
        title: "Suggest licensing prospects", saveLabel: "Add prospects",
        fields: [{ k: "case", label: "From which case?", type: "select", options: live.map(c => [c.id, c.title]) },
          { type: "html", html: `<p class="note">Owners whose filings sit close to the case but do not block it, and active filers nearby, are the likeliest licensees. Companies come first; state and military bodies are left out. Each is added as a prospect you can edit; screen every party against sanctions and export-control lists before contact.</p>` }],
        onSave: async o => {
          const c = await API.get(`/api/cases/${o.case}`);
          const A = analyse(c.data);
          const have = new Set(deals.filter(d => d.case_id === c.id).map(d => d.party.toLowerCase()));
          const firm = n => /\b(ltd|limited|inc|corp|corporation|co|gmbh|ag|sa|s\.a\.|llc|plc|bv|kk|oy|ab|spa|pvt|technolog|systems|electronics|industries)\b/i.test(n);
          const state = n => /\b(army|military|defen[cs]e|liberation|ministry|government)\b/i.test(n);
          const picks = A.players.filter(p => ["Licensee prospect", "Neighbour", "Racing you"].includes(p.role) && !/your team/i.test(p.name) && !state(p.name) && !have.has(p.name.toLowerCase()))
            .sort((x, y) => (firm(y.name) - firm(x.name)) || (y.ids.length - x.ids.length)).slice(0, 6);
          for (const p of picks) await API.post("/api/deals", { party: p.name, case_id: c.id, kind: "licence-out", stage: "prospect", next_step: "Screen against sanctions and export-control lists, then find the licensing contact", notes: `${p.role}: ${p.ids.length} related record(s), e.g. ${p.ids.slice(0, 3).join(", ")}.${firm(p.name) ? "" : " A university or institute: consider a research or joint-development agreement rather than a commercial licence."}` });
          toast(`${picks.length} prospect${picks.length === 1 ? "" : "s"} added.`);
        }
      });
      dealsView();
    });
  }

  // ---------------------------------------------------------------- team and settings
  async function teamView() {
    show("vTeam");
    const v = $("vTeam");
    const server = API.mode === "server";
    const owner = ME.role === "owner";
    const admin = !!ME.admin;
    const [members, cfg, aiS, invites] = server ? await Promise.all([API.get("/api/team"), admin ? API.get("/api/settings") : {}, API.get("/api/ai/status").catch(() => ({ up: false })), owner ? API.get("/api/team/invites") : []]) : [[], {}, { up: false }, []];
    v.innerHTML = `
      <div class="homeHead"><div><h1>Team and settings</h1><p class="lede">${server ? `Workspace: ${esc(ME.workspace)}` : "This page is running without the server, in this browser only."}</p></div></div>
      ${server ? `
      <h2>People</h2>
      <div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last sign-in</th><th></th></tr></thead><tbody>
        ${members.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${owner && m.id !== ME.id ? `<select data-role="${m.id}">${["owner", "editor", "viewer"].map(r => `<option${r === m.role ? " selected" : ""}>${r}</option>`).join("")}</select>` : esc(m.role)}</td><td>${m.last_login ? ago(m.last_login) : "never"}</td><td>${owner && m.id !== ME.id ? `<button class="ghost small" data-rm="${m.id}">Remove</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="note">Owners manage people and settings. Editors work on cases, the portfolio and deals. Viewers read and comment.</p>
      ${invites.length ? `<h2>Invitations not yet used</h2><div class="scroll"><table class="tbl"><thead><tr><th>Email</th><th>Role</th><th>Expires</th><th></th></tr></thead><tbody>
        ${invites.map(i => `<tr><td>${esc(i.email)}</td><td>${esc(i.role)}</td><td>${esc(new Date(i.expires * 1000).toLocaleDateString())}</td><td><button class="ghost small" data-revoke="${i.id}">Withdraw</button></td></tr>`).join("")}</tbody></table></div>` : ""}
      ${owner ? `<button class="ghost" id="tAdd">Invite a person</button>` : ""}
      ${owner && !admin ? `<h2>Data sources and AI</h2><p class="note">This server's administrator runs the patent and paper databases and the AI model for every workspace. Ask them if a source you need is missing.</p>` : ""}
      ${admin ? `
      <h2>Data sources</h2>
      <div class="srcCards">${ST.sources.map(s => `<div class="srcCard"><b>${esc(s.name)}</b> <span class="chip">${s.kind === "paper" ? "papers" : "patents"}</span><p class="note">${esc(s.about)}</p>
        ${s.needs.length ? s.needs.map(k => (cfg._env || []).includes(k) ? `<label>${esc(k.replace(/_/g, " "))} <input type="password" disabled placeholder="Set by the server environment"></label>` : `<label>${esc(k.replace(/_/g, " "))} <input type="password" data-key="${k}" placeholder="${cfg[k] ? "Set; type to replace" : "Not set"}" autocomplete="off"></label>`).join("") : ""}
        <label class="chk"><input type="checkbox" data-on="${s.key}"${cfg[s.key] !== false ? " checked" : ""}> Use it</label></div>`).join("")}</div>
      <p class="note">Keys entered here are kept in <code>config.json</code> on the server and never sent to browsers. On a shared or hosted server, set them as environment variables instead (for example <code>CLAIMSCAPE_LENS_TOKEN</code>); those win and cannot be changed from this page.</p>
      <label>Contact email for OpenAlex and Crossref (optional; gives faster service) <input id="sMail" type="email" value="${esc(cfg.contact_email || "")}"></label>
      <h2>Local model</h2>
      <p class="note">Claimscape's AI runs on a model you host (llama.cpp, llama-swap, vLLM or Ollama), so descriptions never go to a cloud service. Status: <b>${aiS.up ? "reachable" : "not reachable"}</b>${aiS.models && aiS.models.length ? ` · models: ${esc(aiS.models.join(", "))}` : ""}.</p>
      <div class="row3"><label>Address <input id="sLlm" value="${esc(cfg.llm_base_url || "")}"></label><label>Model <input id="sModel" value="${esc(cfg.llm_model || "")}"></label><label>Hours between watch runs <input id="sWatch" type="number" min="1" value="${cfg.watch_interval_hours || 24}"></label></div>
      <button class="primary" id="sSave">Save settings</button> <span id="sMsg" class="note"></span>` : ""}` : `
      <div class="hint"><p><b>To work as a team</b>, run the server on a machine everyone can reach:</p><pre>python -m claimscape</pre><p>It adds accounts and roles, search across patent and paper databases, the local model, watches and alerts, and an audit trail. Cases made here stay in this browser.</p></div>
      <button class="ghost" id="tReset">Clear this browser's Claimscape data</button>`}`;
    $("tReset")?.addEventListener("click", () => { if (confirm("Delete every case, right and deal stored in this browser? This cannot be undone.")) { API.resetDemo(); location.hash = "#/home"; location.reload(); } });
    $("tAdd")?.addEventListener("click", async () => {
      let res = null, who = "";
      await formDialog({
        title: "Invite a person", saveLabel: "Make the link",
        fields: [{ k: "email", label: "Email", type: "email", required: true }, { k: "role", label: "Role", type: "select", options: [["editor", "Editor"], ["viewer", "Viewer"], ["owner", "Owner"]] }],
        onSave: async o => { who = o.email; res = await API.post("/api/team", o); }
      });
      if (res && res.invite_url) await showInvite(res.invite_url, who);
      teamView();
    });
    v.querySelectorAll("[data-revoke]").forEach(b => b.addEventListener("click", async () => { await API.del(`/api/team/invites/${b.dataset.revoke}`); teamView(); }));
    v.querySelectorAll("[data-role]").forEach(s => s.addEventListener("change", async () => { await API.patch(`/api/team/${s.dataset.role}`, { role: s.value }); toast("Role changed."); }));
    v.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", async () => { if (confirm("Remove this person from the workspace?")) { await API.del(`/api/team/${b.dataset.rm}`); teamView(); } }));
    $("sSave")?.addEventListener("click", async () => {
      const body = { contact_email: $("sMail").value, llm_base_url: $("sLlm").value, llm_model: $("sModel").value, watch_interval_hours: +$("sWatch").value || 24 };
      v.querySelectorAll("[data-key]").forEach(i => { if (i.value) body[i.dataset.key] = i.value; });
      v.querySelectorAll("[data-on]").forEach(i => { body[i.dataset.on] = i.checked; });
      try {
        await API.put("/api/settings", body);
        ST = Object.assign(await API.init(), { ai: (await API.get("/api/ai/status")).up });
        CaseView.setServer(ST);
        toast("Settings saved."); teamView();
      } catch (e) { $("sMsg").textContent = e.message; }
    });
  }

  // ---------------------------------------------------------------- client workspaces (server administrator)
  async function clientsView() {
    show("vClients");
    const v = $("vClients");
    const list = await API.get("/api/admin/clients");
    const host = ST.hosted ? "" : `<div class="hint"><p>This server has no public address set, so invitation links use the address you opened it on. Set <code>public_url</code> (or <code>CLAIMSCAPE_PUBLIC_URL</code>) when it is hosted.</p></div>`;
    v.innerHTML = `
      <div class="homeHead"><div><h1>Client workspaces</h1><p class="lede">Each client company gets a private workspace. Its owner invites their own people. Here you see only names and counts, never a client's cases.</p></div>
        <button class="primary" id="cNew">Add a client</button></div>${host}
      <div class="scroll"><table class="tbl"><thead><tr><th>Company</th><th>People</th><th>Cases</th><th>Invitations open</th><th>Last active</th><th>Created</th><th></th></tr></thead><tbody>
      ${list.map(w => `<tr class="${w.disabled ? "muted" : ""}"><td><b>${esc(w.name)}</b>${w.name === ME.workspace ? ` <span class="chip">you are here</span>` : ""}${w.disabled ? ` <span class="chip">disabled</span>` : ""}</td>
        <td>${w.members}</td><td>${w.cases}</td><td>${w.open_invites}</td><td>${w.last_active ? ago(w.last_active) : "never"}</td><td>${esc(new Date(w.created * 1000).toLocaleDateString())}</td>
        <td class="nowrap">${w.disabled ? "" : `<button class="ghost small" data-inv="${w.id}" data-name="${esc(w.name)}">Invite</button> `}${w.name === ME.workspace ? "" : `<button class="ghost small" data-dis="${w.id}" data-off="${w.disabled ? 0 : 1}">${w.disabled ? "Enable" : "Disable"}</button>`}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="note">Disabling a workspace signs its people out and blocks it; nothing is deleted. To remove a client's data for good, ask on the server (it is not offered here, so it cannot happen by a slip).</p>`;
    $("cNew").addEventListener("click", async () => {
      let res = null, who = "";
      await formDialog({
        title: "Add a client company", saveLabel: "Create and make the link",
        fields: [{ k: "name", label: "Company name", required: true }, { k: "owner_email", label: "Email of the person who will own it", type: "email", required: true }],
        onSave: async o => { who = o.owner_email; res = await API.post("/api/admin/clients", o); }
      });
      if (res) await showInvite(res.invite_url, who);
      clientsView();
    });
    v.querySelectorAll("[data-inv]").forEach(b => b.addEventListener("click", async () => {
      let res = null, who = "";
      await formDialog({
        title: `Invite someone to ${b.dataset.name}`, saveLabel: "Make the link",
        fields: [{ k: "email", label: "Email", type: "email", required: true }, { k: "role", label: "Role", type: "select", options: [["owner", "Owner"], ["editor", "Editor"], ["viewer", "Viewer"]] }],
        onSave: async o => { who = o.email; res = await API.post(`/api/admin/clients/${b.dataset.inv}/invite`, o); }
      });
      if (res) await showInvite(res.invite_url, who);
      clientsView();
    }));
    v.querySelectorAll("[data-dis]").forEach(b => b.addEventListener("click", async () => {
      const off = b.dataset.off === "1";
      if (off && !confirm("Disable this client's workspace? Its people are signed out and cannot sign in until you enable it again. Nothing is deleted.")) return;
      await API.patch(`/api/admin/clients/${b.dataset.dis}`, { disabled: off });
      clientsView();
    }));
  }

  // ---------------------------------------------------------------- activity
  async function activityView() {
    show("vActivity");
    const v = $("vActivity");
    if (API.mode !== "server") {
      const led = await API.get("/api/ledger");
      v.innerHTML = `<h1>Activity</h1>` + (led.length
        ? `<p class="lede">Every request this page sent to a paper database, with exactly what was sent. Your cases never leave this browser.</p><div class="ledger tall">${led.map(l => `<div><b>${esc(new Date(l.at * 1000).toLocaleString())}</b> → ${esc(l.host)} · ${esc(l.what)}<br><span class="note">${esc(l.sent)}</span></div>`).join("")}</div>`
        : `<p class="lede">Nothing has left this browser yet. Only a paper search sends anything: a few keywords per feature, listed here when it happens.</p>`);
      return;
    }
    const [led, aud] = await Promise.all([API.get("/api/ledger"), ME.role === "owner" ? API.get("/api/audit") : Promise.resolve([])]);
    v.innerHTML = `<h1>Activity</h1>
      <p class="lede">Every request that left your server, with exactly what was sent, and who did what in the workspace.</p>
      <div class="two"><div><h2>Outbound requests</h2><div class="ledger tall">${led.length ? led.map(l => `<div><b>${esc(new Date(l.at * 1000).toLocaleString())}</b> → ${esc(l.host)} · ${esc(l.what)}${l.name ? " · " + esc(l.name) : ""}<br><span class="note">${esc(l.sent)}</span></div>`).join("") : "<div>Nothing yet.</div>"}</div></div>
      ${ME.role === "owner" ? `<div><h2>Audit trail</h2><div class="ledger tall">${aud.map(a => `<div><b>${esc(new Date(a.at * 1000).toLocaleString())}</b> ${esc(a.name || "system")} · ${esc(a.action)}<br><span class="note">${esc(a.detail)}</span></div>`).join("")}</div></div>` : ""}</div>`;
  }

  window.CSShell = { go, toast, analyse, summaryOf };
  boot().catch(e => { document.body.insertAdjacentHTML("afterbegin", `<p class="err" style="padding:20px">Claimscape could not start: ${esc(e.message)}</p>`); });
})();
