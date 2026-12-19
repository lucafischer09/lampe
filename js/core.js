/* Lampe – gemeinsamer Kern für Abendritual, Morgen & Verlauf.
   Datenmodell (localStorage "lampe.nights.v1", neueste zuerst):
   night = { id, date:"YYYY-MM-DD", created, updated, mode:"full"|"quick", load:1-5|null,
             dump:"", tomorrow:[{id,text,done}], open:[{id,text,step}], parked:[{id,text}], good:"", finished:bool } */
(() => {
  const NKEY = "lampe.nights.v1";
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const read = () => { try { return JSON.parse(localStorage.getItem(NKEY)) || []; } catch { return []; } };
  let nights = read();
  const listeners = new Set();
  const persist = () => { try { localStorage.setItem(NKEY, JSON.stringify(nights)); } catch {} listeners.forEach(f => f(nights)); };
  // Abend zählt bis 5 Uhr morgens zum Vortag
  const dayKey = (t = Date.now()) => { const d = new Date(t - 5 * 3600e3); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const blank = mode => ({ id: uid(), date: dayKey(), created: Date.now(), updated: Date.now(), mode: mode || "full",
    load: null, dump: "", tomorrow: [], open: [], parked: [], good: "", finished: false });
  const Lampe = window.Lampe = window.Lampe || {};
  Lampe.uid = uid;
  Lampe.dayKey = dayKey;
  Lampe.nights = {
    all: () => nights,
    tonight: () => nights.find(n => n.date === dayKey()) || null,
    start(mode) { let n = this.tonight(); if (!n) { n = blank(mode); nights.unshift(n); persist(); } else if (mode) n.mode = mode; return n; },
    save(n) { n.updated = Date.now(); if (!nights.includes(n)) nights.unshift(n); persist(); },
    remove(id) { nights = nights.filter(n => n.id !== id); persist(); },
    /* letzte abgeschlossene Nacht VOR heute (für den Morgen) */
    previous() { const k = dayKey(); return nights.find(n => n.date !== k && n.finished) || null; },
    /* unerledigte Morgen-Punkte der letzten Nächte (für Übernahme) */
    carryover() { const p = this.previous(); return p ? p.tomorrow.filter(t => !t.done && !t.carried) : []; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  };
  addEventListener("storage", e => { if (e.key === NKEY) { nights = read(); listeners.forEach(f => f(nights)); } });
  /* UI-Helfer, die index.html bereitstellt (werden dort überschrieben) */
  Lampe.toast = Lampe.toast || (m => console.log(m));
  Lampe.sound = Lampe.sound || (() => {});   // Lampe.sound(code, phase)
})();
