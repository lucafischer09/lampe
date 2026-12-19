/* Lampe – Abendritual. API: Lampe.ritual.open(mode?), .close(), .isOpen()
   Benötigt js/core.js (Lampe.nights). Stil: css/ritual.css */
(() => {
  const L = window.Lampe = window.Lampe || {};
  const STEPS = {
    load:     { kicker: "Ankommen",       q: "Wie voll ist dein Kopf gerade?" },
    dump:     { kicker: "Rauslassen",     q: "Was geht dir gerade durch den Kopf?", hint: "Alles darf raus. Niemand liest mit." },
    tomorrow: { kicker: "Morgen",         q: "Was steht morgen an?", hint: "Je konkreter, desto leichter lässt dein Kopf los." },
    open:     { kicker: "Offene Sachen",  q: "Worum musst du dich noch kümmern?", hint: "Zu jeder Sache reicht ein nächster kleiner Schritt." },
    parked:   { kicker: "Parkplatz",      q: "Zufällige Gedanken – einfach abladen.", hint: "Du musst nichts damit tun." },
    good:     { kicker: "Abschluss",      q: "Was war heute gut – auch wenn's klein ist?" },
    end:      { kicker: "Licht aus",      q: "Alles steht hier. Du kannst loslassen." },
  };
  const FLOW = { full: ["load", "dump", "tomorrow", "open", "parked", "good", "end"], quick: ["tomorrow", "good", "end"] };

  let root, stage, dotsEl, backBtn, skipBtn, nextBtn, night = null, flow = [], idx = -1, lastFocus = null, saveT = 0;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const snd = (c, p = 0) => { try { L.sound && L.sound(c, p); } catch {} };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const h = (tag, attrs = {}, html = "") => { const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.innerHTML = html; return e; };

  const saveNow = () => { clearTimeout(saveT); saveT = 0; if (night) L.nights.save(night); };
  const save = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 400); };

  function build() {
    root = h("div", { id: "ritual", role: "dialog", "aria-modal": "true", "aria-label": "Abendritual", "aria-hidden": "true" }, `
      <div class="r-glow" aria-hidden="true"></div><div class="r-dark" aria-hidden="true"></div>
      <div class="r-top"><div class="r-dots" aria-hidden="true"></div>
        <button class="r-x" type="button" aria-label="Schließen und speichern">×</button></div>
      <div class="r-stage" aria-live="polite"></div>
      <div class="r-nav">
        <button class="r-btn r-back" type="button">Zurück</button><span class="r-sp"></span>
        <button class="r-btn r-skip" type="button">Überspringen</button>
        <button class="r-btn primary r-next" type="button">Weiter</button></div>`);
    document.body.appendChild(root);
    stage = root.querySelector(".r-stage"); dotsEl = root.querySelector(".r-dots");
    backBtn = root.querySelector(".r-back"); skipBtn = root.querySelector(".r-skip"); nextBtn = root.querySelector(".r-next");
    root.querySelector(".r-x").onclick = close;
    backBtn.onclick = () => go(idx - 1);
    skipBtn.onclick = () => go(idx + 1);
    nextBtn.onclick = () => (flow[idx] === "end" ? close() : go(idx + 1));
    root.addEventListener("keydown", onKey);
  }

  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab") { // Fokus im Dialog halten
      const f = [...root.querySelectorAll("button,input,textarea,[tabindex]:not([tabindex='-1'])")].filter(el => !el.hidden && el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    e.stopPropagation(); // nicht in den Haupteditor durchreichen
  }

  function dots() {
    dotsEl.innerHTML = idx < 0 ? "" : flow.map((_, i) => `<i class="${i === idx ? "on" : i < idx ? "done" : ""}"></i>`).join("");
  }

  function go(i) {
    saveNow();
    if (i < 0) { idx = -1; renderStart(); return; }
    if (i >= flow.length) return close();
    if (i > idx) snd("Space", 0);
    idx = i; render();
  }

  function frame(key) {
    const s = STEPS[key], el = h("section", { class: "r-step", "aria-labelledby": "r-q" });
    el.innerHTML = `<p class="r-kicker">${s.kicker}</p><h2 id="r-q" tabindex="-1">${s.q}</h2>${s.hint ? `<p class="r-hint">${s.hint}</p>` : ""}`;
    return el;
  }

  function show(el, focusSel) {
    stage.innerHTML = ""; stage.appendChild(el); stage.scrollTop = 0; dots();
    const t = (focusSel && el.querySelector(focusSel)) || el.querySelector("h2");
    requestAnimationFrame(() => t && t.focus({ preventScroll: true }));
  }

  function renderStart() {
    root.classList.remove("is-dim");
    [backBtn, skipBtn, nextBtn].forEach(b => (b.hidden = true));
    const el = h("section", { class: "r-step", "aria-labelledby": "r-q" }, `
      <p class="r-kicker">Bevor du schlafen gehst</p><h2 id="r-q" tabindex="-1">Abendritual</h2>
      <p class="r-hint">Ein paar Fragen, eine nach der anderen. Was raus ist, muss dein Kopf nicht mehr halten.</p>
      <div class="r-choices">
        <button class="r-choice" type="button" data-m="full"><b>Ganz</b><small>5–10 Min.</small></button>
        <button class="r-choice" type="button" data-m="quick"><b>Kurz</b><small>2 Min.</small></button></div>
      <p class="r-note">Ersetzt keine Therapie – wenn das Grübeln dauerhaft schwer wird, sprich mit jemandem.</p>`);
    el.querySelectorAll(".r-choice").forEach(b => (b.onclick = () => begin(b.dataset.m)));
    show(el, ".r-choice");
  }

  function begin(mode) {
    night = L.nights.start(mode);
    night.mode = mode;
    flow = FLOW[mode] || FLOW.full;
    saveNow(); idx = -1; go(0);
  }

  function render() {
    const key = flow[idx];
    root.classList.remove("is-dim");
    backBtn.hidden = false; skipBtn.hidden = key === "end"; nextBtn.hidden = false;
    nextBtn.textContent = key === "end" ? "Gute Nacht" : idx === flow.length - 2 ? "Fertig" : "Weiter";
    const el = frame(key);
    let focus = null;

    if (key === "load") {
      const g = h("div", { class: "r-load", role: "radiogroup", "aria-labelledby": "r-q" });
      for (let v = 1; v <= 5; v++) {
        const b = h("button", { type: "button", role: "radio", "aria-checked": String(night.load === v), "aria-label": `${v} von 5` },
          `<span style="width:${8 + v * 4}px;height:${8 + v * 4}px"></span>`);
        b.onclick = () => { night.load = night.load === v ? null : v; g.querySelectorAll("button").forEach((x, j) => x.setAttribute("aria-checked", String(night.load === j + 1))); snd("Space", 0); save(); };
        g.appendChild(b);
      }
      g.addEventListener("keydown", e => { // Pfeiltasten
        const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
        if (!d) return; e.preventDefault(); const v = Math.min(5, Math.max(1, (night.load || 0) + d)); g.children[v - 1].click(); g.children[v - 1].focus();
      });
      el.append(g, h("div", { class: "r-load-lbl", "aria-hidden": "true" }, "<span>ruhig</span><span>randvoll</span>"));
      focus = ".r-load button";
    }

    if (key === "dump" || key === "good") {
      const ta = h("textarea", { "aria-labelledby": "r-q", placeholder: key === "dump" ? "Einfach losschreiben …" : "Eine Kleinigkeit reicht …", spellcheck: "true" });
      ta.value = night[key] || "";
      ta.oninput = () => { night[key] = ta.value; save(); };
      el.appendChild(ta); focus = "textarea";
    }

    if (key === "tomorrow" || key === "open" || key === "parked") {
      if (key === "tomorrow") el.appendChild(carryChips());
      el.appendChild(listEditor(key)); focus = ".r-add";
    }

    if (key === "end") {
      night.finished = true; saveNow();
      const n = a => (night[a] || []).length;
      const parts = [["Für morgen", n("tomorrow")], ["Mit nächstem Schritt", n("open")], ["Geparkt", n("parked")]].filter(([, c]) => c || night.mode === "full");
      el.appendChild(h("div", { class: "r-sum" }, parts.map(([l, c]) => `<div><b>${c}</b>${l}</div>`).join("") || ""));
      el.appendChild(h("p", { class: "r-tip" }, "Im Bett: Denk dir zu einem Buchstaben harmlose Wörter aus – Apfel, Ampel, Anker …"));
      snd("Enter", 0);
      setTimeout(() => root && root.classList.add("is-dim"), reduced() ? 0 : 600);
      focus = ".r-next";
      show(el); requestAnimationFrame(() => nextBtn.focus());
      return;
    }
    show(el, focus);
  }

  function listEditor(key) {
    const wrap = h("div"), ul = h("ul", { class: "r-list", "aria-label": STEPS[key].kicker });
    const items = night[key] = night[key] || [];
    const placeholder = { tomorrow: "Was genau? Enter fügt hinzu", open: "Worum geht's? Enter fügt hinzu", parked: "Gedanke … Enter fügt hinzu" }[key];
    const input = h("input", { type: "text", class: "r-add", placeholder, "aria-label": "Neuer Punkt", enterkeyhint: "enter", autocomplete: "off" });

    const row = it => {
      const li = h("li", {}, `<div class="r-txt">${esc(it.text)}</div><button class="r-del" type="button" aria-label="Entfernen: ${esc(it.text)}">×</button>`);
      if (key === "open") {
        const s = h("input", { type: "text", class: "r-step-in", placeholder: "Nächster kleiner Schritt?", "aria-label": `Nächster kleiner Schritt für ${it.text}`, autocomplete: "off" });
        s.value = it.step || ""; s.oninput = () => { it.step = s.value; save(); };
        s.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); input.focus(); } };
        li.querySelector(".r-txt").appendChild(s);
      }
      li.querySelector(".r-del").onclick = () => {
        const i = items.indexOf(it); if (i > -1) items.splice(i, 1);
        li.remove(); save(); input.focus();
      };
      return li;
    };
    items.forEach(it => ul.appendChild(row(it)));

    input.onkeydown = e => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      const text = input.value.trim(); if (!text) { if (!input.value) go(idx + 1); return; }
      const it = key === "tomorrow" ? { id: L.uid(), text, done: false } : key === "open" ? { id: L.uid(), text, step: "" } : { id: L.uid(), text };
      items.push(it); const li = row(it); ul.appendChild(li); input.value = ""; save(); snd("Space", 0);
      if (key === "open") li.querySelector(".r-step-in").focus();
    };
    wrap.append(ul, input);
    return wrap;
  }

  function carryChips() {
    const box = h("div", { class: "r-chips" });
    let src = [];
    try { src = L.nights.carryover() || []; } catch {}
    if (!src.length) return box;
    const prev = L.nights.previous();
    box.appendChild(h("p", {}, "Von gestern noch offen – antippen zum Übernehmen"));
    src.forEach(t => {
      const b = h("button", { type: "button", class: "r-chip", "aria-label": `Übernehmen: ${t.text}` }, esc(t.text));
      b.onclick = () => {
        night.tomorrow.push({ id: L.uid(), text: t.text, done: false });
        t.carried = true; if (prev) L.nights.save(prev);
        saveNow(); render();
      };
      box.appendChild(b);
    });
    return box;
  }

  function open(mode) {
    if (!root) build();
    lastFocus = document.activeElement;
    root.classList.add("is-open"); root.setAttribute("aria-hidden", "false");
    const t = L.nights.tonight();
    if (mode || (t && !t.finished && (t.load || t.dump || t.good || t.tomorrow.length || t.open.length || t.parked.length))) {
      begin(mode || t.mode || "full"); // heute schon angefangen → weiter mit vorhandenen Daten
    } else { night = t; idx = -1; renderStart(); }
  }

  function close() {
    if (!isOpen()) return;
    saveNow();
    root.classList.remove("is-open", "is-dim"); root.setAttribute("aria-hidden", "true");
    stage.innerHTML = "";
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch {}
    window.dispatchEvent(new CustomEvent("lampe:ritual-closed"));
  }

  const isOpen = () => !!root && root.classList.contains("is-open");
  L.ritual = { open, close, isOpen };
})();
