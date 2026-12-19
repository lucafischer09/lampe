/* Lampe – Morgenkarte & Parkplatz. Benötigt js/core.js (window.Lampe.nights). */
(() => {
  const L = window.Lampe = window.Lampe || {};
  const DKEY = "lampe.morning.dismissed";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmtDate = k => { const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" }); };
  const focusables = el => [...el.querySelectorAll('button,[href],input,textarea,[tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled && e.offsetParent !== null);
  const trap = (el, e) => { if (e.key !== "Tab") return; const f = focusables(el); if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } };

  /* ---------------- Morgen ---------------- */
  let card = null, cardNight = null, finishing = false;
  const isDismissed = () => { try { return localStorage.getItem(DKEY) === today(); } catch { return false; } };
  const hide = () => { if (!card) return; const c = card; card = null; cardNight = null;
    c.classList.remove("is-in"); setTimeout(() => c.remove(), reduced() ? 0 : 420); };

  function renderMorning() {
    if (!card) return;
    const n = cardNight, items = n ? n.tomorrow || [] : [], steps = n ? (n.open || []).filter(o => o.step) : [];
    const body = card.querySelector(".m-body");
    if (!items.length && !steps.length) { body.innerHTML = `<p class="m-empty">Gestern Abend nichts geplant.</p>`; return; }
    body.innerHTML =
      (items.length ? `<ul class="m-list" role="list">${items.map(t => `
        <li><button type="button" class="m-item${t.done ? " is-done" : ""}" data-id="${esc(t.id)}" aria-pressed="${!!t.done}">
          <span class="m-box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg></span>
          <span class="m-text">${esc(t.text)}</span></button></li>`).join("")}</ul>` : "") +
      (steps.length ? `<h3 class="m-sub">Nächste Schritte</h3><ul class="m-steps" role="list">${steps.map(o => `
        <li><span class="m-topic">${esc(o.text)}</span><span class="m-step">→ ${esc(o.step)}</span></li>`).join("")}</ul>` : "");
  }

  function show(force = true) {
    const n = L.nights && L.nights.previous();
    if (!card) {
      card = document.createElement("section");
      card.id = "morning"; card.setAttribute("role", "dialog"); card.setAttribute("aria-labelledby", "morning-h");
      card.innerHTML = `<div class="m-card">
        <h2 id="morning-h">Guten Morgen. <span>Das hattest du dir vorgenommen:</span></h2>
        <div class="m-body"></div><p class="m-done" aria-live="polite"></p>
        <div class="m-actions"><button type="button" class="m-later">Später</button></div></div>`;
      card.addEventListener("click", e => {
        if (e.target.closest(".m-later")) { try { localStorage.setItem(DKEY, today()); } catch {} hide(); return; }
        const b = e.target.closest(".m-item"); if (!b || !cardNight) return;
        const t = cardNight.tomorrow.find(x => x.id === b.dataset.id); if (!t) return;
        t.done = !t.done; b.classList.toggle("is-done", t.done); b.setAttribute("aria-pressed", t.done);
        if (t.done) { b.classList.add("pop"); setTimeout(() => b.classList.remove("pop"), 500); }
        L.nights.save(cardNight);
        if (cardNight && cardNight.tomorrow.length && cardNight.tomorrow.every(x => x.done)) allDone();
      });
      card.addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
      document.body.appendChild(card);
      requestAnimationFrame(() => requestAnimationFrame(() => card && card.classList.add("is-in")));
    }
    cardNight = n; finishing = false; renderMorning();
    if (force) setTimeout(() => { const f = card && focusables(card)[0]; f && f.focus({ preventScroll: true }); }, 60);
  }
  function allDone() {
    if (finishing || !card) return; finishing = true;
    card.querySelector(".m-done").textContent = "Alles erledigt ✓";
    card.classList.add("is-complete");
    setTimeout(hide, 1600);
  }
  function maybeShow() {
    const h = new Date().getHours(); if (h < 5 || h > 14 || isDismissed()) return false;
    const n = L.nights && L.nights.previous();
    if (!n || !(n.tomorrow || []).length || n.tomorrow.every(t => t.done)) return false;
    show(false); return true;
  }
  L.morning = { maybeShow, show: () => show(true), hide, isOpen: () => !!card };

  /* ---------------- Parkplatz ---------------- */
  let panel = null, lastFocus = null;
  const groups = () => (L.nights ? L.nights.all() : [])
    .filter(n => (n.parked || []).length)
    .slice().sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);

  function renderParking() {
    if (!panel) return;
    const list = panel.querySelector(".p-body"), g = groups();
    if (!g.length) { list.innerHTML = `<p class="p-empty">Noch nichts geparkt. Abends im Ritual landen zufällige Gedanken hier.</p>`; return; }
    list.innerHTML = g.map(n => `<section class="p-group" aria-label="${esc(fmtDate(n.date))}">
      <h3>${esc(fmtDate(n.date))}</h3><ul role="list">${n.parked.map(p => `
      <li class="p-item" data-night="${esc(n.id)}" data-id="${esc(p.id)}">
        <p class="p-text">${esc(p.text)}</p>
        <div class="p-acts"><button type="button" data-act="take">In Morgen übernehmen</button>
        <button type="button" data-act="drop" aria-label="Erledigt, entfernen: ${esc(p.text)}">erledigt/weg</button></div>
      </li>`).join("")}</ul></section>`).join("");
  }
  function act(btn) {
    const li = btn.closest(".p-item"); const n = L.nights.all().find(x => x.id === li.dataset.night); if (!n) return;
    const p = n.parked.find(x => x.id === li.dataset.id); if (!p) return;
    const remove = () => { n.parked = n.parked.filter(x => x !== p); L.nights.save(n); };
    if (btn.dataset.act === "take") {
      const t = L.nights.start();
      t.tomorrow = t.tomorrow || [];
      t.tomorrow.push({ id: L.uid ? L.uid() : String(Date.now()), text: p.text, done: false });
      if (t === n) { n.parked = n.parked.filter(x => x !== p); L.nights.save(n); }
      else { L.nights.save(t); remove(); }
      L.toast && L.toast("Für morgen vorgemerkt");
    } else {
      li.classList.add("is-leaving");
      setTimeout(remove, reduced() ? 0 : 260);
    }
  }
  function open() {
    if (panel) return;
    lastFocus = document.activeElement;
    panel = document.createElement("aside");
    panel.id = "parking"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-labelledby", "parking-h");
    panel.innerHTML = `<div class="p-scrim" data-close></div><div class="p-panel">
      <header><h2 id="parking-h">Parkplatz</h2><button type="button" class="p-close" data-close aria-label="Parkplatz schließen">×</button></header>
      <div class="p-body"></div></div>`;
    panel.addEventListener("click", e => {
      if (e.target.closest("[data-close]")) return close();
      const b = e.target.closest("button[data-act]"); if (b) act(b);
    });
    panel.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); close(); } else trap(panel.querySelector(".p-panel"), e); });
    document.body.appendChild(panel); renderParking();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!panel) return; panel.classList.add("is-in"); panel.querySelector(".p-close").focus({ preventScroll: true }); }));
  }
  function close() {
    if (!panel) return; const p = panel; panel = null;
    p.classList.remove("is-in"); setTimeout(() => p.remove(), reduced() ? 0 : 420);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  L.parking = { open, close, isOpen: () => !!panel, toggle: () => panel ? close() : open() };

  const hook = () => { if (!L.nights) return false;
    L.nights.onChange(() => { if (card) { const n = L.nights.previous(); if (n) cardNight = n; if (!finishing) renderMorning(); } renderParking(); });
    return true; };
  if (!hook()) addEventListener("DOMContentLoaded", hook, { once: true });
})();
