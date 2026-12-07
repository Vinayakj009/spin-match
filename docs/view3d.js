/* Spin Match 3D view (three.js): every shape on screen is drawn by ONE WebGL renderer into one
 * full-screen canvas, each into the box of its own page element (a "slot"), because phones limit
 * how many WebGL canvases a page may have. The canvas lets taps through to the page underneath.
 *
 * It renders only while something moves (a spinning or turning shape, a shaking tile); a still
 * puzzle costs no battery.
 */
import * as THREE from 'three';

const Shapes = window.SpinShapes;
const FACE = '#6FA8FF', EDGE = '#1C2130';
const FOV = 30;
const SPIN = 0.55;              // radians per second for the spinning target
const DRAG = 0.6;               // degrees of turn per pixel dragged (peek)

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

// A cube face: flat colour with a dark border, so every cube can be counted at any size.
function faceTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = EDGE; x.fillRect(0, 0, 128, 128);
  x.fillStyle = FACE;
  const b = 9, r = 10;
  x.beginPath();
  x.moveTo(b + r, b); x.arcTo(128 - b, b, 128 - b, 128 - b, r); x.arcTo(128 - b, 128 - b, b, 128 - b, r);
  x.arcTo(b, 128 - b, b, b, r); x.arcTo(b, b, 128 - b, b, r); x.closePath(); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const toQ = (q) => new THREE.Quaternion(q[0], q[1], q[2], q[3]);
const fromQ = (q) => [q.x, q.y, q.z, q.w];

export class ShapeView {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'gl';
    document.body.appendChild(this.canvas);
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.mat = new THREE.MeshLambertMaterial({ map: faceTexture() });
    this.shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
    this.plane = new THREE.PlaneGeometry(1, 1);
    this.slots = [];
    this.reduceMotion = false;
    this.busyUntil = 0;
    this.dirty = true;
    this.raf = 0;
    this.last = 0;
    this.size = [0, 0];
    window.addEventListener('resize', () => this.request());
    window.addEventListener('scroll', () => this.request(), true);
    this._frame = this._frame.bind(this);
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (w !== this.size[0] || h !== this.size[1]) { this.renderer.setSize(w, h); this.size = [w, h]; }
  }

  // A scene with lights, the shape (centred, turned by q) and a soft shadow under it.
  // R: the radius the camera fits, the same for every shape of a puzzle so size gives no clue.
  makeScene(cells, q, R) {
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(2.5, 6, 4);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-4, -1, 2);
    scene.add(fill);
    const group = new THREE.Group();
    for (const c of Shapes.centreCells(cells)) {
      const m = new THREE.Mesh(this.box, this.mat);
      m.position.set(c[0], c[1], c[2]);
      group.add(m);
    }
    group.quaternion.copy(toQ(q));
    scene.add(group);
    const shadow = new THREE.Mesh(this.plane, this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -R * 1.02;
    shadow.scale.set(R * 1.7, R * 1.2, 1);
    scene.add(shadow);
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    return { scene, group, camera };
  }

  // Show these shapes. Each def: { el, cells, q, R, spin, drag }. Returns the slots.
  setSlots(defs) {
    this.slots.forEach((s) => s.detach && s.detach());
    this.slots = defs.map((d) => {
      const s = Object.assign({ spin: false, drag: false, anim: null, holdSpin: 0 }, d, this.makeScene(d.cells, d.q, d.R));
      if (d.drag) this.attachDrag(s);
      return s;
    });
    this.request();
    return this.slots;
  }
  clear() { this.setSlots([]); }

  // Peek: drag the shape to turn it (left/right turns around upright, up/down tips it toward you).
  attachDrag(s) {
    let last = null;
    const down = (e) => {
      if (!s.drag) return;
      e.preventDefault();
      last = [e.clientX, e.clientY];
      s.dragging = true; s.anim = null;
      try { s.el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    const move = (e) => {
      if (!last || !s.drag) return;
      const dx = e.clientX - last[0], dy = e.clientY - last[1];
      last = [e.clientX, e.clientY];
      const turn = Shapes.qMul(Shapes.qAxis([0, 1, 0], dx * DRAG), Shapes.qAxis([1, 0, 0], dy * DRAG));
      s.group.quaternion.premultiply(toQ(turn));
      if (this.onPeek) this.onPeek(s);
      this.request();
    };
    const up = () => { if (!last) return; last = null; s.dragging = false; s.holdSpin = performance.now() + 1500; this.request(); };
    s.el.addEventListener('pointerdown', down);
    s.el.addEventListener('pointermove', move);
    s.el.addEventListener('pointerup', up);
    s.el.addEventListener('pointercancel', up);
    s.detach = () => {
      s.el.removeEventListener('pointerdown', down);
      s.el.removeEventListener('pointermove', move);
      s.el.removeEventListener('pointerup', up);
      s.el.removeEventListener('pointercancel', up);
    };
  }

  // Turn a slot's shape smoothly to orientation q (instantly with reduce motion).
  animateTo(s, q, ms) {
    s.spin = false; s.drag = false;
    if (this.reduceMotion || !ms) { s.group.quaternion.copy(toQ(q)); s.anim = null; this.request(); return; }
    s.anim = { from: s.group.quaternion.clone(), to: toQ(q), start: performance.now(), ms };
    this.request();
  }
  orientation(s) { return fromQ(s.group.quaternion); }

  // Keep drawing for a while (page elements under the shapes are animating, e.g. a tile shakes).
  pulse(ms) { this.busyUntil = Math.max(this.busyUntil, performance.now() + ms); this.request(); }
  request() { this.dirty = true; if (!this.raf) this.raf = requestAnimationFrame(this._frame); }

  _frame(t) {
    this.raf = 0;
    const dt = Math.min(0.1, this.last ? (t - this.last) / 1000 : 0);
    this.last = t;
    let moving = false;
    const now = performance.now();
    for (const s of this.slots) {
      if (s.anim) {
        const k = Math.min(1, (now - s.anim.start) / s.anim.ms);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        s.group.quaternion.slerpQuaternions(s.anim.from, s.anim.to, e);
        if (k >= 1) s.anim = null;
        moving = true;
      } else if (s.spin && !this.reduceMotion && !s.dragging) {
        if (now >= s.holdSpin) s.group.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), SPIN * dt));
        moving = true;
      }
    }
    const busy = now < this.busyUntil;
    if (this.dirty || moving || busy) this.draw();
    this.dirty = false;
    if (moving || busy) this.raf = requestAnimationFrame(this._frame);
    else this.last = 0;
  }

  fitCamera(cam, R, aspect) {
    const half = (FOV * Math.PI) / 360;
    const halfH = Math.atan(Math.tan(half) * aspect);
    const d = (R / Math.sin(Math.min(half, halfH))) * 1.06;
    const el = (Shapes.CAM_ELEV * Math.PI) / 180;
    cam.aspect = aspect;
    cam.position.set(0, Math.sin(el) * d, Math.cos(el) * d);
    cam.lookAt(0, 0, 0);
    cam.near = Math.max(0.1, d - R * 3); cam.far = d + R * 3;
    cam.updateProjectionMatrix();
  }

  draw() {
    this.resize();
    const r = this.renderer, H = this.size[1];
    r.setScissorTest(false);
    r.clear();
    r.setScissorTest(true);
    for (const s of this.slots) {
      if (!s.el.isConnected || !s.el.offsetParent) continue;
      const b = s.el.getBoundingClientRect();
      if (b.width < 4 || b.height < 4) continue;
      const pad = s.pad || 0;
      const x = b.left + pad, y = H - b.bottom + pad, w = b.width - 2 * pad, h = b.height - 2 * pad;
      r.setViewport(x, y, w, h);
      r.setScissor(x, y, w, h);
      this.fitCamera(s.camera, s.R, w / h);
      r.render(s.scene, s.camera);
    }
    r.setScissorTest(false);
  }

  // A picture of a shape, as a data URL (for popups and the how-to card, which sit above the canvas).
  snapshot(cells, q, w, h, R) {
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(w * pr), Hh = Math.round(h * pr);
    const target = new THREE.WebGLRenderTarget(W, Hh, { samples: 4 });
    const { scene, camera } = this.makeScene(cells, q, R || Shapes.radius(cells));
    this.fitCamera(camera, R || Shapes.radius(cells), w / h);
    const r = this.renderer;
    r.setRenderTarget(target);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);
    const px = new Uint8Array(W * Hh * 4);
    r.readRenderTargetPixels(target, 0, 0, W, Hh, px);
    r.setRenderTarget(null);
    target.dispose();
    const c = document.createElement('canvas');
    c.width = W; c.height = Hh;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(W, Hh);
    for (let y = 0; y < Hh; y++) img.data.set(px.subarray((Hh - 1 - y) * W * 4, (Hh - y) * W * 4), y * W * 4); // GL rows go bottom-up
    ctx.putImageData(img, 0, 0);
    this.request();
    return c.toDataURL('image/png');
  }
}
