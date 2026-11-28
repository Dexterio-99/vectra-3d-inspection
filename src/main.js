import './style.css';
import { createScene } from './scene.js';
import { Gestures } from './gestures.js';
import { ui } from './ui.js';
import { VARIANTS, getPart } from './catalog.js';

const $ = s => document.querySelector(s);
const scene = createScene($('#gl'));
const MODES = [['studio', 'Studio'], ['blueprint', 'Blueprint'], ['xray', 'X-ray']];
let variant = Object.keys(VARIANTS)[0], selected = null, hover = null, grabbed = null, off0 = null, mi = 0, flashUntil = 0, lastPick = 0;
const g = new Gestures($('#cam'), { getExplode: scene.getExplode, getDist: scene.getDist });

$('#variant').innerHTML = Object.keys(VARIANTS).map(v => `<option>${v}</option>`).join('');
$('#variant').onchange = e => { variant = e.target.value; ui.showPart(selected, variant); };
ui.init();

function select(id) { selected = id; scene.setSelected(id); ui.showPart(id, variant); }
function setHover(id) { if (id !== hover) { hover = id; scene.setHover(id); } }
function setMode(i) { mi = i % 3; scene.setMode(MODES[mi][0]); $('#b-mode').firstChild.textContent = MODES[mi][1] + ' '; }
function reset() { scene.reset(); select(null); grabbed = null; }
async function toggleHands(on = !g.on) {
  $('#b-hands').classList.toggle('on', on);
  if (!on) { g.stop(); ui.setPill('HANDS OFF'); $('#cursor').style.display = 'none'; return; }
  try { ui.setPill('STARTING CAMERA'); await g.start(); ui.setPill('IDLE'); }
  catch (e) { console.error(e); g.stop(); $('#b-hands').classList.remove('on'); ui.setPill('NO CAMERA'); }
}
function togglePip() { $('#pip').classList.toggle('off'); }

function apply(o, now) {
  if (!$('#pip').classList.contains('off')) ui.drawPip(g.video, o);
  const cur = $('#cursor');

  if (o.engaged && o.mode === 'GRAB') {              // grab whatever was hovered when the pinch began
    grabbed = hover; if (grabbed) { off0 = scene.getOff(grabbed); select(grabbed); }
  }
  if (o.mode !== 'GRAB') grabbed = null;
  if (o.swipe) { reset(); flashUntil = now + 800; ui.setPill('VIEW RESET', true); }

  let pill = null, hot = true;
  switch (o.mode) {
    case 'ROTATE': scene.rotate(o.dYaw || 0, o.dPitch || 0); scene.roll(o.dRoll || 0);
      pill = o.resetProg >= 1 ? 'RESET' : o.resetProg > 0 ? `HOLD TO RESET ${Math.round(o.resetProg * 100)}%` : 'GLOBE ORBIT'; break;
    case 'EXPLODE':
      if (o.explode != null) scene.setExplode(o.explode); if (o.dist != null) scene.setDist(o.dist);
      pill = `EXPLODING ${Math.round(scene.getExplode() * 100)}%`; break;
    case 'FIST1': if (o.dist != null) scene.setDist(o.dist); pill = 'ZOOM'; break;
    case 'GRAB':
      if (grabbed && o.grab) scene.moveOff(grabbed, off0, o.grab.dx, o.grab.dy, o.grab.dz);
      pill = grabbed ? 'PART GRABBED' : 'PINCH: AIM AT A PART FIRST'; break;
    case 'POINT': pill = 'POINTER'; hot = false; break;
    default: pill = o.hands.length ? 'HAND NEUTRAL' : 'IDLE'; hot = false;
  }
  if (now > flashUntil) ui.setPill(pill, hot);

  if (o.cursor) {
    cur.style.display = 'block'; cur.classList.toggle('pinch', o.mode === 'GRAB');
    cur.style.transform = `translate(${(o.cursor.x * 0.5 + 0.5) * innerWidth}px,${(-o.cursor.y * 0.5 + 0.5) * innerHeight}px) scale(${1 - 0.45 * o.prog})`;
    if (o.mode !== 'GRAB' && o.prog < 0.5 && now - lastPick > 60) { lastPick = now; setHover(scene.pick(o.cursor)); }   // freeze hover once pinching starts
  } else {
    cur.style.display = 'none';
    if (o.mode !== 'ROTATE' && o.mode !== 'EXPLODE') setHover(null);
  }
}

// Mouse and touch fallback
const cv = $('#gl'); let down = null;
const ndc = e => ({ x: (e.clientX / innerWidth) * 2 - 1, y: -((e.clientY / innerHeight) * 2 - 1) });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!down) return setHover(scene.pick(ndc(e)));
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down.x = e.clientX; down.y = e.clientY; down.moved += Math.abs(dx) + Math.abs(dy);
  if (e.buttons & 2 || e.shiftKey) scene.pan(dx * 0.005, -dy * 0.005); else scene.rotate(dx * 0.006, dy * 0.006);
});
cv.addEventListener('pointerup', e => { if (down && down.moved < 5) select(scene.pick(ndc(e))); down = null; });
cv.addEventListener('wheel', e => { e.preventDefault(); scene.setDist(scene.getDist() * (1 + e.deltaY * 0.001)); }, { passive: false });

const sl = $('#slider'); sl.oninput = () => scene.setExplode(+sl.value);
$('#b-reset').onclick = reset; $('#b-explode').onclick = () => scene.setExplode(scene.getExplode() > 0.5 ? 0 : 1);
$('#b-mode').onclick = () => setMode(mi + 1); $('#b-hands').onclick = () => toggleHands(); $('#b-pip').onclick = togglePip;
$('#b-help').onclick = () => ($('#help').hidden = !$('#help').hidden);
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'r') reset(); else if (k === 'e') $('#b-explode').click(); else if (k === 'c') togglePip(); else if (k === 'h') toggleHands();
  else if (k === '1' || k === '2' || k === '3') setMode(+k - 1);
});
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); const f = e.dataTransfer.files[0]; if (!f || !/\.(glb|gltf)$/i.test(f.name)) return;
  await scene.loadModel(URL.createObjectURL(f)); select(null);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (g.on) { const o = g.update(now); if (o) apply(o, now); }
  scene.update(dt);
  if (document.activeElement !== sl) sl.value = scene.getExplode();
  const id = hover || selected, lab = $('#label'), p = id && scene.partScreen(id);
  if (p) { lab.style.display = 'block'; lab.textContent = getPart(id).name; lab.style.transform = `translate(${p.x}px,${p.y}px)`; } else lab.style.display = 'none';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

scene.loadModel('/models/inverter.glb').then(() => toggleHands(true))
  .catch(e => { console.error(e); ui.setPill('MODEL NOT FOUND: DROP A .GLB'); });