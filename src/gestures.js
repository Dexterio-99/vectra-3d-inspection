import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

// Tuning knobs. If a pose is misread, the PIP shows the detected pose under each hand.
const T = {
  OPEN: 1.55, FIST: 1.25,
  PINCH_ON: 0.50, PINCH_OFF: 0.75, IDX_EXT: 1.15,   // looser: fingers only need to get close
  BUNCH: 0.65, BUNCH_OFF: 0.90,                     // all fingertips within this many palm-widths of the thumb tip
  HOLD: { IDLE: 3, POINT: 3, GRAB: 2, BUNCH: 3, ROTATE: 5, EXPLODE: 5, FIST1: 5 },
  SWIPE_DX: 0.25, SWIPE_MS: 500, SWIPE_COOLDOWN: 1200,
  EXPLODE_GAIN: 0.28, CLOSE0: 1.8, CLOSE1: 3.0,
  ZOOM_DEAD: 0.08, ZOOM_GAIN: 1.6, DEPTH_DEAD: 0.04, DEPTH_K: 1.8,
};

class OneEuro {
  constructor(minCut = 1, beta = 6) { this.minCut = minCut; this.beta = beta; this.t = null; }
  a(c, dt) { const tau = 1 / (2 * Math.PI * c); return 1 / (1 + tau / dt); }
  f(x, t) {
    if (this.t == null) { this.t = t; this.x = x; this.dx = 0; return x; }
    const dt = Math.max((t - this.t) / 1000, 1e-3);
    this.dx += this.a(1, dt) * ((x - this.x) / dt - this.dx);
    this.x += this.a(this.minCut + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    this.t = t; return this.x;
  }
  reset() { this.t = null; }
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const dead = (v, dz) => (Math.abs(v) > dz ? v - Math.sign(v) * dz : 0);

export class Gestures {
  constructor(video, api) {
    this.video = video; this.api = api; this.on = false; this.aspect = 1.333;
    this.mode = 'IDLE'; this.cand = 'IDLE'; this.cnt = 0; this.base = null; this.hist = []; this.cool = 0;
    this.f = { mx: new OneEuro(), my: new OneEuro(), r: new OneEuro(0.8, 3), w: new OneEuro(0.8, 3), a: new OneEuro(1, 4) };
    this.fc = { x: new OneEuro(1.5, 8), y: new OneEuro(1.5, 8) };
  }
  async init() {
    const fs = await FilesetResolver.forVisionTasks('/wasm');
    const opts = d => ({ baseOptions: { modelAssetPath: '/hand_landmarker.task', delegate: d }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { this.lm = await HandLandmarker.createFromOptions(fs, opts('GPU')); }
    catch { this.lm = await HandLandmarker.createFromOptions(fs, opts('CPU')); }
  }
  async start() {
    if (!this.lm) await this.init();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } });
    this.video.srcObject = this.stream; await this.video.play(); this.on = true;
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.on = false; this.mode = 'IDLE'; this.base = null; }

  measure(l) {
    const A = this.aspect, d = (a, b) => Math.hypot((l[a].x - l[b].x) * A, l[a].y - l[b].y);
    const ext = [[8, 5], [12, 9], [16, 13], [20, 17]].map(([t, m]) => d(t, 0) / d(m, 0));
    const avg = ext.reduce((s, v) => s + v, 0) / 4, w = d(5, 17);
    const cx = [0, 5, 9, 13, 17].reduce((s, i) => s + l[i].x, 0) / 5, cy = [0, 5, 9, 13, 17].reduce((s, i) => s + l[i].y, 0) / 5;
    return {
      pose: avg > T.OPEN ? 'OPEN' : avg < T.FIST ? 'FIST' : '-', idxR: ext[0], w, pinch: d(4, 8) / w,
      avg, bunch: Math.max(d(4, 8), d(4, 12), d(4, 16), d(4, 20)) / w,
      pc: { x: (1 - cx) * A, y: cy },            // aspect-corrected, mirrored (for geometry)
      c: { x: 1 - cx, y: cy },                   // 0..1, mirrored (for screen mapping)
      idx: { x: 1 - l[8].x, y: l[8].y }, mid: { x: 1 - (l[4].x + l[8].x) / 2, y: (l[4].y + l[8].y) / 2 },
    };
  }

  // One rule set decides the mode, so controls can never overlap.
  decide(info) {
    const n = info.length; if (!n) return 'IDLE';
    if (n === 1) {
      const h = info[0], holding = this.mode === 'GRAB', bunching = this.mode === 'BUNCH';
      if (!holding && h.avg > T.FIST && h.bunch < (bunching ? T.BUNCH_OFF : T.BUNCH)) { h.pose = 'BUNCH'; return 'BUNCH'; }
      if (h.idxR > (holding ? 1.1 : T.IDX_EXT) && h.pinch < (holding ? T.PINCH_OFF : T.PINCH_ON)) { h.pose = 'PINCH'; return 'GRAB'; }
      return h.pose === 'FIST' ? 'FIST1' : h.pose === 'OPEN' ? 'POINT' : 'IDLE';
    }
    if (info[0].pose === 'OPEN' && info[1].pose === 'OPEN') return 'ROTATE';
    if (info[0].pose === 'FIST' && info[1].pose === 'FIST') return 'EXPLODE';
    return 'IDLE';
  }

  update(now) {
    const v = this.video;
    if (!this.lm || v.readyState < 2 || v.currentTime === this.lastT) return null;
    this.lastT = v.currentTime; this.aspect = v.videoWidth / v.videoHeight || 1.333;
    const hands = this.lm.detectForVideo(v, now).landmarks || [], info = hands.map(l => this.measure(l));
    const want = this.decide(info);
    if (want !== this.cand) { this.cand = want; this.cnt = 0; } this.cnt++;
    let engaged = false;
    if (want !== this.mode && this.cnt >= T.HOLD[want]) {
      this.mode = want; engaged = true; this.base = null; this.hist = [];
      Object.values(this.f).forEach(x => x.reset());
    }
    const out = { mode: this.mode, engaged, hands, poses: info.map(h => h.pose), cursor: null, prog: 0 };
    this.run(out, info, now);
    return out;
  }

  run(out, info, now) {
    const n = info.length, m = this.mode, f = this.f;
    if (!n) { Object.values(this.fc).forEach(x => x.reset()); return; }

    if (n === 1 && m !== 'FIST1' && m !== 'BUNCH') {    // pointer ring: index tip, easing to pinch point
      const h = info[0]; out.prog = clamp((1 - h.pinch) / (1 - T.PINCH_ON), 0, 1);
      const px = h.idx.x + (h.mid.x - h.idx.x) * out.prog, py = h.idx.y + (h.mid.y - h.idx.y) * out.prog;
      const nx = this.fc.x.f(clamp((px - 0.1) / 0.8, 0, 1), now), ny = this.fc.y.f(clamp((py - 0.1) / 0.8, 0, 1), now);
      out.cursor = { x: nx * 2 - 1, y: -(ny * 2 - 1) };
    }

    if (m === 'GRAB' && n === 1) {                       // 3D drag: screen x/y + hand depth
      const h = info[0], mx = f.mx.f(h.c.x, now), my = f.my.f(h.c.y, now), lw = f.w.f(Math.log(h.w), now);
      if (!this.base) { this.base = { mx, my, lw }; return; }
      out.grab = { dx: (mx - this.base.mx) / 0.8 * 2, dy: -(my - this.base.my) / 0.8 * 2, dz: dead(lw - this.base.lw, T.DEPTH_DEAD) * T.DEPTH_K };
    }

    if (m === 'FIST1' && n === 1) {                      // fist: push/pull = zoom
      const lw = f.w.f(Math.log(info[0].w), now);
      if (!this.base) { this.base = { lw, dist: this.api.getDist() }; return; }
      out.dist = this.zoom(lw);
    }

    if (m === 'BUNCH' && n === 1) {                      // all fingertips together, swipe sideways = full reset
      const h = info[0]; this.hist.push({ t: now, x: h.c.x, y: h.c.y });
      while (now - this.hist[0].t > T.SWIPE_MS) this.hist.shift();
      const a = this.hist[0], dx = h.c.x - a.x, dy = h.c.y - a.y;
      if (now > this.cool && Math.abs(dx) > T.SWIPE_DX && Math.abs(dy) < Math.abs(dx) * 0.6) { out.swipe = true; this.cool = now + T.SWIPE_COOLDOWN; this.hist = []; }
    }

    if (m === 'EXPLODE' && n === 2) {                    // two fists: spread = explode, push/pull = zoom
      const [a, b] = [...info].sort((p, q) => p.pc.x - q.pc.x), w = (a.w + b.w) / 2;
      const ratio = f.r.f(Math.hypot(b.pc.x - a.pc.x, b.pc.y - a.pc.y) / w, now), lw = f.w.f(Math.log(w), now);
      if (!this.base) { this.base = { ratio, lw, exp: this.api.getExplode(), dist: this.api.getDist() }; return; }
      const e = this.base.exp + dead(ratio - this.base.ratio, 0.15) * T.EXPLODE_GAIN;
      out.explode = clamp(Math.min(e, clamp((ratio - T.CLOSE0) / (T.CLOSE1 - T.CLOSE0), 0, 1)), 0, 1);
      out.dist = this.zoom(lw);
    }

    if (m === 'ROTATE' && n === 2) {                     // two open palms: orbit + roll
      const [a, b] = [...info].sort((p, q) => p.pc.x - q.pc.x);
      const mx = f.mx.f((a.pc.x + b.pc.x) / 2, now), my = f.my.f((a.pc.y + b.pc.y) / 2, now);
      let ang = Math.atan2(b.pc.y - a.pc.y, b.pc.x - a.pc.x); if (this.base) ang = this.raw + wrap(ang - this.raw);
      this.raw = ang; ang = f.a.f(ang, now);
      if (!this.base) { this.base = { mx, my, ang }; return; }
      const dx = mx - this.base.mx, dy = my - this.base.my, da = ang - this.base.ang; this.base = { mx, my, ang };
      if (Math.hypot(dx, dy) > 0.0015) { out.dYaw = dx * 4; out.dPitch = dy * 3.5; }
      if (Math.abs(da) > 0.004) out.dRoll = -da;
    }
  }

  // Hand closer to camera = pushes model away (zoom out). Hand pulled back toward you = model comes closer.
  zoom(lw) { return clamp(this.base.dist * Math.exp(dead(lw - this.base.lw, T.ZOOM_DEAD) * T.ZOOM_GAIN), 1.8, 10); }
}