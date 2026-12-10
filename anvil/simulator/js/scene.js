/* The machine in 3D: loads machine.json / machine.bin, builds one node per motion group, moves the axes.
 * Model frame (mm): X front -> rear (toward the spindle), Y + = magazine side, Z up.
 */
(function () {
  'use strict';
  const T = THREE;

  /** The view: orbit, pan, zoom, the way a CAD system does it.
   *
   *    middle button (wheel) drag   rotate about the point that was under the pointer
   *    left button drag             the same (a left click without dragging picks a part)
   *    Ctrl + middle, or right drag pan - the grabbed point stays under the pointer
   *    wheel                        zoom toward the pointer - the point under it stays put
   *    double-click middle, or F    fit everything shown
   *
   *  Z stays up (the machine never tilts).  The view is orthographic by default, as in SolidWorks and Mastercam:
   *  parallel edges stay parallel and zooming in can never fly the eye through a part.  Perspective is a switch.
   */
  class Orbit {
    constructor(dom, onChange) {
      this.dom = dom; this.onChange = onChange || (() => {});
      this.fov = 32; this.aspect = 1;
      this.persp = new T.PerspectiveCamera(this.fov, 1, 20, 80000);
      this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 1, 200000);
      this.isOrtho = true; this.cam = this.ortho;
      this.target = new T.Vector3(2000, 0, 1300); this.dist = 6500; this.az = -2.2; this.el = 0.42;
      this.pointAt = null;                 // set by the machine: (clientX, clientY) -> world point on the model, or null
      this.onFit = null; this.moved = 0;
      let mode = 0, lx = 0, ly = 0, pivot = null, rel = null, panScale = 1;
      dom.addEventListener('contextmenu', e => e.preventDefault());
      dom.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });      // no browser auto-scroll
      dom.addEventListener('auxclick', e => { e.preventDefault(); if (e.button === 1 && e.detail === 2 && this.onFit) this.onFit(); });
      dom.addEventListener('pointerdown', e => {
        this.stopAnim();
        mode = (e.button === 2 || (e.button === 1 && e.ctrlKey) || (e.button === 0 && e.shiftKey)) ? 2 : 1;
        lx = e.clientX; ly = e.clientY; this.moved = 0; this._zp = null;
        try { dom.setPointerCapture(e.pointerId); } catch (err) { /* synthetic event */ }
        // what is under the pointer: the rotation centre, or the point that pans with the pointer
        pivot = (this.pointAt && this.pointAt(e.clientX, e.clientY)) || this.target.clone();
        const b = this.basis(), d = pivot.clone().sub(this.target);
        rel = [d.dot(b.right), d.dot(b.up), d.dot(b.fwd)];
        panScale = this.unitsPerPixel(this.isOrtho ? 0 : Math.max(1, rel[2] + this.dist));
      });
      const end = () => { mode = 0; };
      dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
      dom.addEventListener('pointermove', e => {
        if (!mode) return;
        const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; this.moved += Math.abs(dx) + Math.abs(dy);
        if (mode === 1) {
          this.az -= dx * 0.0055; this.el = Math.max(-1.5533, Math.min(1.5533, this.el + dy * 0.0055));
          const b = this.basis();                       // the pivot keeps its place on the screen
          this.target.copy(pivot).addScaledVector(b.right, -rel[0]).addScaledVector(b.up, -rel[1]).addScaledVector(b.fwd, -rel[2]);
        } else {
          const b = this.basis();
          this.target.addScaledVector(b.right, -dx * panScale).addScaledVector(b.up, dy * panScale);
        }
        this.apply();
      });
      dom.addEventListener('wheel', e => {
        e.preventDefault(); this.stopAnim();
        const now = performance.now();
        if (!this._zp || now - this._zt > 350 || Math.abs(e.clientX - this._zx) + Math.abs(e.clientY - this._zy) > 4) {
          this._zp = (this.pointAt && this.pointAt(e.clientX, e.clientY)) || this.focalPoint(e.clientX, e.clientY);
          this._zx = e.clientX; this._zy = e.clientY;
        }
        this._zt = now;
        const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;          // lines -> pixels
        const nd = Math.max(15, Math.min(60000, this.dist * Math.exp(Math.max(-400, Math.min(400, step)) * 0.0013))), k = nd / this.dist;
        if (this._zp) this.target.sub(this._zp).multiplyScalar(k).add(this._zp);
        this.dist = nd; this.apply();
      }, { passive: false });
      this.apply();
    }
    basis() {
      const ca = Math.cos(this.az), sa = Math.sin(this.az), ce = Math.cos(this.el), se = Math.sin(this.el);
      const fwd = new T.Vector3(-ca * ce, -sa * ce, -se), right = new T.Vector3(-sa, ca, 0);
      const up = new T.Vector3().crossVectors(right, fwd);
      return { fwd, right, up };
    }
    /** model millimetres per screen pixel at a given distance in front of the eye (any distance when orthographic) */
    unitsPerPixel(depth) {
      const h = this.dom.clientHeight || 1, t = Math.tan(this.fov * Math.PI / 360);
      return 2 * (this.isOrtho ? this.dist : depth) * t / h;
    }
    setAspect(a) { this.aspect = a; this.apply(); }
    setOrtho(on) { this.isOrtho = on; this.cam = on ? this.ortho : this.persp; this.apply(); }
    set(target, dist, az, el) { this.stopAnim(); this.target.set(target[0], target[1], target[2]); this.dist = dist; this.az = az; this.el = el; this.apply(); }
    /** glide to a view instead of jumping */
    goTo(target, dist, az, el, ms) {
      this.stopAnim();
      const t0 = performance.now(), a = { t: this.target.clone(), d: this.dist, az: this.az, el: this.el }, T1 = new T.Vector3(target[0], target[1], target[2]);
      let daz = (az - a.az) % (2 * Math.PI); if (daz > Math.PI) daz -= 2 * Math.PI; if (daz < -Math.PI) daz += 2 * Math.PI;
      ms = ms == null ? 350 : ms;
      const step = now => {
        let f = ms > 0 ? Math.min(1, (now - t0) / ms) : 1; f = f * f * (3 - 2 * f);
        this.target.lerpVectors(a.t, T1, f); this.dist = Math.exp(Math.log(a.d) + (Math.log(dist) - Math.log(a.d)) * f);
        this.az = a.az + daz * f; this.el = a.el + (el - a.el) * f; this.apply();
        this._anim = f < 1 ? requestAnimationFrame(step) : null;
      };
      if (ms > 0 && document.visibilityState === 'visible') this._anim = requestAnimationFrame(step); else step(t0 + ms + 1);
    }
    stopAnim() { if (this._anim) { cancelAnimationFrame(this._anim); this._anim = null; } }
    apply() {
      const c = Math.cos(this.el), dir = new T.Vector3(c * Math.cos(this.az), c * Math.sin(this.az), Math.sin(this.el));
      if (this.isOrtho) {
        const half = this.dist * Math.tan(this.fov * Math.PI / 360), cam = this.ortho;
        cam.left = -half * this.aspect; cam.right = half * this.aspect; cam.top = half; cam.bottom = -half;
        cam.near = 1; cam.far = 200000; cam.position.copy(this.target).addScaledVector(dir, 100000);
      } else {
        const cam = this.persp; cam.fov = this.fov; cam.aspect = this.aspect;
        cam.near = Math.max(1, Math.min(200, this.dist * 0.02)); cam.far = this.dist + 80000;
        cam.position.copy(this.target).addScaledVector(dir, this.dist);
      }
      this.cam.up.set(0, 0, 1); this.cam.lookAt(this.target); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
      this.onChange();
    }
    update() { this.apply(); }
    /** Where the pointer's line of sight meets the plane through the orbit centre that faces the eye. */
    focalPoint(cx, cy) {
      const r = this.dom.getBoundingClientRect(), b = this.basis(), s = this.unitsPerPixel(this.dist);
      return this.target.clone().addScaledVector(b.right, (cx - r.left - r.width / 2) * s).addScaledVector(b.up, -(cy - r.top - r.height / 2) * s);
    }
  }

  class Machine {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      this.renderer.outputEncoding = T.sRGBEncoding;
      this.scene = new T.Scene(); this.scene.background = new T.Color(0x20242b);
      this.dirty = true;
      this.orbit = new Orbit(canvas, () => { this.dirty = true; });
      this.orbit.pointAt = (x, y) => this.pointUnder(x, y);
      this.orbit.onFit = () => this.fit();
      this.scene.add(new T.HemisphereLight(0xdfe8f5, 0x50545c, 0.85));
      const key = new T.DirectionalLight(0xffffff, 0.75); key.position.set(-3000, -4000, 6000); this.scene.add(key);
      const fill = new T.DirectionalLight(0xffffff, 0.35); fill.position.set(5000, 3000, 2500); this.scene.add(fill);
      this.headLight = new T.DirectionalLight(0xffffff, 0.25); this.scene.add(this.headLight); this.scene.add(this.headLight.target);
      this.root = new T.Group(); this.scene.add(this.root);
      this.nodes = {}; this.meshes = []; this.layerState = {}; this.values = {};
      this.armPark = 68;                   // changer arm parked 68 deg from level [manual p.239]
      this.showEdges = true; this.edgeMat = {};
      this.axes = { X: 0, Y: 0, Z: 0, B: 0 };
    }

    async load(base, progress) {
      progress = progress || (() => {});
      this.def = await (await fetch(base + 'machine.json')).json();
      progress('Loading machine geometry...');
      const bin = await (await fetch(base + 'machine.bin')).arrayBuffer();
      const d = this.def;
      // nodes
      const mk = name => { const n = new T.Group(); n.name = name; n.matrixAutoUpdate = false; this.nodes[name] = n; return n; };
      mk('fixed'); this.root.add(this.nodes.fixed);
      for (const g in d.groups) mk(g);
      for (const g in d.groups) { const p = d.groups[g].parent; (p ? this.nodes[p] : this.root).add(this.nodes[g]); }
      // pallet payload nodes: what is bolted on each pallet (fixtures, parts, tool-path traces)
      this.payload = [new T.Group(), new T.Group()];
      this.palletOnTable = 0;
      this.nodes.B.add(this.payload[0]); this.nodes.SETUP.add(this.payload[1]);
      this.payload[1].position.set(d.groups.SETUP.origin[0] - d.b.origin[0], 0, 0);
      // batches
      const mats = new Map();
      for (const b of d.batches) {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(new Float32Array(bin, b.vOff, b.tri * 9), 3));
        geo.setAttribute('normal', new T.BufferAttribute(new Int8Array(bin, b.nOff, b.tri * 9), 3, true));
        geo.boundingBox = new T.Box3(new T.Vector3(b.box[0], b.box[1], b.box[2]), new T.Vector3(b.box[3], b.box[4], b.box[5]));
        geo.boundingSphere = new T.Sphere(); geo.boundingBox.getBoundingSphere(geo.boundingSphere);
        const key = b.color.join(',') + b.finish + b.glass + b.layer;
        let m = mats.get(key);
        if (!m) {
          m = new T.MeshStandardMaterial({ color: new T.Color(b.color[0] / 255, b.color[1] / 255, b.color[2] / 255).convertSRGBToLinear(),
            metalness: b.finish === 'm' ? 0.55 : 0.05, roughness: b.finish === 'm' ? 0.42 : 0.62 });
          if (b.glass) { m.transparent = true; m.opacity = 0.22; m.depthWrite = false; m.metalness = 0; m.roughness = 0.1; }
          m.userData = { glass: b.glass, baseOpacity: b.glass ? 0.22 : 1 };
          mats.set(key, m);
        }
        const mesh = new T.Mesh(geo, m); mesh.userData.batch = b; mesh.matrixAutoUpdate = false;
        const home = b.group === 'PAL1' ? this.payload[0] : b.group === 'PAL2' ? this.payload[1] : (this.nodes[b.group] || this.nodes.fixed);
        home.add(mesh); this.meshes.push(mesh);
        // "shaded with edges": the model's own edges as black lines; the faces are pushed back a hair so the lines stay on top
        m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1;
        if (b.edges) {
          const eg = new T.BufferGeometry();
          eg.setAttribute('position', new T.BufferAttribute(new Float32Array(bin, b.eOff, b.edges * 6), 3));
          eg.boundingBox = geo.boundingBox; eg.boundingSphere = geo.boundingSphere;
          const lines = new T.LineSegments(eg, this.edgeMat[b.layer] || (this.edgeMat[b.layer] = new T.LineBasicMaterial({ color: 0x0b0d10 })));
          lines.matrixAutoUpdate = false; lines.visible = this.showEdges; lines.raycast = () => {};
          home.add(lines); mesh.userData.edges = lines;
        }
      }
      for (const l of d.layers) this.layerState[l] = 'show';
      // floor
      const grid = new T.GridHelper(12000, 24, 0x4a5058, 0x343941); grid.rotation.x = Math.PI / 2; grid.position.set(2500, 0, 0); this.root.add(grid); this.grid = grid;
      this.setAxes({ X: d.ref.home[0], Y: d.ref.home[1], Z: d.ref.home[2], B: 0 });
      this.dirty = true;
      return d;
    }

    // ---- visibility: 'show' | 'ghost' | 'hide' per layer
    setLayer(layer, state) {
      this.layerState[layer] = state;
      for (const mesh of this.meshes) {
        const b = mesh.userData.batch; if (b.layer !== layer) continue;
        mesh.visible = state !== 'hide';
        const m = mesh.material;
        if (state === 'ghost') { m.transparent = true; m.opacity = b.glass ? 0.08 : 0.13; m.depthWrite = false; }
        else { m.transparent = !!b.glass; m.opacity = m.userData.baseOpacity; m.depthWrite = !b.glass; }
        m.needsUpdate = true;
        if (mesh.userData.edges) mesh.userData.edges.visible = this.showEdges && state !== 'hide';
      }
      const em = this.edgeMat[layer];
      if (em) { em.transparent = state === 'ghost'; em.opacity = state === 'ghost' ? 0.18 : 1; em.depthWrite = state !== 'ghost'; em.needsUpdate = true; }
      this.dirty = true;
    }
    /** Display style: true = shaded with edges, false = shaded only. */
    setEdges(on) {
      this.showEdges = on;
      for (const mesh of this.meshes) if (mesh.userData.edges) mesh.userData.edges.visible = on && this.layerState[mesh.userData.batch.layer] !== 'hide';
      this.scene.traverse(o => { if (o.userData.extraEdges) o.visible = on; });
      this.dirty = true;
    }
    /** Edge lines for a generated solid (tool, fixture block), added as its child. */
    addEdges(mesh, angle) {
      const l = new T.LineSegments(new T.EdgesGeometry(mesh.geometry, angle || 30), this.extraEdgeMat || (this.extraEdgeMat = new T.LineBasicMaterial({ color: 0x0b0d10 })));
      l.userData.extraEdges = true; l.visible = this.showEdges; l.raycast = () => {}; mesh.add(l);
      const mm = mesh.material; mm.polygonOffset = true; mm.polygonOffsetFactor = 1; mm.polygonOffsetUnits = 1;
      return l;
    }

    // ---- kinematics
    _lin(node, dir, v) { node.matrix.makeTranslation(dir[0] * v, dir[1] * v, dir[2] * v); node.matrixWorldNeedsUpdate = true; }
    _rot(node, axis, origin, degv, shift) {
      const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(axis[0], axis[1], axis[2]), degv * Math.PI / 180);
      const o = new T.Vector3(origin[0], origin[1], origin[2]);
      const p = o.clone().sub(o.clone().applyQuaternion(q));
      if (shift) p.add(new T.Vector3(shift[0], shift[1], shift[2]));
      node.matrix.compose(p, q, new T.Vector3(1, 1, 1)); node.matrixWorldNeedsUpdate = true;
    }
    /** Machine coordinates as on the position display: X Y Z in mm, B in degrees. */
    setAxes(a) {
      const d = this.def; Object.assign(this.axes, a);
      for (const k of ['X', 'Y', 'Z']) { const ax = d.axes[k]; this._lin(this.nodes[ax.group], ax.dir, this.axes[k] - ax.drawn); }
      this._rot(this.nodes.B, d.b.axis, d.b.origin, d.b.sign * this.axes.B);
      for (const g in d.groups) {
        const f = d.groups[g].follows; if (!f) continue;
        const ax = d.axes[f.axis]; this._lin(this.nodes[g], ax.dir, f.ratio * (this.axes[f.axis] - ax.drawn));
      }
      this.dirty = true;
    }
    /** Axes only (no cover leaves), then bring the world matrices of the moving chain up to date - for collision checks. */
    setAxesFast(x, y, z, b) {
      const d = this.def, a = this.axes; a.X = x; a.Y = y; a.Z = z; a.B = b;
      this._lin(this.nodes.X, d.axes.X.dir, x - d.axes.X.drawn); this._lin(this.nodes.Y, d.axes.Y.dir, y - d.axes.Y.drawn);
      this._lin(this.nodes.Z, d.axes.Z.dir, z - d.axes.Z.drawn); this._rot(this.nodes.B, d.b.axis, d.b.origin, d.b.sign * b);
      this.updateChain(); this.dirty = true;
    }
    updateChain() {
      this.root.updateWorldMatrix(true, false);
      for (const n of [this.nodes.X, this.nodes.Y, this.toolNode, this.nodes.Z, this.nodes.B, this.nodes.APC, this.payload[0].parent, this.payload[0], this.payload[1].parent, this.payload[1]])
        if (n) n.updateWorldMatrix(false, false);
      if (this.toolNode) for (const c of this.toolNode.children) c.updateWorldMatrix(false, false);
    }
    /** Any other motion group: value in mm (slides) or degrees (turns); extra = lift / stroke along the axis for APC / ATC. */
    setGroup(name, value, extra) {
      const g = this.def.groups[name]; if (!g) return;
      this.values[name] = [value, extra || 0];
      if (g.kind === 'lin') this._lin(this.nodes[name], g.dir, value);
      else this._rot(this.nodes[name], g.axis, g.origin, value, extra ? [g.axis[0] * extra, g.axis[1] * extra, g.axis[2] * extra] : null);
      this.dirty = true;
    }
    /** Which pallet (0 or 1) is on the table; the other one sits on the set-up station. */
    setPalletOnTable(i) {
      if (i === this.palletOnTable) return;
      this.palletOnTable = i; const d = this.def, dx = d.groups.SETUP.origin[0] - d.b.origin[0];
      this.nodes.B.add(this.payload[i]); this.payload[i].position.set(0, 0, 0); this.payload[i].rotation.set(0, 0, 0);
      this.nodes.SETUP.add(this.payload[1 - i]); this.payload[1 - i].position.set(dx, 0, 0);
      this.dirty = true;
    }

    // ---- tool in the spindle: a turned profile, gauge face at the spindle nose, pointing at the table (-X)
    setTool(tool) {
      if (this.toolNode) { this.nodes.Y.remove(this.toolNode); this.toolNode.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.toolNode = null; }
      this.tool = tool; this.dirty = true;
      if (!tool) return;
      const ref = this.def.ref.gauge, t = this.buildTool(tool);
      t.group.position.set(ref[0], ref[1], ref[2]);
      this.toolHolder = t.holder; this.toolCutter = t.cutter; this.toolNode = t.group; this.nodes.Y.add(t.group);
    }
    /** The two tools the changer arm carries during the exchange: a = taken out of the spindle, b = coming from the
     *  waiting pot (tool tables as for setTool, or null).  Call with (null, null) when the arm is empty. */
    setArmTools(a, b, key) {
      if (this._armKey === key) return; this._armKey = key; this.dirty = true;
      const d = this.def, atc = d.groups.ATC;
      if (!this.armHold) {
        // a frame on the arm axis in which the arm lies level: the arm is drawn parked 68 deg up [manual p.239]
        this.armHold = new T.Group(); this.armHold.position.set(atc.origin[0], atc.origin[1], atc.origin[2]);
        this.armHold.rotation.x = this.armPark * Math.PI / 180; this.nodes.ATC.add(this.armHold);
      }
      for (const c of this.armHold.children.slice()) { this.armHold.remove(c); c.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
      const reach = atc.origin[1] - (d.ref.toolChange[0] - d.ref.tableCentreMachineX);      // arm axis to spindle axis
      [[a, -reach], [b, reach]].forEach(([tool, y]) => { if (tool) { const t = this.buildTool(tool); t.group.position.set(0, y, 0); this.armHold.add(t.group); } });
    }
    buildTool(tool) {
      const g = new T.Group();
      const out = { group: g, holder: null, cutter: null };
      const lathe = (pts, color, metal) => {            // pts: [distance from gauge toward the tip, radius]
        const geo = new T.LatheGeometry(pts.map(p => new T.Vector2(Math.max(p[1], 0.001), p[0])), 40);
        geo.rotateZ(Math.PI / 2);                        // lathe axis +Y  ->  -X
        const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, metalness: metal, roughness: 0.35, side: T.DoubleSide }));
        g.add(m); this.addEdges(m, 40); return m;
      };
      const L = Math.max(tool.length, 20), r = Math.max(tool.dia / 2, 0.5);
      const hl = Math.min(tool.holderLength, L - 2), hr = tool.holderDia / 2;
      const flange = [[0, 0], [0, 31.5], [10, 31.5], [10, 26], [16, 26], [16, 31.5], [26, 31.5], [26, Math.min(hr, 31.5)]];
      out.holder = lathe(flange.concat([[26, hr], [Math.max(hl - 6, 27), hr], [hl, Math.max(hr - 6, r)], [hl, 0]]), 0x9aa1a8, 0.7);
      const cut = Math.max(0, Math.min(tool.fluteLength || (L - hl), L - hl));
      const shank = L - hl - cut;
      if (shank > 0.5) lathe([[hl, 0], [hl, r], [hl + shank, r], [hl + shank, 0]], 0xc9ccd1, 0.8);
      out.cutter = lathe([[L - cut, 0], [L - cut, r], [L, r], [L, 0]], tool.color || 0xf2c230, 0.3);
      out.cutter.userData.cutter = true;
      return out;
    }

    // ---- picking: which part is under the pointer
    get camera() { return this.orbit.cam; }
    /** The point of the model under the pointer, read from the graphics card's depth picture of that one pixel
     *  (a few milliseconds, where testing 700 000 triangles one by one made every zoom and rotate start with a hitch). */
    pointUnder(clientX, clientY) {
      if (!this.meshes.length) return null;
      this.resize();                       // the view's proportions must match the canvas before reading a pixel
      const r = this.canvas.getBoundingClientRect(), cam = this.camera, rd = this.renderer;
      const w = this.canvas.width, h = this.canvas.height;
      const px = Math.floor((clientX - r.left) * w / r.width), py = Math.floor((clientY - r.top) * h / r.height);
      if (px < 0 || py < 0 || px >= w || py >= h) return null;
      if (!this._pickRT) { this._pickRT = new T.WebGLRenderTarget(1, 1); this._pickMat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); this._pickBuf = new Uint8Array(4); }
      const hidden = [];
      this.scene.traverse(o => {            // only solid, fully shown geometry counts: no lines, no ghosted layers
        if (!o.visible) return;
        const ghost = o.isMesh && o.userData.batch && this.layerState[o.userData.batch.layer] !== 'show';
        if (o.isLine || o.isPoints || ghost) { o.visible = false; hidden.push(o); }
      });
      const bg = this.scene.background, om = this.scene.overrideMaterial, cc = rd.getClearColor(new T.Color()), ca = rd.getClearAlpha();
      this.scene.background = null; this.scene.overrideMaterial = this._pickMat;
      cam.setViewOffset(w, h, px, py, 1, 1);
      rd.setRenderTarget(this._pickRT); rd.setClearColor(0xffffff, 1); rd.clear(); rd.render(this.scene, cam);
      rd.readRenderTargetPixels(this._pickRT, 0, 0, 1, 1, this._pickBuf);
      rd.setRenderTarget(null); rd.setClearColor(cc, ca); cam.clearViewOffset();
      this.scene.background = bg; this.scene.overrideMaterial = om;
      for (const o of hidden) o.visible = true;
      const b = this._pickBuf, depth = (255 / 256) * (b[0] / 255 / 16777216 + b[1] / 255 / 65536 + b[2] / 255 / 256 + b[3] / 255);
      if (!(depth < 0.99999)) return null;
      return new T.Vector3(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1, depth * 2 - 1).unproject(cam);
    }
    /** Bring everything that is shown into view (keeps the viewing direction). */
    fit(ms) {
      const box = new T.Box3(), tmp = new T.Box3();
      this.scene.updateMatrixWorld();
      for (const m of this.meshes) if (m.visible && this.layerState[m.userData.batch.layer] === 'show') { tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); box.union(tmp); }
      if (box.isEmpty()) return;
      const c = box.getCenter(new T.Vector3()), rad = box.getSize(new T.Vector3()).length() / 2;
      const t = Math.tan(this.orbit.fov * Math.PI / 360), fitH = rad / t, fitW = rad / (t * Math.min(1, this.orbit.aspect));
      this.orbit.goTo([c.x, c.y, c.z], Math.max(fitH, fitW) * 0.92, this.orbit.az, this.orbit.el, ms);
    }
    rayHit(clientX, clientY) {
      const r = this.canvas.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
      this.scene.updateMatrixWorld();
      const hits = ray.intersectObjects(this.meshes.filter(m => m.visible && this.layerState[m.userData.batch.layer] === 'show'), false);
      return hits.length ? hits[0] : null;
    }
    pick(clientX, clientY) {
      const h = this.rayHit(clientX, clientY);
      if (!h) return null;
      const b = h.object.userData.batch, tri = h.faceIndex;
      for (const [ci, first, n] of b.ranges) if (tri >= first && tri < first + n) {
        const c = this.def.comps[ci], p = this.def.parts[c[0]];
        return { comp: ci, part: p.name, desc: p.desc, group: c[1], layer: b.layer, point: h.point };
      }
      return null;
    }

    resize() {
      if (this.holdSize) return;           // a picture is being rendered at its own size
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      if (!w || !h) return;
      if (this.canvas.width !== Math.floor(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.floor(h * this.renderer.getPixelRatio())) {
        this.renderer.setSize(w, h, false); this.orbit.setAspect(w / h); this.dirty = true;
      }
    }
    render(force) {
      this.resize();
      if (!this.dirty && !force) return;
      this.dirty = false;
      this.headLight.position.copy(this.camera.position); this.headLight.target.position.copy(this.orbit.target);
      this.renderer.render(this.scene, this.camera);
    }
  }

  window.NHP = window.NHP || {};
  window.NHP.Machine = Machine;
})();
