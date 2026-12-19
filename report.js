/* Claimscape case report: one printable page with the findings, the route and the records behind them. */
(function () {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtD = d => d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "–";
  const inr = n => "₹" + Math.round(n || 0).toLocaleString("en-IN");
  const crore = n => n >= 1 ? `₹${n.toFixed(1)} crore` : `₹${Math.round(n * 100)} lakh`;
  const TIER = { critical: "Likely blocks", serious: "Could block", warning: "Close call", watch: "Watch", elsewhere: "Outside your markets", clear: "Clear", free: "Free to use" };
  const G = ["✗", "≈", "✓"];

  function build(meta, an, who) {
    const { A, ADV, docket } = an;
    const inv = A.inv, v = CS.value(A, inv.value || { base: 100, growth: 10, royalty: 3, share: 10, discount: 15, years: 10 });
    const top = A.blockers[0];
    const head = !A.pats.length ? "No prior art has been loaded for this case yet, so nothing below has been checked against existing patents or papers." : top ? `${top.id}, held by ${top.assignee}, ${top.fto === "warning" ? "comes close to" : "could block"} this design in ${top.inMarket.join(", ")} until ${top.expiry.getFullYear()}.`
      : A.watch.length ? `No granted patent blocks this design in ${inv.markets.join(", ")}; ${A.watch.length} pending application${A.watch.length > 1 ? "s" : ""} could.` : `No live patent in ${inv.markets.join(", ")} reads on this design.`;
    const claim = document.getElementById("claimText") ? document.getElementById("claimText").textContent : CS.draftClaim(A).text;
    const closest = [...A.pats].sort((x, y) => Math.max(y.cover, y.read) - Math.max(x.cover, x.read));
    const recRow = p => `<tr><td><b>${esc(p.id)}</b>${p.own ? " (yours)" : ""}</td><td>${esc(p.title)}</td><td>${esc(p.assignee)}</td><td>${esc(p.filed || "")}</td><td>${p.life === "paper" ? "paper" : esc(p.life)}</td><td>${esc((p.jur || []).join(" "))}</td><td>${Math.round(p.cover * 100)}%</td><td>${Math.round(p.read * 100)}%</td></tr>`;
    const ftoBlock = p => `<div class="rBlock"><h4>${esc(p.id)} · ${esc(p.title)}</h4>
      <p class="rMeta">${esc(p.assignee)} · priority ${esc(p.filed || "?")} · ${esc(p.life)} · ends about ${fmtD(p.expiry)} · in your markets: ${esc(p.inMarket.join(", ") || "none")} · <b>${TIER[p.fto]}</b></p>
      <table class="rT"><thead><tr><th>#</th><th>Claim 1 element</th><th>In your product</th></tr></thead><tbody>${p.elements.map((e, k) => `<tr><td>e${k + 1}</td><td>${esc(e.text)}</td><td class="g${e.g}">${G[e.g]} ${["absent", "similar", "present"][e.g]}${e.manual ? " (reviewed)" : ""}</td></tr>`).join("")}</tbody></table>
      ${A.ov.notes[p.id] ? `<p><b>Review note.</b> ${esc(A.ov.notes[p.id])}</p>` : ""}
      ${p.escape && p.escape.moves.length ? `<p><b>Ways round it.</b></p><ol>${p.escape.moves.map(m => `<li>${esc(m)}</li>`).join("")}</ol>` : ""}</div>`;
    return `<article class="rDoc">
      <header class="rCover">
        <p class="rKicker">Intellectual property screening report</p>
        <h1>${esc(inv.title)}</h1>
        <p>${esc(who.workspace || "")} · prepared ${fmtD(new Date())}${who.by && who.by !== "You" ? " by " + esc(who.by) : ""} · stage: ${esc(meta.stage || "draft")} · case version ${meta.version || 1}</p>
        <p class="rWarn">A screening view built from public records and text matching, with any reviewer grades shown. It is not a legal opinion. Filing, clearance and licensing decisions need a registered patent agent or attorney.</p>
      </header>

      <section><h2>1. Summary</h2>
        <div class="rVerdict"><div class="rIdx"><b>${A.pats.length ? A.index : "–"}</b><span>/100 patentability</span></div><div><p class="rHead">${esc(head)}</p>
        <ul>
          <li>Markets: ${esc(inv.markets.join(", "))}. ${A.blockers.length} live patent${A.blockers.length === 1 ? "" : "s"} to clear, ${A.watch.length} pending to watch.${A.clearSky ? ` Clear of serious blockers from ${fmtD(A.clearSky)}.` : ""}</li>
          <li>${A.core.length ? `New ground: ${A.core.map(f => f.id).join(", ")} have no close prior record.` : "Every feature has a near neighbour; a patent would rest on the combination."}</li>
          ${ADV.grace ? `<li>Your own earlier disclosure (${fmtD(ADV.grace.date)}) is prior art against you outside the US. US grace period ${ADV.grace.daysLeft > 0 ? `ends ${fmtD(ADV.grace.usBy)} (${ADV.grace.daysLeft} days left)` : "has ended"}.</li>` : ""}
          <li>Best fit: ${esc(ADV.opts[0].name)} (${ADV.opts[0].fit}/100), then ${esc(ADV.opts[1].name)} (${ADV.opts[1].fit}/100).</li>
          <li>Licensing value (relief from royalty, risk-weighted): about ${crore(v.risked)}.</li>
        </ul></div></div>
        <h3>Next three actions</h3>
        <ol>${docket.slice(0, 3).map(d => `<li><b>${fmtD(d.at)}: ${esc(d.what)}.</b> ${esc(d.why)}</li>`).join("")}</ol>
      </section>

      <section><h2>2. The invention</h2><p>${esc(inv.summary)}</p>
        <table class="rT"><thead><tr><th>Feature</th><th>Text</th><th>Novelty</th><th>Closest record</th></tr></thead>
        <tbody>${A.feats.map(f => `<tr><td><b>${f.id}</b></td><td>${esc(f.text)}</td><td>${Math.round(f.novel * 100)}%${f.grade === 0 ? " (new)" : ""}</td><td>${esc(f.best.id || "–")}</td></tr>`).join("")}</tbody></table>
      </section>

      <section><h2>3. Freedom to operate</h2>
        <p>A product infringes a claim only if it has every element of that claim. Each table reads claim 1 of a live patent or pending application in your markets against your design.</p>
        ${A.blockers.length + A.watch.length ? A.blockers.concat(A.watch).map(ftoBlock).join("") : "<p>No live patent or pending application in your markets reads on the design.</p>"}
      </section>

      ${ADV.grace ? `<section><h2>4. Your own earlier disclosure</h2><ul>${ADV.grace.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul></section>` : ""}

      <section><h2>${ADV.grace ? 5 : 4}. Protection and filing route</h2>
        <table class="rT"><thead><tr><th>Instrument</th><th>Fit</th><th>Why</th><th>Indicative cost</th></tr></thead><tbody>${ADV.opts.map(o => `<tr><td>${esc(o.name)}</td><td>${o.fit}</td><td>${esc(o.why.join(" "))}</td><td>${o.cost ? inr(o.cost) : "nil"}</td></tr>`).join("")}</tbody></table>
        <h3>Route</h3>
        <table class="rT"><thead><tr><th>When</th><th>Step</th><th>Detail</th><th>Cost</th></tr></thead><tbody>${ADV.route.map(r => `<tr><td>${fmtD(r.at)}</td><td>${esc(r.label)}</td><td>${esc(r.detail)}</td><td>${r.cost ? inr(r.cost) : "–"}</td></tr>`).join("")}</tbody></table>
        <h3>Draft claim</h3><pre class="rClaim">${esc(claim)}</pre>
      </section>

      <section><h2>${ADV.grace ? 6 : 5}. Value</h2>
        <p>Relief-from-royalty: a ${inv.value ? inv.value.royalty : 3}% royalty on ${inv.value ? inv.value.share : 10}% of a ${crore(inv.value ? inv.value.base : 100)} yearly base growing ${inv.value ? inv.value.growth : 10}% a year, over ${v.yearsN} years, discounted at ${inv.value ? inv.value.discount : 15}%:
        <b>${crore(v.npv)}</b> before risk, <b>${crore(v.risked)}</b> after weighting by an estimated ${Math.round(v.pGrant * 100)}% chance of grant.</p>
        <p>Owners near this ground: ${A.players.slice(0, 8).map(p => `${esc(p.name)} (${esc(p.role.toLowerCase())})`).join(", ") || "none"}.</p>
      </section>

      <section><h2>${ADV.grace ? 7 : 6}. Action docket</h2>
        <table class="rT"><thead><tr><th>Date</th><th>Action</th><th>Why</th><th>Cost</th></tr></thead><tbody>${docket.map(d => `<tr><td>${fmtD(d.at)}</td><td>${esc(d.what)}</td><td>${esc(d.why)}</td><td>${d.cost ? inr(d.cost) : "–"}</td></tr>`).join("")}</tbody></table>
        <p>Total about ${inr(docket.reduce((s, d) => s + (d.cost || 0), 0))}. Costs are indicative Indian official fees and typical professional fees.</p>
      </section>

      <section><h2>${ADV.grace ? 8 : 7}. Records reviewed</h2>
        <p>${A.pats.length} records. "Covers" is the share of your features a record discloses; "reads" is the share of its claim 1 found in your design.</p>
        <table class="rT small"><thead><tr><th>Record</th><th>Title</th><th>Owner or authors</th><th>Priority or date</th><th>Status</th><th>Where</th><th>Covers</th><th>Reads</th></tr></thead><tbody>${closest.map(recRow).join("")}</tbody></table>
      </section>

      <section><h2>Method and limits</h2>
        <ul>
          <li>Text is matched on word stems, weighted towards distinctive words and word pairs; disclosed means at least half of a feature's weighted content in one passage, similar at least 30%.</li>
          <li>Patentability index = 45% how little the closest record covers, 35% how little the best pair covers, 20% features with no close record.</li>
          <li>Freedom to operate follows the all-elements rule on claim 1 only; other independent claims, equivalents and claim construction need an attorney's reading.</li>
          <li>Terms use the stated expiry where the record has one, otherwise 20 years from filing. Fees and dates are indicative.</li>
          <li>Machine translations of non-English records can lose detail.</li>
        </ul>
      </section>
    </article>`;
  }

  function markdown(meta, an) {
    const { A, ADV, docket } = an;
    const L = [`# ${A.inv.title}: IP screening report`, "", `Prepared ${fmtD(new Date())}. Screening view, not a legal opinion.`, "",
      `Patentability index: ${A.index}/100. Markets: ${A.inv.markets.join(", ")}.`, "", "## Freedom to operate", ""];
    A.blockers.concat(A.watch).forEach(p => L.push(`- **${p.id}** (${p.assignee}), ${TIER[p.fto]}, ends ${fmtD(p.expiry)}: ${p.title}. ${A.ov.notes[p.id] || ""}`));
    if (!A.blockers.length && !A.watch.length) L.push("- Nothing in your markets reads on the design.");
    if (ADV.grace) { L.push("", "## Own disclosure", ""); ADV.grace.notes.forEach(n => L.push("- " + n)); }
    L.push("", "## Features", "", "| Feature | Novelty | Closest |", "|---|---|---|");
    A.feats.forEach(f => L.push(`| ${f.id} ${f.text.replace(/\|/g, "/")} | ${Math.round(f.novel * 100)}% | ${f.best.id || "-"} |`));
    L.push("", "## Action docket", "", "| Date | Action | Why | Cost |", "|---|---|---|---|");
    docket.forEach(d => L.push(`| ${CS.ymd(d.at)} | ${d.what} | ${d.why.replace(/\|/g, "/")} | ${d.cost ? inr(d.cost) : "-"} |`));
    return L.join("\n");
  }

  window.CSReport = {
    render(el, meta, an, who) {
      el.innerHTML = `<div class="rBar noprint"><a class="ghost btn" href="#/case/${meta.id}">Back to the case</a><span class="sp"></span>
        <button class="ghost" id="rMd">Download Markdown</button><button class="ghost" id="rHtml">Download HTML</button><button class="primary" id="rPrint">Print or save as PDF</button></div>` + build(meta, an, who);
      const name = (an.A.inv.title || "case").replace(/[^\w]+/g, "-").slice(0, 60).toLowerCase();
      document.getElementById("rPrint").onclick = () => window.print();
      document.getElementById("rMd").onclick = () => CaseView.download(markdown(meta, an), "text/markdown", `${name}-report.md`);
      document.getElementById("rHtml").onclick = () => {
        const css = [...document.styleSheets].map(s => { try { return [...s.cssRules].map(r => r.cssText).join("\n"); } catch (e) { return ""; } }).join("\n");
        CaseView.download(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(an.A.inv.title)}: IP screening report</title><style>${css}</style></head><body class="reportOnly">${el.querySelector(".rDoc").outerHTML}</body></html>`, "text/html", `${name}-report.html`);
      };
    }
  };
})();
