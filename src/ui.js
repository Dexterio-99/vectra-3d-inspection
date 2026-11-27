import { HandLandmarker } from '@mediapipe/tasks-vision';
import { getPart, fmt, askInspector, loadCheck, LOADS, UNIT } from './catalog.js';
import { reserveUnit, payFee } from './stellar.js';
const $ = s => document.querySelector(s);
let sel = null, variant = '', logHTML = '';

function renderSpecs() {
  const el = $('#t-specs');
  if (!sel) { el.innerHTML = '<p class="hint">Click a part, or hover it with one hand and pinch.</p><p class="hint">Two open hands orbit the unit. Spread them to explode it.</p>'; return; }
  const p = getPart(sel), s = p.service || 0;
  el.innerHTML = `<h2>${p.name}</h2><span class="tag">${p.category}</span>
  <table>${Object.entries(p.specs).map(([k, v]) => `<tr><td>${k}</td><td>${fmt(v, variant)}</td></tr>`).join('')}</table>
  <div class="svc"><label>Serviceability ${s}/10</label><div class="bars">${Array.from({ length: 10 }, (_, i) => `<i class="${i < s ? 'on' : ''}"></i>`).join('')}</div></div>
  ${p.notes ? `<h3>Build notes</h3><p>${p.notes}</p>` : ''}${p.warn ? `<p class="warn">${p.warn}</p>` : ''}
  <p class="hash">Ledger ${p.stellarHash}</p>`;
}
function renderAI() {
  const p = sel ? getPart(sel) : null, el = $('#t-ai');
  el.innerHTML = `<h3>${p ? p.name : 'Whole unit'}</h3>
  <div class="chips">${(p?.ai || []).map(x => `<button data-q="${x.q}">${x.q}</button>`).join('') || '<p class="hint">Select a part for targeted questions.</p>'}</div>
  <h3>Load check</h3><div class="row"><select id="loadsel">${LOADS.map(l => `<option value="${l.id}">${l.label}</option>`).join('')}</select><button id="loadgo">Run</button></div>
  <div id="log">${logHTML}</div>`;
  const log = (q, a) => { logHTML += `<div class="q">${q}</div><div class="a">${a}</div>`; $('#log').innerHTML = logHTML; $('#log').scrollTop = 1e6; };
  el.querySelectorAll('.chips button').forEach(b => b.onclick = async () => {
    const q = b.dataset.q; b.disabled = true; log(q, '...');
    logHTML = logHTML.replace(/<div class="a">\.\.\.<\/div>$/, '');
    const a = await askInspector(sel, q, variant); b.disabled = false; logHTML += `<div class="a">${a.replace(/\n/g, '<br>')}</div>`; $('#log').innerHTML = logHTML; $('#log').scrollTop = 1e6;
  });
  $('#loadgo').onclick = () => { const id = $('#loadsel').value; log(LOADS.find(l => l.id === id).label, loadCheck(id, variant).replace(/\n/g, '<br>')); };
}

async function flow(title, fn) {
  const m = $('#modal'), c = $('#modalc'); m.hidden = false;
  c.innerHTML = `<h2>${title}</h2><ul id="steps"></ul><button id="mclose" hidden>Close</button>`;
  const r = await fn((msg, kind) => $('#steps').insertAdjacentHTML('beforeend', `<li class="${kind}">${msg}</li>`));
  $('#steps').insertAdjacentHTML('beforeend', `<li class="tx">tx ${r.tx.slice(0, 24)}... ledger ${r.ledger}</li>`);
  $('#mclose').hidden = false; $('#mclose').onclick = () => (m.hidden = true);
}

export const ui = {
  init() {
    document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
      document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
      for (const t of ['specs', 'ai', 'chain']) $('#t-' + t).hidden = t !== b.dataset.t;
    });
    $('#t-chain').innerHTML = `<div class="badge"><b>Verified hardware</b><span>Stellar Testnet ready</span></div>
    <table><tr><td>Unit ID</td><td>${UNIT.serial}</td></tr><tr><td>Batch</td><td>${UNIT.batch}</td></tr><tr><td>Hash</td><td>${UNIT.hash.slice(0, 16)}...</td></tr></table>
    <button class="pri" id="reserve">Reserve unit (25 USDC deposit)</button><button id="payfee">Pay inspection fee (0.5 XLM)</button>
    <p class="hint">Deposit is refundable. Wallet and ledger calls are simulated in stellar.js.</p>`;
    $('#reserve').onclick = () => flow('Reserve unit', reserveUnit);
    $('#payfee').onclick = () => flow('Inspection fee', payFee);
    renderSpecs(); renderAI();
  },
  setPill(t, hot) { const p = $('#pill'); p.textContent = t; p.dataset.hot = hot ? 1 : 0; },
  showPart(id, v) { sel = id; variant = v; renderSpecs(); renderAI(); },
  drawPip(video, o) {
    const c = $('#pipc'), x = c.getContext('2d'), W = c.width, H = c.height;
    x.save(); x.translate(W, 0); x.scale(-1, 1); x.drawImage(video, 0, 0, W, H); x.fillStyle = 'rgba(8,8,10,.45)'; x.fillRect(0, 0, W, H);
    for (const l of o.hands || []) {
      x.strokeStyle = '#ff4d1f'; x.lineWidth = 1.5;
      for (const { start: a, end: b } of HandLandmarker.HAND_CONNECTIONS) { x.beginPath(); x.moveTo(l[a].x * W, l[a].y * H); x.lineTo(l[b].x * W, l[b].y * H); x.stroke(); }
      x.fillStyle = '#fff'; for (const p of l) x.fillRect(p.x * W - 1.5, p.y * H - 1.5, 3, 3);
      const cx = (l[0].x + l[5].x + l[9].x + l[13].x + l[17].x) / 5 * W, cy = (l[0].y + l[5].y + l[9].y + l[13].y + l[17].y) / 5 * H;
      x.strokeStyle = '#fff'; x.beginPath(); x.arc(cx, cy, 7, 0, 6.3); x.stroke();
      if (o.pinching) { x.fillStyle = '#ff4d1f'; x.beginPath(); x.arc((l[4].x + l[8].x) / 2 * W, (l[4].y + l[8].y) / 2 * H, 8, 0, 6.3); x.fill(); }
    }
    x.restore();
    x.fillStyle = '#fff'; x.font = '12px monospace';
    (o.hands || []).forEach((l, i) => x.fillText(o.poses?.[i] || '', (1 - l[0].x) * c.width - 16, l[0].y * c.height + 18));
  },
};