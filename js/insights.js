/* Lampe – Verlauf (Insights) + Abend-PDF.
   API: Lampe.insights.open(), close(), isOpen(), exportNightPDF(night)
   Benötigt js/core.js (Lampe.nights). jsPDF optional (window.jspdf). */
(() => {
  const Lampe = window.Lampe = window.Lampe || {};
  const DAY = 864e5;
  const p2 = n => String(n).padStart(2, "0");
  const keyOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const parseKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtLong = k => parseKey(k).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const fmtShort = k => parseKey(k).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
  const coarse = matchMedia("(pointer: coarse)").matches;
  const toast = m => (Lampe.toast || console.log)(m);
  const nightsAll = () => (Lampe.nights ? Lampe.nights.all() : []);
  const arr = a => Array.isArray(a) ? a : [];

  /* ---------- Fonts für PDF (wie index.html) ---------- */
  const fonts = {};
  const b64 = buf => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  let fontsReady = null;
  const loadFonts = () => fontsReady || (fontsReady = Promise.all([["r", "vendor/CourierPrime-Regular.ttf"], ["i", "vendor/CourierPrime-Italic.ttf"]]
    .map(([k, u]) => fetch(u).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(buf => { fonts[k] = b64(buf); }))).catch(() => {}));

  /* ---------- Statistik ---------- */
  function stats() {
    const all = nightsAll();
    const byDay = new Map();
    all.forEach(n => { if (!byDay.has(n.date)) byDay.set(n.date, n); });
    const today = parseKey(Lampe.dayKey ? Lampe.dayKey() : keyOf(new Date()));
    const days = [];
    for (let i = 29; i >= 0; i--) { const k = keyOf(new Date(today.getTime() - i * DAY)); days.push({ k, n: byDay.get(k) || null }); }
    const inRitual = days.filter(d => d.n).length;
    const avg = list => { const v = list.map(n => n.load).filter(x => typeof x === "number"); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const rangeNights = (from, to) => all.filter(n => { const t = parseKey(n.date).getTime(); return t > today.getTime() - from * DAY && t <= today.getTime() - to * DAY; });
    const thisWeek = avg(rangeNights(7, 0)), lastWeek = avg(rangeNights(14, 7));
    let tot = 0, done = 0;
    days.forEach(d => { if (d.n && d.n.date !== keyOf(today)) arr(d.n.tomorrow).forEach(t => { tot++; if (t.done) done++; }); });
    return { days, inRitual, thisWeek, lastWeek, tot, done };
  }

  /* ---------- Chart ---------- */
  function chartSVG(days) {
    const W = 320, H = 120, PL = 18, PR = 8, PT = 10, PB = 18;
    const x = i => PL + (i / (days.length - 1)) * (W - PL - PR);
    const y = v => PT + (5 - v) / 4 * (H - PT - PB);
    let paths = [], seg = [], dots = "";
    days.forEach((d, i) => {
      const v = d.n && typeof d.n.load === "number" ? d.n.load : null;
      if (v == null) { if (seg.length) paths.push(seg); seg = []; return; }
      seg.push([x(i), y(v)]);
      dots += `<circle class="ins-dot" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6"><title>${esc(fmtShort(d.k))}: ${v} von 5</title></circle>`;
    });
    if (seg.length) paths.push(seg);
    const d = paths.filter(s => s.length > 1).map(s => "M" + s.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L")).join(" ");
    let grid = "";
    for (let v = 1; v <= 5; v++) grid += `<line class="ins-grid" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/>` + (v % 2 ? `<text class="ins-ax" x="${PL - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>` : "");
    const lbl = [0, 14, 29].map(i => `<text class="ins-ax" x="${x(i)}" y="${H - 4}" text-anchor="${i === 0 ? "start" : i === 29 ? "end" : "middle"}">${i === 29 ? "heute" : esc(fmtShort(days[i].k).replace(/^\w+\.,?\s*/, ""))}</text>`).join("");
    const pts = days.filter(x => x.n && typeof x.n.load === "number").length;
    return `<svg class="ins-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kopf-Fülle der letzten 30 Tage, ${pts} Einträge">
      <defs><filter id="insGlow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>
      ${grid}${lbl}
      ${d ? `<path class="ins-line-glow" d="${d}" filter="url(#insGlow)"/><path class="ins-line" d="${d}"/>` : ""}
      ${dots}
      ${pts ? "" : `<text class="ins-ax" x="${W / 2}" y="${H / 2}" text-anchor="middle">Noch keine Einträge</text>`}
    </svg>`;
  }

  /* ---------- Panel ---------- */
  let root = null, lastFocus = null, openId = null, unsub = null;
  const modeName = m => m === "quick" ? "Kurz" : "Ganz";

  function build() {
    root = document.createElement("div");
    root.id = "insights";
    root.hidden = true;
    root.innerHTML = `<div class="ins-scrim" data-close></div>
      <section class="ins-sheet" role="dialog" aria-modal="true" aria-labelledby="insTitle" tabindex="-1">
        <header class="ins-head"><h2 id="insTitle">Verlauf</h2>
          <button class="ins-x" type="button" data-close aria-label="Verlauf schließen">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button></header>
        <div class="ins-body"></div>
      </section>`;
    document.body.appendChild(root);
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
  }

  function statsHTML(s) {
    const f = v => v == null ? "–" : v.toFixed(1).replace(".", ",");
    let cmp = "";
    if (s.thisWeek != null && s.lastWeek != null) {
      const dlt = s.thisWeek - s.lastWeek;
      cmp = Math.abs(dlt) < .3 ? "ähnlich wie letzte Woche" : dlt < 0 ? "etwas leichter als letzte Woche" : "etwas voller als letzte Woche";
    } else cmp = "letzte Woche: " + f(s.lastWeek);
    const share = s.tot ? Math.round(s.done / s.tot * 100) + " %" : "–";
    return `<dl class="ins-stats">
      <div><dt>Abende im Ritual</dt><dd>${s.inRitual}<small> von 30</small></dd></div>
      <div><dt>Kopf voll · diese Woche</dt><dd>${f(s.thisWeek)}<small> Ø</small></dd><p>${esc(cmp)}</p></div>
      <div><dt>Morgen-Punkte erledigt</dt><dd>${share}</dd>${s.tot ? `<p>${s.done} von ${s.tot}</p>` : ""}</div>
    </dl>`;
  }

  function detailHTML(n) {
    const sec = (t, inner) => inner ? `<div class="ins-sec"><h4>${t}</h4>${inner}</div>` : "";
    const text = t => t && t.trim() ? `<p class="ins-text">${esc(t.trim())}</p>` : "";
    const list = (a, fn) => a.length ? `<ul>${a.map(fn).join("")}</ul>` : "";
    return `<div class="ins-detail">
      ${typeof n.load === "number" ? `<p class="ins-load">Kopf voll: ${n.load} von 5</p>` : ""}
      ${sec("Rauslassen", text(n.dump))}
      ${sec("Morgen", list(arr(n.tomorrow), t => `<li class="ins-chk${t.done ? " done" : ""}"><span aria-hidden="true">${t.done ? "✓" : ""}</span>${esc(t.text)}<span class="sr">${t.done ? " (erledigt)" : " (offen)"}</span></li>`))}
      ${sec("Offene Sachen", list(arr(n.open), o => `<li>${esc(o.text)}${o.step ? ` <span class="ins-step">→ ${esc(o.step)}</span>` : ""}</li>`))}
      ${sec("Parkplatz", list(arr(n.parked), p => `<li>${esc(p.text)}</li>`))}
      ${sec("Was war gut", text(n.good))}
      <div class="ins-actions"><button type="button" class="ins-btn" data-pdf="${esc(n.id)}">PDF</button>
        <button type="button" class="ins-btn ins-del" data-del="${esc(n.id)}">Löschen</button></div>
    </div>`;
  }

  function render() {
    if (!root || root.hidden) return;
    const s = stats();
    const list = nightsAll().slice().sort((a, b) => b.date.localeCompare(a.date));
    const body = root.querySelector(".ins-body");
    const st = body.scrollTop;
    body.innerHTML = `<figure class="ins-fig"><figcaption>Kopf-Fülle · letzte 30 Tage</figcaption>${chartSVG(s.days)}</figure>
      ${statsHTML(s)}
      <h3 class="ins-h3">Abende</h3>
      ${list.length ? `<ul class="ins-list">${list.map(n => {
        const c = `${arr(n.tomorrow).length} Morgen · ${arr(n.open).length} offen · ${arr(n.parked).length} geparkt`;
        const ex = n.id === openId;
        return `<li class="ins-item${ex ? " open" : ""}"><button type="button" class="ins-row" data-id="${esc(n.id)}" aria-expanded="${ex}" aria-controls="insD-${esc(n.id)}">
          <span class="ins-date">${esc(fmtShort(n.date))}</span><span class="ins-mode">${modeName(n.mode)}</span><span class="ins-count">${c}</span></button>
          <div id="insD-${esc(n.id)}" class="ins-d"${ex ? "" : " hidden"}>${ex ? detailHTML(n) : ""}</div></li>`;
      }).join("")}</ul>` : `<p class="ins-empty">Noch keine Abende. Ganz in Ruhe.</p>`}`;
    body.scrollTop = st;
  }

  function onClick(e) {
    const t = e.target.closest("[data-close],[data-id],[data-pdf],[data-del]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return close();
    if (t.dataset.id) { openId = openId === t.dataset.id ? null : t.dataset.id; render(); const b = root.querySelector(`[data-id="${CSS.escape(t.dataset.id)}"]`); b && b.focus(); return; }
    const find = id => nightsAll().find(n => n.id === id);
    if (t.dataset.pdf) { const n = find(t.dataset.pdf); n && exportNightPDF(n); return; }
    if (t.dataset.del) {
      const n = find(t.dataset.del);
      if (n && confirm(`Abend vom ${fmtLong(n.date)} wirklich löschen?`)) { openId = null; Lampe.nights.remove(n.id); toast("Abend gelöscht"); }
    }
  }

  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    const f = [...root.querySelectorAll("button,[href],[tabindex]:not([tabindex='-1'])")].filter(el => !el.closest("[hidden]"));
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === root.querySelector(".ins-sheet"))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function open() {
    if (!root) build();
    if (!root.hidden) return;
    lastFocus = document.activeElement;
    root.hidden = false;
    render();
    requestAnimationFrame(() => { root.classList.add("on"); root.querySelector(".ins-x").focus(); });
    if (!unsub && Lampe.nights) unsub = Lampe.nights.onChange(render);
    loadFonts();
  }
  function close() {
    if (!root || root.hidden) return;
    root.classList.remove("on");
    const done = () => { if (!root.classList.contains("on")) root.hidden = true; };
    matchMedia("(prefers-reduced-motion: reduce)").matches ? done() : setTimeout(done, 280);
    if (unsub) { unsub(); unsub = null; }
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch {}
  }
  const isOpen = () => !!root && !root.hidden && root.classList.contains("on");

  /* ---------- PDF ---------- */
  function buildPDF(n) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a5", compress: true });
    const F = fonts.r ? "CP" : "courier";
    if (fonts.r) { doc.addFileToVFS("CP.ttf", fonts.r); doc.addFont("CP.ttf", "CP", "normal"); }
    if (fonts.i) { doc.addFileToVFS("CPI.ttf", fonts.i); doc.addFont("CPI.ttf", "CP", "italic"); }
    const IT = fonts.i ? "italic" : "normal";
    const W = 148, H = 210, M = 18, TW = W - 2 * M, LH = 5.2, ink = [28, 31, 38], grey = [138, 144, 156];
    const title = `Abend · ${fmtLong(n.date)}`;
    doc.setProperties({ title, creator: "Lampe" });
    let y = 22;
    const need = h => { if (y + h > H - 18) { doc.addPage(); y = 20; } };
    doc.setFont(F, "normal").setFontSize(7).setTextColor(...grey);
    doc.text("LAMPE · ABEND", M, y, { charSpace: 1.2 }); y += 8;
    doc.setFontSize(14).setTextColor(...ink);
    doc.splitTextToSize(title, TW).forEach(l => { doc.text(l, M, y); y += 6.5; });
    const meta = [n.mode === "quick" ? "Kurzer Abend" : "Ganzer Abend"];
    if (typeof n.load === "number") meta.push(`Kopf voll: ${n.load}/5`);
    doc.setFont(F, IT).setFontSize(8.5).setTextColor(...grey);
    doc.text(meta.join("  ·  "), M, y); y += 4.5;
    doc.setDrawColor(215, 218, 224).setLineWidth(.2).line(M, y, M + 22, y); y += 8;

    const heading = t => { need(14); doc.setFont(F, "normal").setFontSize(7.5).setTextColor(...grey); doc.text(t.toUpperCase(), M, y, { charSpace: 1 }); y += 6; };
    const para = (txt, x = M, w = TW) => {
      doc.setFont(F, "normal").setFontSize(10).setTextColor(...ink);
      for (const p of String(txt).replace(/\s+$/, "").split("\n")) {
        const lines = p.trim() === "" ? [""] : doc.splitTextToSize(p, w);
        for (const l of lines) { need(LH); if (l) doc.text(l, x, y); y += LH; }
      }
    };
    const gap = () => { y += 4; };
    if (n.dump && n.dump.trim()) { heading("Rauslassen"); para(n.dump); gap(); }
    const tm = arr(n.tomorrow);
    if (tm.length) {
      heading("Morgen");
      tm.forEach(t => {
        const lines = (doc.setFont(F, "normal").setFontSize(10), doc.splitTextToSize(t.text || "", TW - 7));
        need(LH);
        doc.setDrawColor(...grey).setLineWidth(.25).rect(M, y - 3, 3.2, 3.2);
        if (t.done) { doc.setDrawColor(...ink).setLineWidth(.4); doc.line(M + .6, y - 1.5, M + 1.4, y - .5); doc.line(M + 1.4, y - .5, M + 2.8, y - 2.6); }
        doc.setTextColor(...(t.done ? grey : ink));
        lines.forEach((l, i) => { if (i) need(LH); doc.text(l, M + 6, y); y += LH; });
        y += 1;
      });
      gap();
    }
    const op = arr(n.open);
    if (op.length) {
      heading("Offene Sachen");
      op.forEach(o => {
        para("– " + (o.text || ""));
        if (o.step) { doc.setFont(F, IT); const sl = doc.splitTextToSize("→ " + o.step, TW - 6); doc.setFontSize(9.5).setTextColor(...grey); sl.forEach(l => { need(LH); doc.text(l, M + 5, y); y += LH; }); }
        y += 1;
      });
      gap();
    }
    const pk = arr(n.parked);
    if (pk.length) { heading("Parkplatz"); pk.forEach(p => para("· " + (p.text || ""))); gap(); }
    if (n.good && n.good.trim()) { heading("Was war gut"); para(n.good); }
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFont(F, "normal").setFontSize(7).setTextColor(...grey); doc.text(`${i} / ${pages}`, W / 2, H - 10, { align: "center" }); }
    return doc.output("blob");
  }

  async function exportNightPDF(n) {
    if (!n) return;
    if (!window.jspdf) { toast("PDF ist gerade nicht verfügbar."); return; }
    await loadFonts();
    const name = `Lampe-Abend-${n.date}.pdf`;
    let blob;
    try { blob = buildPDF(n); } catch (err) { console.error(err); toast("PDF konnte nicht erstellt werden."); return; }
    const file = new File([blob], name, { type: "application/pdf" });
    if (coarse && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); toast("PDF bereit"); return; }
      catch (err) { if (err && err.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`„${name}“ gesichert`);
  }

  Lampe.insights = { open, close, isOpen, exportNightPDF, toggle: () => (isOpen() ? close() : open()) };
})();
