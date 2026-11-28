import { HandLandmarker } from '@mediapipe/tasks-vision';
import { PARTS, getPart, fmt, askInspector, loadCheck, LOADS, UNIT } from './catalog.js';
import * as stellar from './stellar.js';
const $ = s => document.querySelector(s);
let sel = null, variant = '', logHTML = '';
const chain = { bal: null, verified: null, audit: {}, unlocked: false, reserved: false, receipts: [], msg: '' };
const short = a => `${a.slice(0, 5)}…${a.slice(-4)}`;

function renderSpecs() {
  const el = $('#t-specs');
  if (!sel) { el.innerHTML = '<p class="hint">Click a part, or hover it with one hand and pinch.</p><p class="hint">Two open hands orbit the unit. Two fists pulled apart explode it.</p>'; return; }
  const p = getPart(sel), s = p.service || 0, id = sel;
  el.innerHTML = `<h2>${p.name}</h2><span class="tag">${p.category}</span>
  <table>${Object.entries(p.specs).map(([k, v]) => `<tr><td>${k}</td><td>${fmt(v, variant)}</td></tr>`).join('')}</table>
  <div class="svc"><label>Serviceability ${s}/10</label><div class="bars">${Array.from({ length: 10 }, (_, i) => `<i class="${i < s ? 'on' : ''}"></i>`).join('')}</div></div>
  ${p.notes ? `<h3>Build notes</h3><p>${p.notes}</p>` : ''}${p.warn ? `<p class="warn">${p.warn}</p>` : ''}
  <p class="hash" id="phash">Ledger: checking…</p>`;
  const set = t => { if (sel === id && $('#phash')) $('#phash').textContent = t; };
  stellar.verifyPart(id).then(v => set(v.ok ? `On-chain match ${v.hash.slice(0, 16)}…` : v.found ? 'Hash mismatch on ledger' : 'Not on ledger yet')).catch(() => set('Ledger unavailable'));
}

function renderAI() {
  const p = sel ? getPart(sel) : null, el = $('#t-ai');
  el.innerHTML = `<h3>${p ? p.name : 'Whole unit'}</h3>
  <div class="chips">${(p?.ai || []).map(x => `<button data-q="${x.q}">${x.q}</button>`).join('') || '<p class="hint">Select a part for targeted questions.</p>'}</div>
  <h3>Load check</h3><div class="row"><select id="loadsel">${LOADS.map(l => `<option value="${l.id}">${l.label}</option>`).join('')}</select><button id="loadgo">Run</button></div>
  <div id="log">${logHTML}</div>`;
  const show = () => { $('#log').innerHTML = logHTML; $('#log').scrollTop = 1e6; };
  el.querySelectorAll('.chips button').forEach(b => b.onclick = async () => {
    const q = b.dataset.q; b.disabled = true; logHTML += `<div class="q">${q}</div>`; show();
    const a = await askInspector(sel, q, variant); b.disabled = false; logHTML += `<div class="a">${a.replace(/\n/g, '<br>')}</div>`; show();
  });
  $('#loadgo').onclick = () => { const id = $('#loadsel').value; logHTML += `<div class="q">${LOADS.find(l => l.id === id).label}</div><div class="a">${loadCheck(id, variant).replace(/\n/g, '<br>')}</div>`; show(); };
}

async function flow(title, fn) {
  const m = $('#modal'), c = $('#modalc'); m.hidden = false;
  c.innerHTML = `<h2>${title}</h2><ul id="steps"></ul><button id="mclose" hidden>Close</button>`;
  const add = (t, k) => $('#steps').insertAdjacentHTML('beforeend', `<li class="${k}">${t}</li>`);
  let r = null;
  try { r = await fn(add); add(`<a href="${stellar.explorer.tx(r.tx)}" target="_blank" rel="noopener">tx ${r.tx.slice(0, 20)}…</a> · ledger ${r.ledger}`, 'tx'); }
  catch (e) { console.error(e); add(e.message || String(e), 'err'); }
  $('#mclose').hidden = false; $('#mclose').onclick = () => (m.hidden = true);
  return r;
}

async function runVerify() { const r = await stellar.verifyAll(); chain.verified = r.unit; chain.audit = r.parts; }
async function act(label, fn) {
  chain.msg = label + '…'; renderChain();
  try { await fn(); chain.msg = ''; } catch (e) { console.error(e); chain.msg = e.message || String(e); }
  renderChain();
}
function auditTable() {
  const seen = new Set();
  const rows = Object.entries(PARTS).filter(([, p]) => !seen.has(p.name) && seen.add(p.name))
    .map(([id, p]) => `<tr><td>${p.name}</td><td>${p.service}/10 · ${chain.audit[id]?.ok ? 'on-chain' : 'unverified'}</td></tr>`).join('');
  return `<h3>Full audit</h3><table>${rows}</table>`;
}

function renderChain() {
  const el = $('#t-chain'), w = stellar.wallet, v = chain.verified;
  el.innerHTML = `
  <div class="badge ${v?.ok ? 'ok' : ''}"><b>${v ? (v.ok ? 'Verified on Stellar Testnet' : 'Not matched on ledger') : 'Not yet verified'}</b>
    <span>${v?.ok ? 'Unit record matches the VECTRA registry' : 'Check this unit against the on-chain registry'}</span>
    ${v?.ok ? `<a href="${stellar.explorer.acct(stellar.REGISTRY)}" target="_blank" rel="noopener">Registry ${short(stellar.REGISTRY)}</a>` : ''}</div>
  <table><tr><td>Unit ID</td><td>${UNIT.serial}</td></tr><tr><td>Batch</td><td>${UNIT.batch}</td></tr><tr><td>Ledger hash</td><td>${v ? v.hash.slice(0, 16) + '…' : '-'}</td></tr></table>
  <button id="verify">Verify on-chain</button>
  <h3>Wallet</h3>
  ${w.addr ? `<p>${w.kind === 'demo' ? 'Demo account' : 'Freighter'} ${short(w.addr)}<br>${chain.bal ?? '…'} XLM (Testnet)</p>`
    : `<div class="row"><button id="cfr">Connect Freighter</button><button id="cdemo">Demo account</button></div>`}
  <h3>Payments</h3>
  <button id="payfee" ${w.addr && !chain.unlocked ? '' : 'disabled'}>${chain.unlocked ? 'Inspection paid, audit unlocked' : `Pay inspection fee (${stellar.PRICE.fee} XLM)`}</button>
  <button class="pri" id="reserve" ${w.addr && !chain.reserved ? '' : 'disabled'}>${chain.reserved ? 'Unit reserved' : `Reserve unit (${stellar.PRICE.deposit} XLM deposit)`}</button>
  ${chain.receipts.map(r => `<p class="hash"><a href="${stellar.explorer.tx(r.tx)}" target="_blank" rel="noopener">${r.label} · ${r.tx.slice(0, 12)}…</a></p>`).join('')}
  ${chain.unlocked ? auditTable() : ''}
  <p class="hint" id="cmsg"></p>`;
  $('#cmsg').textContent = chain.msg;

  $('#verify').onclick = () => act('Reading ledger', runVerify);
  $('#cfr')?.addEventListener('click', () => act('Connecting Freighter', async () => { await stellar.connectFreighter(); chain.bal = await stellar.balance(); }));
  $('#cdemo')?.addEventListener('click', () => act('Creating and funding demo account', async () => { await stellar.connectDemo(); chain.bal = await stellar.balance(); }));
  $('#payfee').onclick = async () => {
    const r = await flow('Inspection fee', stellar.payFee);
    if (r) { chain.unlocked = true; chain.receipts.push({ label: 'Inspection fee', tx: r.tx }); if (!chain.verified) await runVerify().catch(console.error); chain.bal = await stellar.balance().catch(() => chain.bal); }
    renderChain();
  };
  $('#reserve').onclick = async () => {
    const r = await flow('Reserve unit', stellar.reserveUnit);
    if (r) { chain.reserved = true; chain.receipts.push({ label: 'Deposit', tx: r.tx }); chain.bal = await stellar.balance().catch(() => chain.bal); }
    renderChain();
  };
}

export const ui = {
  init() {
    document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
      document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
      for (const t of ['specs', 'ai', 'chain']) $('#t-' + t).hidden = t !== b.dataset.t;
    });
    renderSpecs(); renderAI(); renderChain();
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
      if (o.mode === 'GRAB') { x.fillStyle = '#ff4d1f'; x.beginPath(); x.arc((l[4].x + l[8].x) / 2 * W, (l[4].y + l[8].y) / 2 * H, 8, 0, 6.3); x.fill(); }
    }
    x.restore();
    x.fillStyle = '#fff'; x.font = '12px monospace';
    (o.hands || []).forEach((l, i) => x.fillText(o.poses?.[i] || '', (1 - l[0].x) * W - 16, l[0].y * H + 18));
  },
};