'use strict';
// Muskel-Heatmap: vereinfachte Körperfigur von vorne und hinten.
// Formen sind für die linke Körperhälfte definiert und werden gespiegelt.
// Koordinaten: 200 × 390, Körpermitte bei x = 100.

const MIRROR = 'matrix(-1 0 0 1 200 0)';

const BODY_CENTER = `
  <ellipse cx="100" cy="30" rx="17" ry="21"/>
  <rect x="91" y="46" width="18" height="16" rx="4"/>
  <path d="M70,66 Q100,58 130,66 L134,110 Q130,150 128,176 L72,176 Q70,150 66,110 Z"/>
  <path d="M72,170 L128,170 L134,206 Q100,214 66,206 Z"/>`;
const BODY_LEFT = `
  <rect x="45" y="72" width="21" height="76" rx="10"/>
  <rect x="41" y="142" width="17" height="66" rx="8"/>
  <ellipse cx="48" cy="216" rx="7" ry="10"/>
  <rect x="67" y="198" width="32" height="96" rx="14"/>
  <ellipse cx="83" cy="298" rx="11" ry="9"/>
  <rect x="71" y="300" width="22" height="72" rx="10"/>
  <ellipse cx="80" cy="380" rx="12" ry="6"/>`;

const MUSCLE_SHAPES = {
  front: [
    ['Trapez/oberer Rücken', '<path d="M92,60 L73,70 Q86,69 95,66 Z"/>'],
    ['Brust', '<path d="M98,72 L98,104 Q84,110 72,102 Q67,88 73,77 Q85,70 98,72 Z"/>'],
    ['Vordere Schulter', '<ellipse cx="67" cy="82" rx="8" ry="12"/>'],
    ['Seitliche Schulter', '<ellipse cx="55" cy="84" rx="7" ry="13"/>'],
    ['Bizeps', '<ellipse cx="55" cy="118" rx="8" ry="20"/>'],
    ['Unterarme', '<ellipse cx="50" cy="170" rx="7" ry="24"/>'],
    ['Seitliche Bauchmuskeln', '<rect x="74" y="110" width="13" height="56" rx="6"/>'],
    ['Bauch', '<rect x="89" y="108" width="22" height="64" rx="8"/>'],
    ['Abduktoren', '<ellipse cx="70" cy="202" rx="5" ry="13"/>'],
    ['Quadrizeps', '<ellipse cx="81" cy="248" rx="12" ry="40"/>'],
    ['Adduktoren', '<ellipse cx="95" cy="230" rx="4" ry="24"/>'],
    ['Waden', '<ellipse cx="77" cy="330" rx="6" ry="26"/>']
  ],
  back: [
    ['Trapez/oberer Rücken', '<path d="M100,52 L75,72 Q88,96 100,120 Z"/>'],
    ['Hintere Schulter', '<ellipse cx="67" cy="82" rx="8" ry="12"/>'],
    ['Seitliche Schulter', '<ellipse cx="55" cy="84" rx="7" ry="13"/>'],
    ['Latissimus', '<path d="M97,124 L76,96 Q67,112 72,138 Q84,156 97,162 Z"/>'],
    ['Unterer Rücken', '<rect x="87" y="148" width="26" height="26" rx="6"/>'],
    ['Trizeps', '<ellipse cx="55" cy="118" rx="8" ry="20"/>'],
    ['Unterarme', '<ellipse cx="50" cy="170" rx="7" ry="24"/>'],
    ['Abduktoren', '<ellipse cx="71" cy="186" rx="6" ry="10"/>'],
    ['Gesäß', '<ellipse cx="86" cy="200" rx="14" ry="16"/>'],
    ['Beinbeuger', '<ellipse cx="83" cy="254" rx="12" ry="34"/>'],
    ['Adduktoren', '<ellipse cx="96" cy="234" rx="3.5" ry="18"/>'],
    ['Waden', '<ellipse cx="82" cy="330" rx="10" ry="26"/>']
  ]
};

// Punkte pro Muskel: Hauptmuskel 1, mitbeansprucht 0,5 – je erledigtem Gerät
function muscleScores(trainings) {
  const sc = {};
  for (const m of MUSCLES) sc[m] = { score: 0, p: 0, s: 0 };
  for (const t of trainings) {
    for (const [id, e] of Object.entries(t.entries)) {
      if (!e.done) continue;
      const d = dev(id);
      if (!d) continue;
      for (const m of d.primary) if (sc[m]) { sc[m].score += 1; sc[m].p++; }
      for (const m of d.secondary) if (sc[m]) { sc[m].score += 0.5; sc[m].s++; }
    }
  }
  return sc;
}

// Farbskala hellgelb → orange → rot (v zwischen 0 und 1)
const HEAT_STOPS = [[0, [253, 230, 138]], [0.5, [251, 146, 60]], [1, [220, 38, 38]]];
function heatColor(v) {
  v = Math.max(0, Math.min(1, v));
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const [p1, c1] = HEAT_STOPS[i - 1], [p2, c2] = HEAT_STOPS[i];
    if (v <= p2) {
      const f = (v - p1) / (p2 - p1);
      return `rgb(${c1.map((c, k) => Math.round(c + (c2[k] - c) * f)).join(',')})`;
    }
  }
  return 'rgb(220,38,38)';
}
function muscleLabel(m, x, max) {
  if (!x.score) return `${m}: nicht trainiert`;
  const parts = [];
  if (x.p) parts.push(`${x.p}× Hauptmuskel`);
  if (x.s) parts.push(`${x.s}× mitbeansprucht`);
  return `${m}: ${parts.join(', ')} · ${Math.round(x.score / max * 100)} %`;
}

function bodySvg(view, sc, max) {
  const muscles = MUSCLE_SHAPES[view].map(([m, shape]) => {
    const x = sc[m];
    const fill = x.score ? heatColor(x.score / max) : 'var(--muscle0)';
    return `<g class="m" style="fill:${fill}" data-action="muscletip" data-label="${esc(muscleLabel(m, x, max))}">${shape}<g transform="${MIRROR}">${shape}</g></g>`;
  }).join('');
  return `<figure><svg viewBox="0 0 200 390" role="img" aria-label="Körper ${view === 'front' ? 'vorne' : 'hinten'}">
    <g class="body">${BODY_CENTER}${BODY_LEFT}<g transform="${MIRROR}">${BODY_LEFT}</g></g>${muscles}</svg>
    <figcaption>${view === 'front' ? 'Vorne' : 'Hinten'}</figcaption></figure>`;
}

// Ganze Heatmap; withList = Rangliste der Muskeln darunter (auch als Textansicht)
function heatmapHtml(trainings, withList = true) {
  const sc = muscleScores(trainings);
  const max = Math.max(0, ...Object.values(sc).map(x => x.score));
  if (!max) return '<p class="muted">In diesem Zeitraum wurde noch nichts trainiert.</p>';
  const ranked = MUSCLES.filter(m => sc[m].score).sort((a, b) => sc[b].score - sc[a].score);
  const missing = MUSCLES.filter(m => !sc[m].score);
  const list = withList ? `
    <ul class="heat-list">${ranked.map(m => `<li><span>${esc(m)}</span>
      <span class="hbar"><i style="width:${sc[m].score / max * 100}%;background:${heatColor(sc[m].score / max)}"></i></span>
      <span class="muted small">${Math.round(sc[m].score / max * 100)} %</span></li>`).join('')}</ul>
    ${missing.length ? `<p class="small"><b>Nicht trainiert:</b> <span class="muted">${missing.map(esc).join(', ')}</span></p>` : '<p class="small">Alle Muskelgruppen trainiert 💪</p>'}` : '';
  return `<div class="heatmap">
    <div class="figs">${bodySvg('front', sc, max)}${bodySvg('back', sc, max)}</div>
    <p class="heat-tip small">Muskel antippen für Details</p>
    <div class="heat-legend"><span><i class="none"></i>nicht trainiert</span><span><i class="grad"></i>wenig → am meisten</span></div>
    ${list}</div>`;
}
function showMuscleTip(el) {
  const hm = el.closest('.heatmap');
  hm.querySelectorAll('.m.on').forEach(x => x.classList.remove('on'));
  hm.querySelectorAll('.m').forEach(x => { if (x.dataset.label === el.dataset.label) x.classList.add('on'); });
  hm.querySelector('.heat-tip').textContent = el.dataset.label;
}
