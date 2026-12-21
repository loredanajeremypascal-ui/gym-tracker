'use strict';

// ---------- Einstellungen ----------
// ---------- Symbole (Linien-Icons im Material-Stil, offline als SVG) ----------
const SVG = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  check: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  close: SVG('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  plus: SVG('<path d="M12 5v14M5 12h14"/>'),
  up: SVG('<path d="M6 15l6-6 6 6"/>'),
  down: SVG('<path d="M6 9l6 6 6-6"/>'),
  left: SVG('<path d="M15 6l-6 6 6 6"/>'),
  right: SVG('<path d="M9 6l6 6-6 6"/>'),
  camera: SVG('<path d="M3.5 8.5h3.5l1.5-2.5h7L17 8.5h3.5v10.5h-17Z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  timer: SVG('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5"/>'),
  body: SVG('<circle cx="12" cy="4.5" r="2"/><path d="M5 8.5l7 1.5 7-1.5M12 10v5l-3 6.5M12 15l3 6.5"/>'),
  cloud: SVG('<path d="M7 18.5h10.5a4 4 0 0 0 .6-8 6 6 0 0 0-11.6-1.4A4.5 4.5 0 0 0 7 18.5Z"/><path d="M12 10v6M9.5 13.5 12 16l2.5-2.5"/>'),
  trophy: SVG('<path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H5v1.5a3 3 0 0 0 3 3M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4"/>')
};

// Bewertung: Die Mitte ist das Ziel. Die Schlüssel bleiben gleich, damit alte Daten passen.
// Symbol: Intensitätsbalken (1 = zu leicht, 2 = passt, 3 = zu schwer)
const RATINGS = [
  { key: 'leicht', level: 1, label: 'zu leicht' },
  { key: 'mittel', level: 2, label: 'passt' },
  { key: 'schwer', level: 3, label: 'zu schwer' }
];
function rateIcon(key) {
  const n = RATINGS.find(r => r.key === key)?.level || 0;
  return `<svg class="i bars" viewBox="0 0 24 24" aria-hidden="true">${[[4, 13, 6], [10, 9, 10], [16, 5, 14]].map(([x, y, h], i) =>
    `<rect x="${x}" y="${y}" width="4" height="${h}" rx="1.5" class="${i < n ? 'on' : ''}"/>`).join('')}</svg>`;
}
const RLABEL = Object.fromEntries(RATINGS.map(r => [r.key, r.label]));
// Kurzform für Listen: Balken-Symbol + Wort
const ICON = new Proxy({}, { get: (_, k) => `<span class="rtag">${rateIcon(k)}${RLABEL[k] || ''}</span>` });
const DEFAULT_SETS = '10 / 10 / 12';
const DEFAULT_STEP = 2.5;
const DEFAULT_REST = 90;
const BACKUP_DAYS = 14;

// ---------- Speicher (IndexedDB im Browser) ----------
const store = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('gym-tracker', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  get(key) {
    return new Promise((res, rej) => {
      const r = this.db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  set(key, val) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(val, key);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }
};

let state;
const ui = {
  tab: 'training', sheet: null, q: '', draft: null, draftNew: false, open: new Set(), persisted: null,
  histTab: 'trainings', heatPeriod: 'week', calMonth: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
};

function newDevice(d) {
  return {
    id: d.id, name: d.name || '', primary: [...(d.primary || [])], secondary: [...(d.secondary || [])],
    hints: d.hints || '', sets: d.sets || DEFAULT_SETS, step: d.step || DEFAULT_STEP,
    weight: d.weight ?? null, assisted: !!d.assisted, custom: !!d.custom,
    rest: d.rest || DEFAULT_REST, image: d.image || null
  };
}
function freshState() {
  return { version: 1, devices: STARTER_DEVICES.map(newDevice), plan: [], trainings: [], removedStarter: [], lastExport: null };
}
function migrate(s) {
  s.devices = s.devices || [];
  s.plan = s.plan || [];
  s.trainings = s.trainings || [];
  s.removedStarter = s.removedStarter || [];
  for (const d of s.devices) { d.rest = d.rest || DEFAULT_REST; d.image = d.image || null; }
  // Neue Geräte aus der Startliste ergänzen (z. B. nach einem App-Update)
  for (const d of STARTER_DEVICES) {
    if (!s.devices.some(x => x.id === d.id) && !s.removedStarter.includes(d.id)) s.devices.push(newDevice(d));
  }
  return s;
}
async function save() {
  try { await store.set('state', state); }
  catch (e) { toast('Speichern fehlgeschlagen: ' + e.message); }
}

// ---------- Hilfsfunktionen ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
function todayStr(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
function agoText(s) {
  const n = daysBetween(s, todayStr());
  if (n <= 0) return 'heute';
  if (n === 1) return 'gestern';
  return `vor ${n} Tagen`;
}
function fmtNum(v) { return v == null ? '' : v.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false }); }
function fmtKg(v) { return v == null ? '– kg' : fmtNum(v) + ' kg'; }
function parseNum(s) {
  const v = parseFloat(String(s).replace(',', '.'));
  return isFinite(v) ? Math.max(0, Math.round(v * 100) / 100) : null;
}
function fmtDate(s) { return parseDate(s).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }); }
function fmtDuration(ms) {
  const min = Math.round(ms / 60000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${pad(min % 60)} min`;
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const dev = id => state.devices.find(d => d.id === id);

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}

// ---------- Trainingslogik ----------
function todayTraining(create) {
  const d = todayStr();
  let t = state.trainings.find(x => x.date === d);
  if (!t && create) {
    t = { id: uid(), date: d, start: Date.now(), end: null, planned: [...state.plan], entries: {} };
    state.trainings.push(t);
  }
  return t;
}
function entryFor(t, id) {
  if (!t.entries[id]) {
    const d = dev(id);
    t.entries[id] = { name: d.name, weight: d.weight, rating: null, done: false, doneAt: null, setsDone: 0 };
  }
  return t.entries[id];
}
// "10 / 10 / bis Versagen" → ['10', '10', 'bis Versagen']
function setList(d) { return String(d.sets || '').split('/').map(s => s.trim()).filter(Boolean); }
// Alle erledigten Einträge eines Geräts, neueste zuerst
function deviceHistory(id, excludeToday = false) {
  const d = todayStr();
  return state.trainings
    .filter(t => t.entries[id]?.done && !(excludeToday && t.date === d))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(t => ({ date: t.date, ...t.entries[id] }));
}
// Geräte des heutigen Trainings in Plan-Reihenfolge
function orderedIds(t) {
  const ids = t ? t.planned : state.plan;
  const idx = id => { const i = state.plan.indexOf(id); return i < 0 ? 1e9 : i; };
  return [...ids].filter(dev).sort((a, b) => idx(a) - idx(b));
}
// Planänderungen ins heutige Training übernehmen (erledigte Geräte bleiben)
function syncToday() {
  const t = todayTraining(false);
  if (!t) return;
  const done = t.planned.filter(id => t.entries[id]?.done);
  t.adhoc = (t.adhoc || []).filter(id => !state.plan.includes(id));
  t.planned = [...new Set([...state.plan, ...t.adhoc, ...done])];
  for (const id of Object.keys(t.entries)) if (!t.planned.includes(id)) delete t.entries[id];
}
// Gerät nur für heute (nicht im Plan)
const isAdhoc = (t, id) => !!t?.adhoc?.includes(id) && !state.plan.includes(id);
function adhocToggle(id) {
  const t = todayTraining(true);
  t.adhoc = t.adhoc || [];
  if (t.adhoc.includes(id)) {
    if (t.entries[id]?.done) { toast('Erst den Haken entfernen'); return false; }
    t.adhoc = t.adhoc.filter(x => x !== id);
    t.planned = t.planned.filter(x => x !== id);
    delete t.entries[id];
  } else if (!t.planned.includes(id)) {
    t.adhoc.push(id);
    t.planned.push(id);
    t.end = null;
  }
  save();
  return true;
}
// Beim Beenden: Ad-hoc-Geräte in den Plan übernehmen?
function requestEnd() {
  const t = todayTraining(false);
  if (!t) return;
  const ad = (t.adhoc || []).filter(id => dev(id) && !state.plan.includes(id));
  if (!ad.length) { endTraining(); return; }
  ui.endSel = new Set(ad);
  openSheet({ type: 'endask' });
}
function finishEnd(addSelected) {
  const t = todayTraining(false);
  if (addSelected) {
    const ids = [...ui.endSel];
    state.plan.push(...ids.filter(id => !state.plan.includes(id)));
    t.adhoc = (t.adhoc || []).filter(id => !ids.includes(id));
  }
  closeSheet();
  endTraining();
  if (addSelected && ui.endSel.size) toast(`${ui.endSel.size} Gerät${ui.endSel.size > 1 ? 'e' : ''} zum Plan hinzugefügt · Training beendet`);
}
function trainingDone(t) { return Object.values(t.entries).filter(e => e.done); }

function setDone(id, done) {
  const d = dev(id);
  const t = todayTraining(true);
  const e = entryFor(t, id);
  e.done = done;
  e.doneAt = done ? Date.now() : null;
  e.weight = d.weight;
  e.name = d.name;
  if (!t.planned.includes(id)) t.planned.push(id);
  if (done) {
    t.end = null; // falls das Training schon beendet war: wieder öffnen
    const prev = deviceHistory(id, true).map(h => h.weight).filter(w => w != null);
    const ids = orderedIds(t);
    if (ids.every(x => t.entries[x]?.done)) toast('Alles geschafft – Plan komplett!');
    else if (!d.assisted && prev.length && d.weight > Math.max(...prev)) toast(`Neues Höchstgewicht: ${fmtKg(d.weight)}`);
  }
}
function toggleDone(id) {
  const e = entryFor(todayTraining(true), id);
  const n = setList(dev(id)).length;
  setDone(id, !e.done);
  e.setsDone = e.done ? Math.max(e.setsDone || 0, n) : 0;
  save(); render();
}
// Satz antippen: erledigt → Pause startet. Erneut antippen nimmt ihn zurück.
function tapSet(id, i) {
  const d = dev(id);
  const e = entryFor(todayTraining(true), id);
  const n = setList(d).length;
  if (i < (e.setsDone || 0)) {
    e.setsDone = i;
  } else {
    e.setsDone = i + 1;
    startTimer(d.rest, d.name);
    if (e.setsDone >= n && !e.done) setDone(id, true);
  }
  save(); render();
}
function setRating(id, r) {
  const e = entryFor(todayTraining(true), id);
  e.rating = e.rating === r ? null : r;
  save(); render();
}
function setWeight(id, v) {
  const d = dev(id);
  d.weight = v;
  const t = todayTraining(false);
  if (t && t.entries[id]) t.entries[id].weight = v;
  save(); render();
}
function endTraining() {
  const t = todayTraining(false);
  if (!t) return;
  t.end = Date.now();
  toast(`Training beendet: ${trainingDone(t).length} von ${orderedIds(t).length} Geräten`);
  save(); render();
}
function planRemove(id) {
  state.plan = state.plan.filter(x => x !== id);
  syncToday();
  toast(`${dev(id).name} aus dem Plan entfernt`);
  save();
}
function planToggle(id) {
  if (state.plan.includes(id)) state.plan = state.plan.filter(x => x !== id);
  else state.plan.push(id);
  syncToday(); // ein Ad-hoc-Gerät, das in den Plan kommt, ist damit kein Ad-hoc-Gerät mehr
  save();
}
function planMove(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= state.plan.length) return;
  [state.plan[i], state.plan[j]] = [state.plan[j], state.plan[i]];
  save(); render();
}

// ---------- Pausentimer ----------
let timer = null;      // { end, total, label, finished }
let timerTick = null;
let audioCtx = null;
function fmtClock(sec) { sec = Math.max(0, Math.ceil(sec)); return `${Math.floor(sec / 60)}:${pad(sec % 60)}`; }
function startTimer(sec, label) {
  // Ton vorbereiten (geht nur direkt nach einem Tippen)
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch { /* ohne Ton */ }
  timer = { end: Date.now() + sec * 1000, total: sec, label, finished: false };
  clearInterval(timerTick);
  timerTick = setInterval(updateTimer, 250);
  updateTimer();
}
function adjustTimer(sec) {
  if (!timer || timer.finished) return;
  timer.end = Math.max(Date.now() + 1000, timer.end + sec * 1000);
  updateTimer();
}
function stopTimer() {
  timer = null;
  clearInterval(timerTick);
  updateTimer();
}
function beep() {
  if (!audioCtx) return;
  try {
    [0, 0.3, 0.6].forEach(t => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.2);
      o.connect(g).connect(audioCtx.destination);
      o.start(audioCtx.currentTime + t);
      o.stop(audioCtx.currentTime + t + 0.2);
    });
  } catch { /* egal */ }
}
function updateTimer() {
  const el = $('#timer');
  document.body.classList.toggle('has-timer', !!timer);
  if (!timer) { el.hidden = true; el.innerHTML = ''; return; }
  const left = (timer.end - Date.now()) / 1000;
  if (left <= 0 && !timer.finished) {
    timer.finished = true;
    clearInterval(timerTick);
    if (!document.hidden) { navigator.vibrate?.([400, 150, 400, 150, 400]); beep(); }
    setTimeout(() => { if (timer?.finished) stopTimer(); }, 6000);
  }
  if (timer.finished) {
    el.innerHTML = `<div class="timer-text"><b>Pause vorbei – weiter geht's</b></div>
      <button class="icon" data-action="timerstop" aria-label="schließen">${I.close}</button>`;
    el.className = 'finished';
  } else {
    const pct = Math.max(0, Math.min(100, left / timer.total * 100));
    el.innerHTML = `<div class="timer-fill" style="width:${pct}%"></div>
      <div class="timer-text"><span class="small">Pause · ${esc(timer.label)}</span><b>${fmtClock(left)}</b></div>
      <button class="tbtn" data-action="timeradd" data-s="-15">−15</button>
      <button class="tbtn" data-action="timeradd" data-s="15">+15</button>
      <button class="icon" data-action="timerstop" aria-label="Pause beenden">${I.close}</button>`;
    el.className = '';
  }
  el.hidden = false;
}

// ---------- Bildschirm während des Trainings anlassen ----------
let wakeLock = null;
async function updateWakeLock() {
  if (!('wakeLock' in navigator)) return;
  const t = todayTraining(false);
  const want = !document.hidden && ((t && !t.end && trainingDone(t).length < orderedIds(t).length) || (timer && !timer.finished));
  try {
    if (want && !wakeLock) {
      wakeLock = 'pending';
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock && wakeLock !== 'pending') {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { wakeLock = null; }
}

// ---------- Bilder ----------
// Verkleinert ein Foto auf max. 800 px und speichert es als JPEG (spart Platz)
function resizeImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 800 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => rej(new Error('Bild konnte nicht gelesen werden'));
    img.src = URL.createObjectURL(file);
  });
}

// ---------- Ansichten ----------
function backupBanner() {
  // Ohne Sicherung: Hinweis ab dem 3. Training. Mit Sicherung: wenn sie älter als 14 Tage ist.
  const count = state.trainings.filter(t => trainingDone(t).length).length;
  if (!state.lastExport && count < 3) return '';
  if (state.lastExport && daysBetween(state.lastExport, todayStr()) <= BACKUP_DAYS) return '';
  const txt = state.lastExport ? `Letzte Sicherung ${agoText(state.lastExport)}.` : 'Du hast noch keine Sicherung gemacht.';
  return `<div class="banner warn"><span class="iline">${I.cloud}${txt}</span><button class="btn" data-action="tab" data-tab="data">Sichern</button></div>`;
}

function viewTraining() {
  const t = todayTraining(false);
  const ids = orderedIds(t);
  if (!ids.length) {
    return `<div class="empty"><h1>Los geht's</h1><p class="muted">Dein Plan ist noch leer.</p>
      <button class="btn primary" data-action="tab" data-tab="plan">Geräte zum Plan hinzufügen</button>
      <button class="btn block tonal" data-action="adhocpicker">${I.plus}Gerät nur für heute</button></div>`;
  }
  const done = ids.filter(id => t?.entries[id]?.done).length;
  let html = backupBanner();
  html += `<div class="progress-head">
      <div><div class="date">${fmtDate(todayStr())}</div><div class="big">${done} von ${ids.length} Geräten</div></div>
    </div>
    <div class="bar"><div style="width:${done / ids.length * 100}%"></div></div>`;
  if (t?.end) html += `<div class="banner ok iline">${I.check}Training beendet – du kannst trotzdem weiter abhaken.</div>`;
  else if (!t) html += '<p class="muted small">Hak einfach das erste Gerät ab, dann startet das Training von selbst.</p>';
  html += '<ul class="list">' + ids.map(id => rowHtml(id, t)).join('') + '</ul>';
  html += `<button class="fab" data-action="adhocpicker">${I.plus}<span>Nur für heute</span></button>`;
  if (t && done) html += `<button class="btn block" data-action="heat" data-id="${t.id}">${I.body}Heute trainierte Muskeln</button>`;
  if (t && !t.end && done) html += '<button class="btn block" data-action="end">Training beenden</button>';
  return html;
}
function rowHtml(id, t) {
  const d = dev(id);
  const e = t?.entries[id];
  const done = !!e?.done;
  const last = deviceHistory(id, true)[0];
  const n = setList(d).length;
  const meta = !done && e?.setsDone
    ? `<b class="accent">Satz ${e.setsDone} von ${n} erledigt</b>`
    : last ? `zuletzt ${agoText(last.date)}${last.rating ? ' · ' + ICON[last.rating] : ''}` : 'noch nie trainiert';
  return `<li class="row ${done ? 'done' : ''}">
    <button class="check" data-action="toggle" data-id="${id}" aria-label="${esc(d.name)} abhaken">${done ? I.check : ''}</button>
    <button class="row-main" data-action="open" data-id="${id}"><span class="name">${esc(d.name)}${isAdhoc(t, id) ? ' <span class="badge">nur heute</span>' : ''}</span><span class="meta">${meta}</span></button>
    <button class="weight" data-action="open" data-id="${id}">${fmtKg(d.weight)}</button>
    ${done ? `<div class="rate">${smileys(id, e.rating)}</div>` : ''}
  </li>`;
}
function smileys(id, sel) {
  return rateButtons(sel, `data-action="rate" data-id="${id}"`);
}
// Segmentierte Schaltfläche: ausgewählt = Häkchen, sonst Intensitätsbalken
function rateButtons(sel, attrs) {
  return RATINGS.map(r => `<button class="smiley ${sel === r.key ? 'sel' : ''}" ${attrs} data-r="${r.key}">${sel === r.key ? I.check : rateIcon(r.key)}<span>${r.label}</span></button>`).join('');
}

function viewPlan() {
  const rows = state.plan.map((id, i) => {
    const d = dev(id);
    if (!d) return '';
    const last = deviceHistory(id)[0];
    return `<li class="row plan">
      <div class="row-main"><span class="name">${esc(d.name)}</span>
        <span class="meta">${fmtKg(d.weight)} · ${last ? 'zuletzt ' + agoText(last.date) : 'noch nie trainiert'}</span></div>
      <button class="icon" data-action="move" data-i="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="nach oben">${I.up}</button>
      <button class="icon" data-action="move" data-i="${i}" data-dir="1" ${i === state.plan.length - 1 ? 'disabled' : ''} aria-label="nach unten">${I.down}</button>
      <button class="icon danger" data-action="planremove" data-id="${id}" aria-label="entfernen">${I.close}</button>
    </li>`;
  }).join('');
  return `<div class="view-head"><h1>Mein Plan</h1><span class="muted">${state.plan.length} Geräte</span></div>
    <p class="muted small">Änderungen gelten dauerhaft. Entfernte Geräte behalten Gewicht und Verlauf.</p>
    <ul class="list">${rows}</ul>
    <button class="btn primary block" data-action="picker">+ Geräte hinzufügen</button>`;
}

function viewDevices() {
  const list = [...state.devices].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(d => `
    <li class="row pick"><button class="row-main" data-action="edit" data-id="${d.id}">
      <span class="name">${esc(d.name)}</span>
      <span class="meta">${esc(d.primary.join(', ')) || 'keine Muskeln zugeordnet'}${state.plan.includes(d.id) ? ' · im Plan' : ''}</span>
    </button><span class="muted chev">${I.right}</span></li>`).join('');
  return `<div class="view-head"><h1>Geräte</h1><span class="muted">${state.devices.length}</span></div>
    <p class="muted small">Alle Geräte, die die App kennt. Antippen zum Bearbeiten.</p>
    <button class="btn block" data-action="newdev">+ Eigenes Gerät anlegen</button>
    <ul class="list">${list}</ul>`;
}

// ---------- Auswertung ----------
function doneTrainings() {
  return state.trainings.filter(t => trainingDone(t).length).sort((a, b) => b.date.localeCompare(a.date));
}
function isComplete(t) { return trainingDone(t).length >= t.planned.length; }
function weekKey(s) {
  const d = parseDate(s);
  return todayStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
}
// Wochen in Folge mit mindestens einem Training (die laufende Woche zählt, sobald trainiert)
function streakWeeks(ts) {
  const weeks = new Set(ts.map(t => weekKey(t.date)));
  const cur = parseDate(weekKey(todayStr()));
  if (!weeks.has(todayStr(cur))) cur.setDate(cur.getDate() - 7);
  let n = 0;
  while (weeks.has(todayStr(cur))) { n++; cur.setDate(cur.getDate() - 7); }
  return n;
}
function calendarHtml(ts) {
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const byDate = Object.fromEntries(ts.map(t => [t.date, t]));
  const today = todayStr();
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const ds = `${y}-${pad(m)}-${pad(d)}`;
    const t = byDate[ds];
    const cls = [t ? (isComplete(t) ? 'full' : 'part') : '', ds === today ? 'today' : ''].join(' ');
    cells += t
      ? `<button class="${cls}" data-action="calday" data-id="${t.id}" aria-label="${fmtDate(ds)}: ${trainingDone(t).length} von ${t.planned.length}">${d}</button>`
      : `<span class="${cls}">${d}</span>`;
  }
  const title = first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  return `<div class="card cal-card">
    <div class="cal-head"><button class="icon" data-action="calnav" data-dir="-1" aria-label="voriger Monat">${I.left}</button>
      <b>${title}</b><button class="icon" data-action="calnav" data-dir="1" aria-label="nächster Monat">${I.right}</button></div>
    <div class="cal">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(w => `<small>${w}</small>`).join('')}${cells}</div>
    <div class="cal-legend"><span><i class="full"></i>Plan komplett</span><span><i class="part"></i>teilweise</span></div>
  </div>`;
}

// Liniendiagramm des Gewichts (eine Reihe, Zeit-Achse). points: aufsteigend nach Datum.
function chartHtml(points, assisted) {
  const pts = points.filter(p => p.weight != null);
  if (pts.length < 2) return '';
  const W = 340, H = 170, L = 40, R = 14, T = 14, B = 26;
  const ws = pts.map(p => p.weight);
  // "Runde" Achsenwerte, z. B. 30 / 35 / 40 / 45
  const min = Math.min(...ws), max = Math.max(...ws);
  const step = [1, 2.5, 5, 10, 20, 25, 50, 100].find(s => s >= (max - min) / 3) || 100;
  let lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  if (hi === lo) { hi += step; lo = Math.max(0, lo - step); }
  const t0 = parseDate(pts[0].date).getTime(), t1 = parseDate(pts[pts.length - 1].date).getTime();
  const x = p => t1 === t0 ? L + (W - L - R) / 2 : L + (parseDate(p.date).getTime() - t0) / (t1 - t0) * (W - L - R);
  const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`).join('');
  const short = s => parseDate(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  const xl = `<text x="${L}" y="${H - 6}">${short(pts[0].date)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${short(pts[pts.length - 1].date)}</text>`;
  const line = `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p.weight).toFixed(1)}`).join('')}" class="line"/>`;
  const dots = pts.map((p, i) => {
    const r = RATINGS.find(q => q.key === p.rating);
    const label = `${fmtDate(p.date)} · ${fmtKg(p.weight)}${r ? ' · ' + r.label : ''}`;
    return `<circle cx="${x(p)}" cy="${y(p.weight)}" r="4.5" class="dot"/>
      <circle cx="${x(p)}" cy="${y(p.weight)}" r="16" class="hit" data-action="chartpt" data-x="${(x(p) / W * 100).toFixed(1)}" data-y="${(y(p.weight) / H * 100).toFixed(1)}" data-label="${esc(label)}"/>`;
  }).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsverlauf">${grid}${xl}${line}${dots}</svg>
    <div class="chart-tip" hidden></div></div>
    <p class="muted small">Gewicht in kg${assisted ? ' (mehr = mehr Unterstützung)' : ''}. Punkt antippen für Details.</p>`;
}
function showChartTip(el) {
  const chart = el.closest('.chart');
  const tip = chart.querySelector('.chart-tip');
  chart.querySelectorAll('.dot.on').forEach(d => d.classList.remove('on'));
  el.previousElementSibling?.classList.add('on');
  tip.textContent = el.dataset.label;
  // Tooltip am Rand nach innen ausrichten, damit er nicht abgeschnitten wird
  const px = Number(el.dataset.x);
  tip.style.left = px + '%';
  tip.style.top = el.dataset.y + '%';
  tip.style.setProperty('--tx', px > 60 ? '-100%' : px < 40 ? '0%' : '-50%');
  tip.hidden = false;
}

function viewHistory() {
  const seg = `<div class="seg">
    <button class="${ui.histTab === 'trainings' ? 'on' : ''}" data-action="histtab" data-t="trainings">Trainings</button>
    <button class="${ui.histTab === 'devices' ? 'on' : ''}" data-action="histtab" data-t="devices">Geräte</button>
    <button class="${ui.histTab === 'muscles' ? 'on' : ''}" data-action="histtab" data-t="muscles">Muskeln</button></div>`;
  const body = ui.histTab === 'devices' ? historyDevices() : ui.histTab === 'muscles' ? historyMuscles() : historyTrainings();
  return `<h1>Verlauf</h1>${seg}${body}`;
}
const HEAT_PERIODS = [['last', 'Letztes'], ['week', 'Woche'], ['month', 'Monat'], ['30', '30 Tage']];
function historyMuscles() {
  const ts = doneTrainings();
  const p = ui.heatPeriod;
  const today = todayStr();
  const sel = p === 'last' ? ts.slice(0, 1)
    : p === 'week' ? ts.filter(t => weekKey(t.date) === weekKey(today))
    : p === 'month' ? ts.filter(t => t.date.slice(0, 7) === today.slice(0, 7))
    : ts.filter(t => daysBetween(t.date, today) < 30);
  const chips = `<div class="chips period">${HEAT_PERIODS.map(([k, l]) => `<button class="chip ${p === k ? 'p' : ''}" data-action="heatperiod" data-p="${k}">${l}</button>`).join('')}</div>`;
  const info = sel.length ? `<p class="muted small">${sel.length === 1 ? fmtDate(sel[0].date) : sel.length + ' Trainings'} · Farbe im Verhältnis zum meisttrainierten Muskel</p>` : '';
  return `${chips}${info}${heatmapHtml(sel)}`;
}
function historyDevices() {
  const rows = state.devices
    .map(d => ({ d, h: deviceHistory(d.id) }))
    .filter(x => x.h.length)
    .sort((a, b) => b.h[0].date.localeCompare(a.h[0].date));
  if (!rows.length) return '<p class="muted">Noch keine Geräte trainiert.</p>';
  return `<ul class="list">${rows.map(({ d, h }) => {
    const ws = h.map(x => x.weight).filter(w => w != null);
    return `<li class="row pick"><button class="row-main" data-action="stats" data-id="${d.id}">
      <span class="name">${esc(d.name)}</span>
      <span class="meta">${h.length}× trainiert · ${d.assisted ? 'min' : 'max'} ${ws.length ? fmtKg(d.assisted ? Math.min(...ws) : Math.max(...ws)) : '–'} · zuletzt ${agoText(h[0].date)}</span>
    </button><span class="muted chev">${I.right}</span></li>`;
  }).join('')}</ul>`;
}
function historyTrainings() {
  const ts = doneTrainings();
  const thisWeek = weekKey(todayStr());
  const week = ts.filter(t => weekKey(t.date) === thisWeek).length;
  const month = ts.filter(t => t.date.slice(0, 7) === todayStr().slice(0, 7)).length;
  const streak = streakWeeks(ts);
  const quote = ts.length ? Math.round(ts.reduce((s, t) => s + Math.min(1, trainingDone(t).length / Math.max(1, t.planned.length)), 0) / ts.length * 100) : 0;
  const stats = `<div class="stats four">
    <div class="stat"><b>${week}</b><span>diese Woche</span></div>
    <div class="stat"><b>${month}</b><span>diesen Monat</span></div>
    <div class="stat"><b>${streak}</b><span>Wochen in Folge</span></div>
    <div class="stat"><b>${quote} %</b><span>Plan erledigt (Ø)</span></div></div>`;
  if (!ts.length) return `${stats}${calendarHtml(ts)}<p class="muted">Noch keine Trainings gespeichert.</p>`;
  const cards = ts.map(t => {
    const done = trainingDone(t);
    const times = done.map(e => e.doneAt).filter(Boolean);
    const sub = [
      done.length === t.planned.length ? 'Plan komplett' : '',
      times.length > 1 && Math.max(...times) - Math.min(...times) >= 60000 ? fmtDuration(Math.max(...times) - Math.min(...times)) : ''
    ].filter(Boolean).join(' · ');
    const open = ui.open.has(t.id);
    const details = open ? `<ul class="hist">${t.planned.map(id => {
      const e = t.entries[id];
      const name = e?.name || dev(id)?.name || 'Gerät';
      return e?.done
        ? `<li><span class="iline">${I.check}${esc(name)}</span><span>${fmtKg(e.weight)}</span><span>${e.rating ? ICON[e.rating] : ''}</span></li>`
        : `<li class="skipped"><span>– ${esc(name)}</span><span>ausgelassen</span><span></span></li>`;
    }).join('')}</ul>
      <div class="row-btns three pad"><button class="btn" data-action="heat" data-id="${t.id}">${I.body}Muskeln</button>
        <button class="btn" data-action="tedit" data-id="${t.id}">Bearbeiten</button>
        <button class="btn danger" data-action="tdel" data-id="${t.id}">Löschen</button></div>` : '';
    return `<li class="train" id="t-${t.id}"><button data-action="expand" data-id="${t.id}">
        <span><b>${fmtDate(t.date)}</b><br><span class="small muted">${sub}</span></span>
        <span class="count">${done.length} von ${t.planned.length} ${open ? I.up : I.down}</span></button>${details}</li>`;
  }).join('');
  return `${stats}${calendarHtml(ts)}<ul class="list">${cards}</ul>`;
}

// Auswertung eines Geräts
function sheetStats(id) {
  const d = dev(id);
  const h = deviceHistory(id);
  const asc = [...h].reverse();
  const ws = asc.map(p => p.weight).filter(w => w != null);
  const best = ws.length ? (d.assisted ? Math.min(...ws) : Math.max(...ws)) : null;
  const diff = ws.length > 1 ? ws[ws.length - 1] - ws[0] : null;
  const diffTxt = diff == null ? '–' : (diff > 0 ? '+' : diff < 0 ? '−' : '±') + fmtNum(Math.abs(diff)) + ' kg';
  const counts = Object.fromEntries(RATINGS.map(r => [r.key, h.filter(x => x.rating === r.key).length]));
  return `<div class="sheet-head"><h2>${esc(d.name)}</h2><button class="icon" data-action="close" aria-label="schließen">${I.close}</button></div>
    <div class="stats">
      <div class="stat"><b>${best == null ? '–' : fmtNum(best)}</b><span>${d.assisted ? 'wenigste Hilfe (kg)' : 'Höchstgewicht (kg)'}</span></div>
      <div class="stat"><b>${diffTxt}</b><span>seit ${asc.length ? parseDate(asc[0].date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) : '–'}</span></div>
      <div class="stat"><b>${h.length}×</b><span>trainiert</span></div></div>
    ${chartHtml(asc, d.assisted)}
    <p class="muted small">Bewertungen: ${RATINGS.map(r => `${counts[r.key]}× ${r.label}`).join(' · ')}</p>
    <h3>Alle Trainings</h3>
    <ul class="hist card" style="padding:0">${h.map(x => `<li><span>${fmtDate(x.date)}</span><span>${fmtKg(x.weight)}</span><span>${x.rating ? ICON[x.rating] : ''}</span></li>`).join('')}</ul>`;
}

// Ein vergangenes Training korrigieren
function sheetTrainEdit(tid) {
  const t = state.trainings.find(x => x.id === tid);
  if (!t) return '';
  const rows = t.planned.map(id => {
    const e = t.entries[id];
    const name = e?.name || dev(id)?.name || 'Gerät';
    const done = !!e?.done;
    return `<li class="row ${done ? 'done' : ''}">
      <button class="check" data-action="tedone" data-t="${t.id}" data-id="${id}" aria-label="${esc(name)} erledigt">${done ? I.check : ''}</button>
      <div class="row-main"><span class="name">${esc(name)}</span></div>
      <label class="weight te"><input class="te-w" data-t="${t.id}" data-id="${id}" inputmode="decimal" value="${fmtNum(e?.weight)}" placeholder="–" aria-label="Gewicht"> kg</label>
      ${done ? `<div class="rate">${rateButtons(e.rating, `data-action="terate" data-t="${t.id}" data-id="${id}"`)}</div>` : ''}
    </li>`;
  }).join('');
  return `<div class="sheet-head"><h2>${fmtDate(t.date)}</h2><button class="btn primary" data-action="close">Fertig</button></div>
    <p class="muted small">Änderungen werden sofort gespeichert. Das aktuelle Gewicht der Geräte bleibt unverändert.</p>
    <ul class="list">${rows}</ul>
    <button class="btn danger block" data-action="tdel" data-id="${t.id}">Training löschen</button>`;
}
function sheetHeat(tid) {
  const t = state.trainings.find(x => x.id === tid);
  if (!t) return '';
  return `<div class="sheet-head"><h2>Muskeln · ${fmtDate(t.date)}</h2><button class="icon" data-action="close" aria-label="schließen">${I.close}</button></div>
    <p class="muted small">${trainingDone(t).length} Geräte · Farbe im Verhältnis zum meisttrainierten Muskel</p>
    ${heatmapHtml([t])}`;
}
function teEntry(tid, id) {
  const t = state.trainings.find(x => x.id === tid);
  if (!t.entries[id]) t.entries[id] = { name: dev(id)?.name || 'Gerät', weight: dev(id)?.weight ?? null, rating: null, done: false, doneAt: null, setsDone: 0 };
  return t.entries[id];
}
function deleteTraining(tid) {
  const t = state.trainings.find(x => x.id === tid);
  if (!t || !confirm(`Training vom ${fmtDate(t.date)} löschen? Das lässt sich nicht rückgängig machen.`)) return;
  state.trainings = state.trainings.filter(x => x.id !== tid);
  save();
  toast('Training gelöscht');
  if (ui.sheet) closeSheet(); else render();
}

const canShareFiles = (() => {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }); }
  catch { return false; }
})();
function viewData() {
  const persist = ui.persisted === true
    ? 'Der Browser hat zugesagt, die Daten dauerhaft zu behalten.'
    : 'Der Browser kann die Daten bei Speichermangel löschen. Mach regelmäßig eine Sicherung.';
  return `<h1>Daten</h1>
    <p class="muted small">Alle Daten liegen nur auf diesem Handy. Wenn du die Browserdaten von Chrome löschst, sind sie weg – außer du hast eine Sicherung.</p>
    <div class="card"><h3>Sicherung exportieren</h3>
      <p class="small muted">Speichert alle Geräte, deinen Plan und alle Trainings in einer Datei.
      ${state.lastExport ? 'Letzte Sicherung: ' + fmtDate(state.lastExport) + '.' : 'Noch keine Sicherung gemacht.'}</p>
      ${canShareFiles ? '<button class="btn primary block" data-action="share">In Cloud speichern (Google Drive, pCloud …)</button>' : ''}
      <button class="btn block" data-action="download">Datei herunterladen</button></div>
    <div class="card"><h3>Sicherung importieren</h3>
      <p class="small muted">Ersetzt alle aktuellen Daten durch die Daten aus der Datei.</p>
      <label class="btn block">Sicherungsdatei auswählen<input type="file" id="import-file" accept=".json,.txt,application/json,text/plain" hidden></label></div>
    <div class="card"><h3>Speicher</h3><p class="small muted">${persist}</p></div>`;
}

// ---------- Bottom Sheets ----------
function sheetDevice(id) {
  const d = dev(id);
  if (!d) return '';
  const t = todayTraining(false);
  const e = t?.entries[id];
  const done = !!e?.done;
  const hist = deviceHistory(id, true);
  const twice = r => hist.length >= 2 && hist[0].rating === r && hist[1].rating === r;
  let tip = '';
  if (twice('leicht')) tip = `Die letzten 2 Male war es zu leicht – ${d.assisted ? 'Unterstützung verringern?' : 'Gewicht erhöhen?'}`;
  else if (twice('schwer')) tip = `Die letzten 2 Male war es zu schwer – ${d.assisted ? 'mehr Unterstützung?' : 'Gewicht etwas reduzieren?'}`;
  const chips = d.primary.map(m => `<span class="chip p">${esc(m)}</span>`).join('') + d.secondary.map(m => `<span class="chip s">${esc(m)}</span>`).join('');
  const sets = setList(d);
  const setsDone = e?.setsDone || 0;
  return `<div class="sheet-head"><h2>${esc(d.name)}</h2><button class="icon" data-action="close" aria-label="schließen">${I.close}</button></div>
    ${d.image ? `<img class="device-img" src="${d.image}" alt="${esc(d.name)}" data-action="zoomimg">` : ''}
    ${tip ? `<div class="banner tip">${tip}</div>` : ''}
    <div class="weight-ctl">
      <button class="step" data-action="wstep" data-id="${id}" data-dir="-1" aria-label="weniger">−</button>
      <label class="weight-input"><input id="w-input" data-id="${id}" inputmode="decimal" value="${fmtNum(d.weight)}" placeholder="0" aria-label="Gewicht"><span>kg</span></label>
      <button class="step" data-action="wstep" data-id="${id}" data-dir="1" aria-label="mehr">+</button>
    </div>
    <p class="muted small center">Schritt ${fmtNum(d.step)} kg${d.assisted ? ' · mehr Gewicht = mehr Unterstützung' : ''}</p>
    <h3>Sätze</h3>
    <div class="setchips">${sets.map((s, i) => `<button class="setchip ${i < setsDone ? 'on' : ''}" data-action="set" data-id="${id}" data-i="${i}"><small>Satz ${i + 1}</small>${esc(s)}</button>`).join('')}</div>
    <p class="muted small">Satz antippen = erledigt, die Pause startet automatisch.</p>
    <button class="btn block" data-action="timerstart" data-id="${id}">${I.timer}Pause starten (${fmtClock(d.rest)})</button>
    <button class="btn block ${done ? '' : 'primary'}" data-action="toggle" data-id="${id}">${done ? I.check + 'Erledigt – rückgängig' : 'Ganzes Gerät abhaken'}</button>
    ${done ? `<p class="muted small center" style="margin-top:14px">Wie war das Gewicht?</p><div class="rate big">${smileys(id, e.rating)}</div>` : ''}
    <h3>Ausführung</h3><p class="hints">${esc(d.hints) || '<span class="muted">Keine Hinweise</span>'}</p>
    <h3>Muskeln</h3><div class="chips">${chips || '<span class="muted">Keine zugeordnet</span>'}</div>
    ${deviceHistory(id).length >= 2 ? `<h3>Verlauf</h3>${chartHtml([...deviceHistory(id)].reverse(), d.assisted)}` : ''}
    <h3>Letzte Male</h3>
    ${hist.length ? `<ul class="hist card" style="padding:0">${hist.slice(0, 5).map(h => `<li><span>${fmtDate(h.date)}</span><span>${fmtKg(h.weight)}</span><span>${h.rating ? ICON[h.rating] : ''}</span></li>`).join('')}</ul>` : '<p class="muted">Noch nie trainiert.</p>'}
    ${d.image ? '' : `<label class="btn block">${I.camera}Foto vom Gerät hinzufügen<input type="file" accept="image/*" id="img-quick" data-id="${id}" hidden></label>`}
    <div class="row-btns">
      <button class="btn" data-action="edit" data-id="${id}">Bearbeiten</button>
      ${state.plan.includes(id) ? `<button class="btn danger" data-action="planremove" data-id="${id}">Aus Plan entfernen</button>` : ''}
      ${isAdhoc(t, id) && !done ? `<button class="btn danger" data-action="adhocremove" data-id="${id}">Aus heute entfernen</button>` : ''}
    </div>
    ${isAdhoc(t, id) ? `<button class="btn block" data-action="adhoctoplan" data-id="${id}">Dauerhaft in den Plan übernehmen</button>` : ''}`;
}

function sheetPicker() {
  const adhoc = ui.pickMode === 'adhoc';
  return `<div class="sheet-head"><h2>${adhoc ? 'Gerät nur für heute' : 'Geräte hinzufügen'}</h2><button class="btn primary" data-action="close">Fertig</button></div>
    ${adhoc ? '<p class="muted small">Diese Geräte kommen nur ins heutige Training, nicht in deinen Plan. Beim Beenden kannst du sie übernehmen.</p>' : ''}
    <input id="picker-q" class="search" placeholder="Suchen (Name oder Muskel) …" value="${esc(ui.q)}">
    <ul class="list" id="picker-list">${pickerList()}</ul>`;
}
function pickerList() {
  if (ui.pickMode === 'adhoc') return adhocPickerList();
  const q = ui.q.trim().toLowerCase();
  const items = state.devices
    .filter(d => !q || d.name.toLowerCase().includes(q) || [...d.primary, ...d.secondary].some(m => m.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map(d => {
      const inPlan = state.plan.includes(d.id);
      const last = deviceHistory(d.id)[0];
      return `<li class="row pick ${inPlan ? 'done' : ''}">
        <button class="row-main" data-action="pick" data-id="${d.id}"><span class="name">${esc(d.name)}</span>
          <span class="meta">${esc(d.primary.join(', '))} · ${last ? 'zuletzt ' + agoText(last.date) : 'noch nie'}${d.weight != null ? ' · ' + fmtKg(d.weight) : ''}</span></button>
        <button class="check" data-action="pick" data-id="${d.id}" aria-label="${inPlan ? 'entfernen' : 'hinzufügen'}">${inPlan ? I.check : ''}</button></li>`;
    }).join('');
  return items || '<li class="muted">Nichts gefunden.</li>';
}
function adhocPickerList() {
  const q = ui.q.trim().toLowerCase();
  const t = todayTraining(false);
  const items = state.devices
    .filter(d => !state.plan.includes(d.id))
    .filter(d => !q || d.name.toLowerCase().includes(q) || [...d.primary, ...d.secondary].some(m => m.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map(d => {
      const on = isAdhoc(t, d.id);
      const last = deviceHistory(d.id)[0];
      return `<li class="row pick ${on ? 'done' : ''}">
        <button class="row-main" data-action="adhocpick" data-id="${d.id}"><span class="name">${esc(d.name)}</span>
          <span class="meta">${esc(d.primary.join(', '))} · ${last ? 'zuletzt ' + agoText(last.date) : 'noch nie'}${d.weight != null ? ' · ' + fmtKg(d.weight) : ''}</span></button>
        <button class="check" data-action="adhocpick" data-id="${d.id}" aria-label="${on ? 'entfernen' : 'hinzufügen'}">${on ? I.check : ''}</button></li>`;
    }).join('');
  return items || '<li class="muted">Nichts gefunden. Geräte aus deinem Plan stehen schon in der Liste.</li>';
}

function sheetEndAsk() {
  const ids = (todayTraining(false)?.adhoc || []).filter(id => dev(id) && !state.plan.includes(id));
  const n = ids.filter(id => ui.endSel.has(id)).length;
  return `<div class="sheet-head"><h2>Training beenden</h2><button class="icon" data-action="close" aria-label="abbrechen">${I.close}</button></div>
    <p>Du hattest heute ${ids.length === 1 ? 'ein Gerät' : ids.length + ' Geräte'} zusätzlich dabei. In deinen Plan übernehmen?</p>
    <ul class="list">${ids.map(id => {
      const on = ui.endSel.has(id);
      return `<li class="row pick ${on ? 'done' : ''}"><button class="row-main" data-action="endsel" data-id="${id}"><span class="name">${esc(dev(id).name)}</span></button>
        <button class="check" data-action="endsel" data-id="${id}" aria-label="auswählen">${on ? I.check : ''}</button></li>`;
    }).join('')}</ul>
    <button class="btn primary block" data-action="endnone">Keine hinzufügen</button>
    <button class="btn block" data-action="endadd" ${n ? '' : 'disabled'}>${n === ids.length ? 'Alle' : n} hinzufügen</button>`;
}

function openEdit(id) {
  const d = id ? dev(id) : null;
  ui.draft = newDevice(d || { id: 'eigen-' + uid(), custom: true });
  ui.draftNew = !d;
  openSheet({ type: 'edit' });
}
function sheetEdit() {
  const d = ui.draft;
  return `<div class="sheet-head"><h2>${ui.draftNew ? 'Neues Gerät' : 'Gerät bearbeiten'}</h2><button class="icon" data-action="close" aria-label="schließen">${I.close}</button></div>
    <label class="field">Name<input data-draft="name" value="${esc(d.name)}" placeholder="z. B. Brustpresse"></label>
    <h3>Bild</h3><div id="img-area">${imgArea()}</div>
    <label class="field">Standardsätze (mit / trennen)<input data-draft="sets" value="${esc(d.sets)}" placeholder="10 / 10 / bis Versagen"></label>
    <div class="two">
      <label class="field">Gewichtsschritt (kg)<input data-draft="step" inputmode="decimal" value="${fmtNum(d.step)}"></label>
      <label class="field">Pause (Sekunden)<input data-draft="rest" inputmode="numeric" value="${d.rest}"></label>
    </div>
    <label class="field check-field"><input type="checkbox" data-draft="assisted" ${d.assisted ? 'checked' : ''}> Unterstützungs-Gerät (mehr Gewicht = leichter)</label>
    <label class="field">Ausführungshinweise<textarea data-draft="hints" rows="4">${esc(d.hints)}</textarea></label>
    <h3>Muskeln</h3><p class="muted small">Antippen wechselt: <b>primär</b> → sekundär → keine</p>
    <div class="chips" id="muscle-chips">${muscleChips()}</div>
    <button class="btn primary block" data-action="savedev">Speichern</button>
    ${ui.draftNew ? '' : '<button class="btn danger block" data-action="deldev">Gerät löschen</button>'}`;
}
function imgArea() {
  const d = ui.draft;
  return d.image
    ? `<img class="device-img" src="${d.image}" alt=""><button class="btn danger block" data-action="imgremove">Bild entfernen</button>`
    : `<label class="btn block">${I.camera}Foto aufnehmen oder auswählen<input type="file" accept="image/*" id="img-file" hidden></label>
       <p class="muted small">Tipp: Bilder aus dem Internet erst in der Galerie speichern, dann hier auswählen.</p>`;
}
function muscleChips() {
  const d = ui.draft;
  return MUSCLES.map(m => {
    const c = d.primary.includes(m) ? 'p' : d.secondary.includes(m) ? 's' : '';
    return `<button class="chip ${c}" data-action="muscle" data-m="${esc(m)}">${esc(m)}</button>`;
  }).join('');
}
function cycleMuscle(m) {
  const d = ui.draft;
  if (d.primary.includes(m)) { d.primary = d.primary.filter(x => x !== m); d.secondary.push(m); }
  else if (d.secondary.includes(m)) d.secondary = d.secondary.filter(x => x !== m);
  else d.primary.push(m);
  $('#muscle-chips').innerHTML = muscleChips();
}
function saveDevice() {
  const d = ui.draft;
  d.name = d.name.trim();
  if (!d.name) { toast('Bitte einen Namen eingeben'); return; }
  d.step = parseNum(d.step) || DEFAULT_STEP;
  d.sets = (d.sets || '').trim() || DEFAULT_SETS;
  d.rest = Math.round(parseNum(d.rest)) || DEFAULT_REST;
  const existing = dev(d.id);
  if (existing) Object.assign(existing, { name: d.name, sets: d.sets, step: d.step, rest: d.rest, image: d.image, assisted: d.assisted, hints: d.hints, primary: d.primary, secondary: d.secondary });
  else state.devices.push(d);
  save();
  toast('Gespeichert');
  closeSheet();
}
function deleteDevice() {
  const d = ui.draft;
  if (!confirm(`„${d.name}“ löschen? Alte Trainings behalten den Eintrag im Verlauf.`)) return;
  state.devices = state.devices.filter(x => x.id !== d.id);
  state.plan = state.plan.filter(x => x !== d.id);
  if (!d.custom && !state.removedStarter.includes(d.id)) state.removedStarter.push(d.id);
  syncToday();
  save();
  toast('Gerät gelöscht');
  closeSheet();
}

let sheetHistory = false;
function openSheet(s) {
  if (!ui.sheet && !sheetHistory) { history.pushState({ sheet: 1 }, ''); sheetHistory = true; }
  ui.sheet = s;
  render(true);
}
function closeSheet() {
  ui.sheet = null;
  if (sheetHistory) { sheetHistory = false; history.back(); }
  render();
}
// Android-Zurück-Taste schließt das Fenster statt die App
window.addEventListener('popstate', () => {
  sheetHistory = false;
  if (ui.sheet) { ui.sheet = null; render(); }
});

// ---------- Export / Import ----------
function backupFile(ext) {
  const data = JSON.stringify({ app: 'gym-tracker', version: 1, exportedAt: new Date().toISOString(), state }, null, 1);
  const name = `gym-tracker-sicherung-${todayStr()}.${ext}`;
  return new File([data], name, { type: ext === 'txt' ? 'text/plain' : 'application/json' });
}
function markExported() { state.lastExport = todayStr(); save(); render(); }
async function shareBackup() {
  // Android lässt JSON-Dateien nicht teilen, daher als .txt (Inhalt bleibt JSON)
  try {
    await navigator.share({ files: [backupFile('txt')], title: 'Gym-Tracker Sicherung' });
    markExported();
    toast('Sicherung geteilt');
  } catch (e) {
    if (e.name !== 'AbortError') toast('Teilen fehlgeschlagen: ' + e.message);
  }
}
function downloadBackup() {
  const f = backupFile('json');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  markExported();
  toast('Sicherung gespeichert (Ordner „Downloads“)');
}
async function importBackup(file) {
  try {
    const obj = JSON.parse(await file.text());
    if (obj.app !== 'gym-tracker' || !obj.state || !Array.isArray(obj.state.devices)) throw new Error('Das ist keine Gym-Tracker-Sicherung.');
    const n = (obj.state.trainings || []).length;
    const when = obj.exportedAt ? new Date(obj.exportedAt).toLocaleDateString('de-DE') : 'unbekannt';
    if (!confirm(`Sicherung vom ${when} mit ${n} Trainings einspielen?\n\nAlle aktuellen Daten auf diesem Handy werden ersetzt.`)) return;
    state = migrate(obj.state);
    await save();
    toast('Sicherung eingespielt');
    ui.tab = 'training';
    render();
  } catch (e) {
    toast('Import fehlgeschlagen: ' + e.message);
  }
}

// ---------- Zeichnen ----------
function render(newSheet) {
  const views = { training: viewTraining, plan: viewPlan, devices: viewDevices, history: viewHistory, data: viewData };
  $('#main').innerHTML = views[ui.tab]();
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  updateWakeLock();
  const sh = $('#sheet');
  if (!ui.sheet) { sh.hidden = true; sh.innerHTML = ''; return; }
  const oldBody = sh.querySelector('.sheet-body');
  const scroll = !newSheet && oldBody ? oldBody.scrollTop : 0;
  const s = ui.sheet;
  const html = s.type === 'device' ? sheetDevice(s.id)
    : s.type === 'picker' ? sheetPicker()
    : s.type === 'stats' ? sheetStats(s.id)
    : s.type === 'trainedit' ? sheetTrainEdit(s.id)
    : s.type === 'heat' ? sheetHeat(s.id)
    : s.type === 'endask' ? sheetEndAsk()
    : sheetEdit();
  sh.innerHTML = `<div class="backdrop" data-action="close"></div><div class="sheet-body" role="dialog"><div class="grabber"></div>${html}</div>`;
  sh.querySelector('.sheet-body').scrollTop = scroll;
  if (newSheet) sh.querySelector('.sheet-body').style.animation = '';
  else sh.querySelector('.sheet-body').style.animation = 'none';
  sh.hidden = false;
}

// ---------- Eingaben ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const { action, id } = el.dataset;
  switch (action) {
    case 'tab': ui.tab = el.dataset.tab; if (ui.sheet) closeSheet(); else render(); window.scrollTo(0, 0); break;
    case 'toggle': toggleDone(id); break;
    case 'rate': setRating(id, el.dataset.r); break;
    case 'open': openSheet({ type: 'device', id }); break;
    case 'close': closeSheet(); break;
    case 'end': requestEnd(); break;
    case 'endsel': ui.endSel.has(id) ? ui.endSel.delete(id) : ui.endSel.add(id); render(); break;
    case 'endnone': finishEnd(false); break;
    case 'endadd': finishEnd(true); break;
    case 'adhocpicker': ui.q = ''; ui.pickMode = 'adhoc'; openSheet({ type: 'picker' }); break;
    case 'adhocpick': adhocToggle(id); $('#picker-list').innerHTML = pickerList(); $('#main').innerHTML = viewTraining(); break;
    case 'adhocremove': if (adhocToggle(id)) closeSheet(); break;
    case 'adhoctoplan': state.plan.push(id); syncToday(); save(); toast(`${dev(id).name} ist jetzt im Plan`); render(); break;
    case 'wstep': {
      const d = dev(id);
      const v = Math.max(0, Math.round(((d.weight ?? 0) + Number(el.dataset.dir) * d.step) * 100) / 100);
      setWeight(id, v);
      break;
    }
    case 'planremove': planRemove(id); if (ui.sheet) closeSheet(); else render(); break;
    case 'move': planMove(Number(el.dataset.i), Number(el.dataset.dir)); break;
    case 'picker': ui.q = ''; ui.pickMode = 'plan'; openSheet({ type: 'picker' }); break;
    case 'pick': planToggle(id); $('#picker-list').innerHTML = pickerList(); $('#main').innerHTML = viewPlan(); break;
    case 'edit': openEdit(id); break;
    case 'newdev': openEdit(null); break;
    case 'muscle': cycleMuscle(el.dataset.m); break;
    case 'savedev': saveDevice(); break;
    case 'deldev': deleteDevice(); break;
    case 'expand': ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id); render(); break;
    case 'share': shareBackup(); break;
    case 'download': downloadBackup(); break;
    case 'set': tapSet(id, Number(el.dataset.i)); break;
    case 'timerstart': { const d = dev(id); startTimer(d.rest, d.name); updateWakeLock(); break; }
    case 'timeradd': adjustTimer(Number(el.dataset.s)); break;
    case 'timerstop': stopTimer(); break;
    case 'zoomimg': el.classList.toggle('full'); break;
    case 'imgremove': ui.draft.image = null; $('#img-area').innerHTML = imgArea(); break;
    case 'histtab': ui.histTab = el.dataset.t; render(); break;
    case 'calnav': {
      const [y, m] = ui.calMonth.split('-').map(Number);
      ui.calMonth = todayStr(new Date(y, m - 1 + Number(el.dataset.dir), 1)).slice(0, 7);
      render();
      break;
    }
    case 'calday': ui.open.add(id); render(); document.getElementById('t-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); break;
    case 'stats': openSheet({ type: 'stats', id }); break;
    case 'chartpt': showChartTip(el); break;
    case 'muscletip': showMuscleTip(el); break;
    case 'heat': openSheet({ type: 'heat', id }); break;
    case 'heatperiod': ui.heatPeriod = el.dataset.p; render(); break;
    case 'tedit': openSheet({ type: 'trainedit', id }); break;
    case 'tdel': deleteTraining(id); break;
    case 'tedone': { const en = teEntry(el.dataset.t, id); en.done = !en.done; save(); render(); break; }
    case 'terate': { const en = teEntry(el.dataset.t, id); en.rating = en.rating === el.dataset.r ? null : el.dataset.r; save(); render(); break; }
  }
});
// Diagramm: Punkte auch per Maus-Hover zeigen
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  if (e.target.dataset?.action === 'chartpt') showChartTip(e.target);
  const m = e.target.closest?.('.m[data-action=muscletip]');
  if (m) showMuscleTip(m);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'w-input') setWeight(t.dataset.id, parseNum(t.value));
  if (t.classList.contains('te-w')) { teEntry(t.dataset.t, t.dataset.id).weight = parseNum(t.value); save(); }
  if (t.id === 'import-file' && t.files[0]) { importBackup(t.files[0]); t.value = ''; }
  if ((t.id === 'img-file' || t.id === 'img-quick') && t.files[0]) {
    try {
      const data = await resizeImage(t.files[0]);
      if (t.id === 'img-file') { ui.draft.image = data; $('#img-area').innerHTML = imgArea(); }
      else { dev(t.dataset.id).image = data; await save(); render(); toast('Foto gespeichert'); }
    } catch (err) { toast(err.message); }
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'picker-q') { ui.q = t.value; $('#picker-list').innerHTML = pickerList(); }
  if (t.dataset.draft && ui.draft) ui.draft[t.dataset.draft] = t.type === 'checkbox' ? t.checked : t.value;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'w-input') e.target.blur();
});
// Wenn die App wieder geöffnet wird (z. B. am nächsten Tag), neu zeichnen
document.addEventListener('visibilitychange', () => {
  if (!state) return;
  if (timer && !timer.finished && !document.hidden) { clearInterval(timerTick); timerTick = setInterval(updateTimer, 250); }
  if (!document.hidden) { updateTimer(); render(); } else updateWakeLock();
});

// ---------- Start ----------
async function init() {
  try {
    await store.open();
    const saved = await store.get('state');
    state = saved ? migrate(saved) : freshState();
    await save();
  } catch (e) {
    $('#main').innerHTML = `<div class="banner warn">Der Speicher konnte nicht geöffnet werden: ${esc(e.message)}</div>`;
    return;
  }
  if (navigator.storage?.persist) {
    try { ui.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch { /* egal */ }
  }
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
