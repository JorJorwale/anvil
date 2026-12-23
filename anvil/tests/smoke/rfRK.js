  // ---- rfRK (local-2026-12-22a, lane sketch): model edges come into a sketch as true curves (Convert Entities, Offset
  // Entities of a face, Silhouette Entities), and the sketch leftovers of the 2026-11-19 reports. Real mouse / key
  // events on the viewport, clicks on the ribbon and the PropertyManager.
  function rfRKTypes(list) { var o = {}; list.forEach(function (e) { var k = e.t + (e.construction ? '*' : ''); o[k] = (o[k] || 0) + 1; }); return Object.keys(o).sort().map(function (k) { return o[k] + ' ' + k; }).join(', '); }
  function rfRKScr3(p) { var s = UI.worldToScreen(p), r = $('viewport').getBoundingClientRect(); return [Math.round(r.left + s[0]), Math.round(r.top + s[1])]; }
  function rfRKScr(uv) { return rfRKScr3(K.to3D(UI.activePlane(), uv[0], uv[1])); }
  function rfRKEv(type, c, mods) {
    (type === 'mousedown' ? $('viewport') : W).dispatchEvent(new W.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX: c[0], clientY: c[1] }, mods || {})));
  }
  async function rfRKClickAt(c, mods) { rfRKEv('mousemove', [c[0] + 3, c[1] + 2], mods); await wait(15); rfRKEv('mousemove', c, mods); await wait(15); rfRKEv('mousedown', c, mods); rfRKEv('mouseup', c, mods); await wait(25); }
  async function rfRKClick(uv, mods) { await rfRKClickAt(rfRKScr(uv), mods); }
  function rfRKKey(k, mods) { D.dispatchEvent(new W.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, mods || {}))); }
  function rfRKRibbon(label) {
    var b = Array.prototype.filter.call(D.querySelectorAll('#ribbon-buttons button'), function (x) { return (x.getAttribute('aria-label') || '') === label; })[0];
    assert(b, 'ribbon button "' + label + '" not found');
    return b;
  }
  async function rfRKOK() { var b = D.querySelector('#pm .pm-ok'); assert(b, 'no ✓ in the PropertyManager'); b.click(); await idle(); await wait(30); }
  function rfRKFace(n) {
    var best = -1;
    UI.App.mesh.faces.forEach(function (f, i) { if (K.vec.dot(f.normal, n) > 1 - 1e-6 && (best < 0 || f.area > UI.App.mesh.faces[best].area)) best = i; });
    assert(best >= 0, 'no face with normal ' + n);
    return best;
  }
  // a sketch on the largest face looking along n, seen square on and zoomed to fit, Select tool
  async function rfRKSketchOn(n, view) {
    if (view) { UI.setView(view, false); if (UI.finishViewAnimation) UI.finishViewAnimation(); }
    UI.App.sel = { kind: 'face', index: rfRKFace(n) };
    UI.cmdSketch(); await idle(); await wait(40);
    assert(UI.App.mode === 'sketch', 'sketch on the face');
    UI.zoomToFit(); await wait(40);
    UI.setTool('select'); await wait(20);
    return UI.activeSketchFeature();
  }
  async function rfRKEnd() { if (UI.App.mode === 'sketch') { UI.setTool('select'); if (UI.closePM) UI.closePM(); if (UI.cancelSketch) UI.cancelSketch(); await idle(); } else if (UI.closePM) UI.closePM(); }
  // the LINE / ARC / CIRCLE / ELLIPSE / SPLINE entities of a DXF text, counted as 'TYPE@LAYER'
  function rfRKDxf(dxf) {
    var L = dxf.split(/\r?\n/), out = {}, inEnt = false, type = null;
    for (var i = 0; i + 1 < L.length; i += 2) {
      var c = L[i].trim(), v = L[i + 1].trim();
      if (c === '2' && v === 'ENTITIES') inEnt = true;
      if (c === '0') { type = inEnt && /^(LINE|ARC|CIRCLE|LWPOLYLINE|POLYLINE|SPLINE|ELLIPSE)$/.test(v) ? v : null; if (v === 'ENDSEC') inEnt = false; }
      else if (c === '8' && type) { out[type + '@' + v] = (out[type + '@' + v] || 0) + 1; type = null; }
    }
    return out;
  }
  function rfRKSay(o) { return Object.keys(o).sort().map(function (k) { return o[k] + ' ' + k; }).join(', '); }
  // a sheet-metal plate 6 x 4 x .06 on Top: a filleted corner R.5, a round hole R.375, a slot .5 wide and an elliptical hole
  var rfRKPlate = 'p.units("in");\np.sheet(0.06, 0.06, 0.5);\np.sketch("Top").line(0, 0, 6, 0).line(6, 0, 6, -3.5).arc(5.5, -3.5, 0.5, 270, 360).line(5.5, -4, 0, -4).line(0, -4, 0, 0).circle(1.5, -2, 0.375).slot(3, -2, 4.5, -2, 0.5).ellipse(2.5, -3.2, 0.6, 0.25, 0).end().baseFlange();';

  step('rfRK: by mouse on a plate with a round hole, a slot, a filleted corner and an elliptical hole: Convert Entities of the hole rim is one circle and of the ellipse rim that ellipse (it was one chord, a line); Offset Entities of the face outline by .1 is lines, arcs and a circle (fillet R.6), the edge of the elliptical hole line segments; the Cut-Extrude is written to the flat DXF and the face DXF with CIRCLE / ARC for the round hole, the slot and the fillet; the same plate without the elliptical hole gives 3 arcs, a circle and 6 lines and nothing else', async function () {
    try {
      await anvil.newPart(); await idle();
      await anvil.run(rfRKPlate); await idle();
      var f = await rfRKSketchOn([0, 1, 0], 'Top');
      // Convert Entities from the ribbon, a click on the round hole's rim, the green check
      rfRKRibbon('Convert Entities').click(); await wait(40);
      await rfRKClickAt(rfRKScr3([1.875, 0.06, 2])); await wait(40);
      assert(rfRKTypes(UI.App.tempEntities || []) === '1 circle', 'preview of the hole rim: ' + rfRKTypes(UI.App.tempEntities || []));
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(f.entities.length === 1 && JSON.stringify(f.entities[0]) === '{"t":"circle","cx":1.5,"cy":-2,"r":0.375}', 'the hole rim is one circle: ' + JSON.stringify(f.entities));
      var on = (f.rels || []).filter(function (r) { return r.type === 'onEdge'; });
      assert(on.length === 1 && on[0].mref && on[0].mref.k === 'circle' && on[0].mref.full, 'On Edge, naming the model circle: ' + JSON.stringify(f.rels));
      rfRKKey('z', { ctrlKey: true }); await idle(); await wait(30);
      f = UI.activeSketchFeature();
      assert(f.entities.length === 0, 'Ctrl+Z takes the circle back: ' + f.entities.length);
      // the elliptical hole: a click on its rim is the whole edge, the sketch ellipse it was cut from
      rfRKRibbon('Convert Entities').click(); await wait(40);
      await rfRKClickAt(rfRKScr3([3.1, 0.06, 3.2])); await wait(40);
      assert(rfRKTypes(UI.App.tempEntities || []) === '1 ellipse', 'preview of the ellipse rim: ' + rfRKTypes(UI.App.tempEntities || []));
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(JSON.stringify(f.entities) === '[{"t":"ellipse","cx":2.5,"cy":-3.2,"rx":0.6,"ry":0.25,"rot":0}]', 'the ellipse itself: ' + JSON.stringify(f.entities));
      assert((f.rels || []).length === 1 && f.rels[0].type === 'onEdge', 'held On Edge: ' + JSON.stringify(f.rels));
      rfRKKey('z', { ctrlKey: true }); await idle(); await wait(30);
      // Offset Entities with nothing selected: the face outline, .1
      await rfRKClickAt(rfRKScr3([-0.6, 0.06, 4.7])); await wait(30);
      assert(UI.selection().length === 0, 'nothing selected');
      rfRKRibbon('Offset Entities').click(); await wait(40);
      var d = pmField('Offset distance'); d.focus(); setInput(d, '.1'); await wait(40);
      var pv = (UI.App.tempEntities || []).slice(), nl = pv.filter(function (e) { return e.t === 'line'; }).length;
      assert(rfRKTypes(pv) === '3 arc, 1 circle, ' + nl + ' line' && nl > 20, 'offset preview: ' + rfRKTypes(pv));
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(rfRKTypes(f.entities) === '3 arc, 3 arc*, 1 circle, 1 circle*, ' + nl + ' line, ' + nl + ' line*', 'the outline On Edge (construction) and its offset: ' + rfRKTypes(f.entities));
      assert(f.entities.every(function (e) { return e.t !== 'polyline'; }), 'no polyline');
      var made = f.entities.filter(function (e) { return !e.construction; }), arcs = made.filter(function (e) { return e.t === 'arc'; }).sort(function (a, b) { return b.r - a.r; });
      near(arcs[0].r, 0.6, 1e-9, 'the fillet arc, R.5 + .1'); near(arcs[0].cx, 5.5, 1e-9, 'its centre x'); near(arcs[0].cy, -3.5, 1e-9, 'its centre y');
      near(arcs[1].r, 0.35, 1e-9, 'a slot end'); near(arcs[2].r, 0.35, 1e-9, 'the other slot end');
      near(made.filter(function (e) { return e.t === 'circle'; })[0].r, 0.475, 1e-9, 'the hole');
      assert((f.rels || []).filter(function (r) { return r.type === 'onEdge'; }).length === nl + 4 && (f.rels || []).some(function (r) { return r.type === 'offset'; }) && (f.rels || []).some(function (r) { return r.type === 'distance' && Math.abs(r.v - 0.1) < 1e-12; }), 'On Edge, Offset and the offset dimension: ' + (f.rels || []).map(function (r) { return r.type; }).join(' '));
      // the outer chain (outside the part) is deleted: Ctrl+clicks and the Delete key
      var outer = [[3, 0.1], [6.1, -1.75], [5.5 + 0.6 * Math.SQRT1_2, -3.5 - 0.6 * Math.SQRT1_2], [3, -4.1], [-0.1, -2]];
      for (var i = 0; i < outer.length; i++) await rfRKClick(outer[i], i ? { ctrlKey: true } : null);
      assert(UI.selection().length === 5 && UI.selection().every(function (s) { return s.kind === 'entity'; }), 'the outer chain selected: ' + JSON.stringify(UI.selection().map(function (s) { return s.kind; })));
      rfRKKey('Delete'); await idle(); await wait(30);
      f = UI.activeSketchFeature();
      assert(rfRKTypes(f.entities.filter(function (e) { return !e.construction; })) === '2 arc, 1 circle, ' + (nl - 4) + ' line', 'left: the hole, the slot and the ellipse, offset: ' + rfRKTypes(f.entities.filter(function (e) { return !e.construction; })));
      var id = f.id;
      UI.exitSketch(); await idle();
      UI.App.sel = { kind: 'feature', id: id };
      UI.cmdExtrude(true); await wait(40);
      await rfRKOK();
      var cutF = UI.App.model.features[UI.App.model.features.length - 1];
      assert(cutF.cut && !Object.keys(UI.App.build.errors || {}).length, 'a Cut-Extrude without errors: ' + JSON.stringify(UI.App.build.errors));
      var opt = { version: 'R2000', style: 'entities', bendLines: false, notes: false };
      var c = rfRKDxf(K.exportDXFFlat(K.flatPattern(UI.App.model, UI.App.build, UI.App.mesh), 'in', opt));
      assert(c['CIRCLE@HOLES'] === 1 && c['ARC@HOLES'] === 2 && c['ARC@OUTLINE'] === 1 && c['LINE@OUTLINE'] === 4, 'flat DXF: ' + rfRKSay(c));
      var fc = rfRKDxf(K.exportDXFFace(UI.App.mesh, rfRKFace([0, 1, 0]), 'in', opt));
      assert(fc['CIRCLE@HOLES'] === 1 && fc['ARC@HOLES'] === 2, 'face DXF: ' + rfRKSay(fc));
      // the plate without the elliptical hole, a click on nothing and Offset .1 again: the acceptance of the task
      await anvil.newPart(); await idle(); await anvil.run(rfRKPlate.replace('.ellipse(2.5, -3.2, 0.6, 0.25, 0)', '')); await idle();
      await rfRKSketchOn([0, 1, 0], 'Top');
      rfRKRibbon('Offset Entities').click(); await wait(40);
      d = pmField('Offset distance'); d.focus(); setInput(d, '.1'); await wait(40);
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(rfRKTypes(f.entities) === '3 arc, 3 arc*, 1 circle, 1 circle*, 6 line, 6 line*', 'lines and arcs only: ' + rfRKTypes(f.entities));
      near(Math.max.apply(null, f.entities.filter(function (e) { return e.t === 'arc' && !e.construction; }).map(function (e) { return e.r; })), 0.6, 1e-9, 'the fillet R.6');
      return nl + ' lines | flat DXF: ' + rfRKSay(c) + ' | face DXF: ' + rfRKSay(fc);
    } finally { await rfRKEnd(); }
  });

  step('rfRK: a round hole through a sloped face, by mouse: on a sketch on the sloped face a click on the rim converts to one ellipse (minor radius the hole\'s .5, major .5 / cos; it was one chord) and the face to that ellipse and 4 lines; from a sketch on the Top plane the same rim is the circle R.5 at the hole\'s centre', async function () {
    try {
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Front").line(0,0,4,0).line(4,0,4,2).line(4,2,0,1).line(0,1,0,0).end().extrude(3);\np.sketch("Top").circle(2,-1.5,0.5).end().cut(10, {through:true});'); await idle();
      var s17 = Math.sqrt(17), n = [-1 / s17, 4 / s17, 0], f = await rfRKSketchOn(n, null);
      rfRKRibbon('Convert Entities').click(); await wait(40);
      await rfRKClickAt(rfRKScr3([2.5, 1.625, 1.5])); await wait(40);
      assert(rfRKTypes(UI.App.tempEntities || []) === '1 ellipse', 'preview of the rim on the sloped face: ' + rfRKTypes(UI.App.tempEntities || []));
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(f.entities.length === 1 && f.entities[0].t === 'ellipse', 'one ellipse: ' + JSON.stringify(f.entities));
      near(f.entities[0].ry, 0.5, 1e-6, 'minor radius'); near(f.entities[0].rx, 0.5 * s17 / 4, 1e-6, 'major radius');
      var c3 = K.to3D(UI.activePlane(), f.entities[0].cx, f.entities[0].cy);
      near(c3[0], 2, 1e-6, 'centre x'); near(c3[1], 1.5, 1e-6, 'centre y (on the slope)'); near(c3[2], 1.5, 1e-6, 'centre z');
      rfRKKey('z', { ctrlKey: true }); await idle(); await wait(30);
      // the whole face: a click on it away from the hole
      rfRKRibbon('Convert Entities').click(); await wait(40);
      await rfRKClickAt(rfRKScr3([0.6, 1.15, 2.5])); await wait(40);
      assert(rfRKTypes(UI.App.tempEntities || []) === '1 ellipse, 4 line', 'preview of the face: ' + rfRKTypes(UI.App.tempEntities || []));
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(rfRKTypes(f.entities) === '1 ellipse, 4 line' && (f.rels || []).filter(function (r) { return r.type === 'onEdge'; }).length === 5, 'the face: ' + rfRKTypes(f.entities));
      UI.cancelSketch(); await idle();
      // from the Top plane the rim is a circle again
      UI.newSketchOnPlane('Top'); await idle(); await wait(40);
      UI.setView('Top', false); if (UI.finishViewAnimation) UI.finishViewAnimation(); UI.zoomToFit(); await wait(40);
      rfRKRibbon('Convert Entities').click(); await wait(40);
      await rfRKClickAt(rfRKScr3([2.5, 1.625, 1.5])); await wait(40);
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(JSON.stringify(f.entities) === '[{"t":"circle","cx":2,"cy":-1.5,"r":0.5}]', 'seen from Top: ' + JSON.stringify(f.entities));
      return 'ellipse on the slope, circle from Top';
    } finally { await rfRKEnd(); }
  });

  // ---- task 2: a Sketch Fillet deleted keeps the dimension on its virtual sharp
  async function rfRKInchPart() {
    var du = UI.defaultUnits();
    UI.setDefaultUnits('in');
    try { await anvil.newPart(); await idle(); } finally { UI.setDefaultUnits(du); }
    assert(UI.App.model.units === 'in', 'an inch part: ' + UI.App.model.units);
  }
  // the view: w x h inches across the viewport, the origin at (ox, oy) of its size
  function rfRKFrame(w, h, ox, oy) {
    var a = UI.worldToScreen(K.to3D(UI.activePlane(), 0, 0)), b = UI.worldToScreen(K.to3D(UI.activePlane(), 1, 0));
    UI.zoomView(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.min(UI.size.w / (w || 10), UI.size.h / (h || 6.5)));
    var o = UI.worldToScreen(K.to3D(UI.activePlane(), 0, 0));
    UI.panView(UI.size.w * (ox == null ? 0.12 : ox) - o[0], UI.size.h * (oy == null ? 0.78 : oy) - o[1]);
    UI.updateSketches();
  }
  var rfRKGrid = null;
  async function rfRKNewSketch(w, h, ox, oy) {
    await rfRKInchPart();
    if (rfRKGrid == null) rfRKGrid = UI.App.view.showGrid;
    UI.App.view.showGrid = false; UI.App.gridStale = true;
    await UI.newSketchOnPlane('Front'); await idle();
    assert(UI.App.mode === 'sketch', 'not in a sketch');
    rfRKFrame(w, h, ox, oy); await wait(30);
    return UI.activeSketchFeature();
  }
  async function rfRKEndSketch() { if (rfRKGrid != null) { UI.App.view.showGrid = rfRKGrid; rfRKGrid = null; UI.App.gridStale = true; } await rfRKEnd(); }
  function rfRKRels(f) { return ((f || UI.activeSketchFeature()).rels || []).map(function (r) { return r.type + '(' + r.refs.join(',') + ')' + (r.v != null ? '=' + (+r.v).toFixed(4) : ''); }); }
  function rfRKEnts(f) { return (f || UI.activeSketchFeature()).entities.map(function (e, i) { return i + ':' + e.t + (e.sharp ? '^' : '') + (e.construction ? '*' : ''); }).join(' '); }
  function rfRKLabels() { if (UI.drawDims) UI.drawDims(true); return Array.prototype.map.call(D.querySelectorAll('#dim-layer text'), function (x) { return x.textContent; }); }
  // Smart Dimension by clicks: the picks, then the place; the Modify box takes the value
  async function rfRKDim(picks, place, value) {
    UI.setTool('dimension'); await wait(20);
    var dwell = UI.dimMidDwell(); UI.dimMidDwell(1e9);
    try {
      for (var k = 0; k < picks.length; k++) await rfRKClick(picks[k]);
      await rfRKClick(place); await wait(50);
    } finally { UI.dimMidDwell(dwell); }
    var inp = D.querySelector('#dim-edit input');
    assert(inp && !$('dim-edit').hidden, 'Modify box open after dimensioning ' + JSON.stringify(picks) + ' (' + statusText() + ')');
    if (value != null) { setInput(inp, value); pressEnter(inp); await wait(60); }
    if (!$('dim-edit').hidden) { rfRKKey('Escape'); await wait(20); }
  }
  // a 6 x 4 outline of four lines drawn with the Line tool from the origin
  async function rfRKOutline() {
    UI.setTool('line'); await wait(20);
    var pts = [[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]];
    for (var i = 0; i < pts.length; i++) await rfRKClick(pts[i]);
    rfRKKey('Escape'); await wait(20); rfRKKey('Escape'); await wait(20);
    UI.setTool('select'); await wait(20);
  }

  step('rfRK: a Sketch Fillet deleted (a click on the arc, the Delete key) leaves its virtual sharp with the 6 and the 4 dimensioned to it, shown and still driving (6 to 7 by a double-click); only the fillet\'s own radius goes, and the status says the dimensions on the virtual sharp stay; the name tag by the pointer no longer names the deleted arc; Trim Corner brings the corner back to the sharp, Fully Defined; the same for a Sketch Chamfer', async function () {
    try {
      var f = await rfRKNewSketch(10, 6.5), S = W.SketchSolver;
      await rfRKOutline();
      await rfRKDim([[3, 0]], [3, -0.6], '6');
      await rfRKDim([[6, 2]], [6.7, 2], '4');
      f = UI.activeSketchFeature();
      assert(rfRKEnts() === '0:line 1:line 2:line 3:line' && S.analyze(f).status === 'full', 'the 6 x 4 outline, Fully Defined: ' + rfRKEnts() + ' ' + S.analyze(f).status);
      UI.cmdSketchFillet(); await wait(40);
      var r = pmField('Radius'); r.focus(); setInput(r, '.5'); pressEnter(r); await wait(30);
      await rfRKClick([6, 0]); await wait(30);
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(rfRKEnts() === '0:line 1:line 2:line 3:line 4:arc 5:point^*', 'the fillet and its virtual sharp: ' + rfRKEnts());
      assert(rfRKRels().indexOf('distance(0.p1,5)=6.0000') >= 0 && rfRKRels().indexOf('distance(5,1.p2)=4.0000') >= 0, 'the 6 and the 4 are on the sharp: ' + rfRKRels().join(' '));
      // the fillet: a click on the arc, Delete
      UI.setTool('select'); await wait(20);
      var fa = f.entities[4];
      await rfRKClick([fa.cx + fa.r * Math.SQRT1_2, fa.cy - fa.r * Math.SQRT1_2]); await wait(30);
      assert(UI.selection().length === 1 && UI.selection()[0].kind === 'entity' && UI.selection()[0].index === 4, 'the fillet arc selected: ' + JSON.stringify(UI.selection()));
      rfRKKey('Delete'); await idle(); await wait(30);
      f = UI.activeSketchFeature();
      assert(rfRKEnts() === '0:line 1:line 2:line 3:line 4:point^*', 'the arc is gone, the sharp stays: ' + rfRKEnts());
      assert(rfRKRels().indexOf('distance(0.p1,4)=6.0000') >= 0 && rfRKRels().indexOf('distance(4,1.p2)=4.0000') >= 0 && rfRKRels().indexOf('coincident(4,0)') >= 0 && rfRKRels().indexOf('coincident(4,1)') >= 0, 'the dimensions stay on the sharp: ' + rfRKRels().join(' '));
      assert(!(f.dims || []).length, 'the fillet\'s radius went with it: ' + JSON.stringify(f.dims));
      var labels = rfRKLabels();
      assert(labels.indexOf('6.000') >= 0 && labels.indexOf('4.000') >= 0 && !labels.some(function (t) { return /^R/.test(t); }), 'the 6 and the 4 are shown, no radius: ' + labels.join(','));
      assert(labels.indexOf('Arc') < 0 && !D.querySelector('#dim-layer .sk-snap-label, .sk-snap-label'), 'no name tag left for the deleted arc: ' + labels.join(','));
      assert(/^Deleted Arc5 with 1 dimension and 4 relations on it\. The 2 dimensions on the virtual sharp stay\./.test(statusText()), 'status: ' + statusText());
      near(f.entities[4].x, 6, 1e-9, 'the sharp at the corner'); near(f.entities[4].y, 0, 1e-9, 'the sharp at the corner (y)');
      // the 6 still drives: double-click its label, 7
      var t = Array.prototype.filter.call(D.querySelectorAll('#dim-layer text'), function (x) { return x.textContent === '6.000'; })[0], b = t.getBoundingClientRect(), c = [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)];
      for (var k = 0; k < 2; k++) {
        t = Array.prototype.filter.call(D.querySelectorAll('#dim-layer text'), function (x) { return x.textContent === '6.000'; })[0] || t;
        t.dispatchEvent(new W.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: c[0], clientY: c[1] }));
        W.dispatchEvent(new W.MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: c[0], clientY: c[1] }));
        await wait(40);
      }
      var inp = D.querySelector('#dim-edit input');
      assert(inp && !$('dim-edit').hidden, 'Modify box on the 6 (' + statusText() + ')');
      setInput(inp, '7'); pressEnter(inp); await wait(60);
      if (!$('dim-edit').hidden) { rfRKKey('Escape'); await wait(20); }
      f = UI.activeSketchFeature();
      near(f.entities[4].x, 7, 1e-9, 'the sharp follows its dimension'); near(f.entities[1].x1, 7, 1e-9, 'and the right side with it');
      // Trim Corner: the two lines meet at the sharp again
      UI.cmdTrimEntities(); await wait(40);
      var cb = D.querySelector('#pm input[value=corner]'); assert(cb, 'Trim: Corner'); if (!cb.checked) { cb.click(); await wait(20); }
      await rfRKClick([5, 0]); await rfRKClick([7, 1.5]); await wait(30);
      await rfRKOK();
      f = UI.activeSketchFeature();
      near(Math.max(f.entities[0].x1, f.entities[0].x2), 7, 1e-9, 'the bottom runs to the corner'); near(Math.min(f.entities[1].y1, f.entities[1].y2), 0, 1e-9, 'the right side too');
      assert(S.analyze(f).status === 'full' && rfRKRels().indexOf('distance(0.p1,4)=7.0000') >= 0, 'Fully Defined, the dimension kept: ' + S.analyze(f).status + ' ' + rfRKRels().join(' '));
      // a Sketch Chamfer on the upper right corner, deleted: the corner's 4 stays on its sharp
      UI.setTool('select'); if (UI.hasPM()) UI.closePM(); await wait(20);
      UI.cmdSketchChamfer(); await wait(40);
      var d1 = pmField('Distance 1'); d1.focus(); setInput(d1, '.5'); pressEnter(d1); await wait(30);
      await rfRKClick([7, 4]); await wait(30);
      await rfRKOK();
      f = UI.activeSketchFeature();
      var n1 = f.entities.length, ch = -1, sharps = f.entities.filter(function (e) { return e.sharp; }).length;
      f.entities.forEach(function (e, i) { if (e.t === 'line' && !e.construction && Math.abs(e.x2 - e.x1) > 1e-6 && Math.abs(e.y2 - e.y1) > 1e-6) ch = i; });
      assert(ch >= 0 && sharps === 2, 'the chamfer line and a second sharp: ' + rfRKEnts());
      var four = rfRKRels().filter(function (x) { return /=4\.0000$/.test(x); });
      assert(four.length === 1, 'the 4 after the chamfer: ' + rfRKRels().join(' '));
      UI.setTool('select'); await wait(20);
      await rfRKClick([(f.entities[ch].x1 + f.entities[ch].x2) / 2, (f.entities[ch].y1 + f.entities[ch].y2) / 2]); await wait(30);
      assert(UI.selection().length === 1 && UI.selection()[0].index === ch, 'the chamfer line selected: ' + JSON.stringify(UI.selection()));
      rfRKKey('Delete'); await idle(); await wait(30);
      f = UI.activeSketchFeature();
      assert(f.entities.length === n1 - 1 && f.entities.filter(function (e) { return e.sharp; }).length === 2, 'the chamfer line gone, both sharps stay: ' + rfRKEnts());
      assert(rfRKRels().filter(function (x) { return /=4\.0000$/.test(x); }).length === 1 && rfRKLabels().indexOf('4.000') >= 0, 'the 4 stays: ' + rfRKRels().join(' ') + ' | ' + rfRKLabels().join(','));
      assert(/on the virtual sharp stay/.test(statusText()), 'status: ' + statusText());
      return statusText();
    } finally { await rfRKEndSketch(); }
  });

  // ---- task 3: the sketch tools report of 2026-11-19
  function rfRKFlyWrap(group) { return Array.prototype.filter.call(D.querySelectorAll('#ribbon-buttons .rb-fly'), function (w) { return w._fly && w._fly.fly === group; })[0]; }
  // the ribbon flyout `group`, the row whose label starts with `label` (the caret, then the row, as a mouse does)
  function rfRKFly(group, label) {
    UI.setRibbonTab('Sketch');
    var w = rfRKFlyWrap(group); assert(w, 'flyout ' + group);
    var c = w.querySelector('.rb-caret'); c.dispatchEvent(new W.MouseEvent('mousedown', { bubbles: true })); c.click();
    var rows = Array.prototype.filter.call(D.querySelectorAll('.menu .mi'), function (r) { return r.textContent.replace(/\s+/g, ' ').trim().indexOf(label) === 0; });
    assert(rows.length, label + ' in the ' + group + ' flyout: ' + Array.prototype.map.call(D.querySelectorAll('.menu .mi'), function (r) { return r.textContent; }).join('|'));
    rows[0].click(); if (UI.closeMenus) UI.closeMenus();
  }
  function rfRKGroups() { return Array.prototype.map.call(D.querySelectorAll('#pm .pm-group'), function (g) { var t = g.querySelector('h4'); return t ? t.textContent.replace(/^[▸▾]/, '').trim() : '-'; }); }

  step('rfRK: Partial Ellipse by four clicks: the ellipse passes through the third click, which is the arc\'s start point (centre (1,1), major end (2.5,1), click (2,1.5): R2 .671 and the start on the click; it was R2 .5 and a start at (1.83,1.42)); a third click beyond the major radius along the axis still sets the minor radius by its distance from the axis; Extend Entities opens with its message and no Options group, and extends', async function () {
    try {
      var f = await rfRKNewSketch(9, 6), S = W.SketchSolver;
      UI.setTool('pellipse'); await wait(30);
      await rfRKClick([1, 1]); await rfRKClick([2.5, 1]);
      rfRKEv('mousemove', rfRKScr([2, 1.5])); await wait(30);
      var pv = (UI.App.tempEntities || [])[0];
      assert(pv && Math.abs(pv.ry - 0.5 / Math.sqrt(1 - 4 / 9)) < 0.02, 'the preview ellipse passes through the pointer: ' + JSON.stringify(pv));
      await rfRKClick([2, 1.5]);
      rfRKEv('mousemove', rfRKScr([1.4, 1.75])); await wait(20); rfRKEv('mousemove', rfRKScr([0.6, 1.6])); await wait(20);
      await rfRKClick([0.2, 1.3]);
      rfRKKey('Escape'); await wait(20); rfRKKey('Escape'); await wait(20);
      f = UI.activeSketchFeature();
      var pe = f.entities[0];
      assert(f.entities.length === 1 && pe.t === 'pellipse', 'one partial ellipse: ' + JSON.stringify(f.entities));
      // the click lands within a pixel of (2, 1.5): the start point is where the click was
      var a = pe.a0 * Math.PI / 180, r = (+pe.rot || 0) * Math.PI / 180, lx = pe.rx * Math.cos(a), ly = pe.ry * Math.sin(a), st = [pe.cx + lx * Math.cos(r) - ly * Math.sin(r), pe.cy + lx * Math.sin(r) + ly * Math.cos(r)];
      var px = Math.abs(UI.screenToPlane(1, 0, UI.activePlane())[0] - UI.screenToPlane(0, 0, UI.activePlane())[0]);
      assert(Math.hypot(st[0] - 2, st[1] - 1.5) < 1.5 * px, 'the arc starts on the third click: ' + JSON.stringify(st) + ' (' + JSON.stringify(pe) + ')');
      near(pe.rx, 1.5, 1.5 * px, 'major radius'); near(pe.ry, 0.5 / Math.sqrt(1 - 4 / 9), 0.02, 'minor radius: through the click');
      assert(pe.a1 - pe.a0 > 60 && pe.a1 - pe.a0 < 180, 'round to the end click, the way the mouse went: ' + JSON.stringify(pe));
      // beyond the major radius along the axis there is no ellipse through the click: its distance from the axis
      UI.setTool('pellipse'); await wait(30);
      await rfRKClick([5, 3]); await rfRKClick([6, 3]); await rfRKClick([6.5, 3.4]);
      rfRKEv('mousemove', rfRKScr([6, 3.8])); await wait(20); rfRKEv('mousemove', rfRKScr([5, 3.9])); await wait(20);
      await rfRKClick([4.5, 3.5]);
      rfRKKey('Escape'); await wait(20); rfRKKey('Escape'); await wait(20);
      f = UI.activeSketchFeature();
      var p2 = f.entities[1];
      assert(p2 && p2.t === 'pellipse', 'a second partial ellipse: ' + JSON.stringify(f.entities.slice(1)));
      near(p2.rx, 1, 1.5 * px, 'major radius 1'); near(p2.ry, 0.4, 1.5 * px, 'minor radius .4: the distance from the axis');
      // Extend Entities: the Trim flyout's row; a message, no Options group
      UI.setTool('line'); await wait(20);
      await rfRKClick([4, 0.5]); await rfRKClick([5, 0.5]); rfRKKey('Escape'); await wait(20); rfRKKey('Escape'); await wait(20);
      UI.setTool('line'); await wait(20);
      await rfRKClick([7, 0]); await rfRKClick([7, 2]); rfRKKey('Escape'); await wait(20); rfRKKey('Escape'); await wait(20);
      UI.setTool('select'); await wait(20);
      rfRKFly('trim', 'Extend');
      await wait(40);
      assert(UI.pmTitle() === 'Extend Entities', 'the Extend PropertyManager: ' + UI.pmTitle());
      assert(rfRKGroups().indexOf('Options') < 0 && !D.querySelector('#pm .pm-group:not(.pm-group-msg)'), 'no Options group, the message only: ' + rfRKGroups().join(' | '));
      assert(/near the end to lengthen/.test(D.querySelector('#pm').textContent), 'the message: ' + D.querySelector('#pm').textContent.slice(0, 200));
      f = UI.activeSketchFeature();
      var li = f.entities.length - 2;
      await rfRKClick([4.9, 0.5]); await wait(30);
      f = UI.activeSketchFeature();
      near(Math.max(f.entities[li].x1, f.entities[li].x2), 7, 1e-9, 'extended to the line in its way (' + statusText() + ')');
      await rfRKOK();
      assert(!UI.hasPM(), 'the green check closes Extend');
      return 'pellipse ' + JSON.stringify(pe) + ' | groups: ' + rfRKGroups().join(',');
    } finally { await rfRKEndSketch(); }
  });

  // ---- task 4: Geometry Nesting's green check with a sketch that may not be left
  step('rfRK: Geometry Nesting from an open sketch whose Exit Sketch is refused (UI.sketchExitGuard): the green check leaves the sketch open, the part as it was and the Nest PropertyManager up, with the reason shown and no Save-changes dialog (it loaded the Nest document over the sketch); once the sketch may be left the check exits it and loads the nest', async function () {
    var guard0 = UI.sketchExitGuard;
    try {
      var f = await rfRKNewSketch(9, 6);
      UI.setTool('rect'); await wait(30);
      await rfRKClick([0, 0]); await rfRKClick([3, 2]);
      rfRKKey('Escape'); await wait(20); rfRKKey('Escape'); await wait(20);
      UI.setTool('select'); await wait(20);
      f = UI.activeSketchFeature();
      var ents0 = JSON.stringify(f.entities), name0 = UI.App.model.name, nf0 = UI.App.model.features.length, id0 = f.id;
      assert(f.entities.length >= 1, 'a rectangle drawn: ' + ents0);
      UI.cmdTNesting(); await wait(40);
      assert(UI.pmTitle() === 'Geometry Nesting', 'the Nest PropertyManager: ' + UI.pmTitle());
      clickPmButton('Add sketch'); await wait(60);
      var st = UI.nestState();
      assert(st.parts.length === 1 && st.result && st.result.placements.length === 1, 'the sketch outline nested: ' + JSON.stringify(st.parts.length));
      var asked = 0;
      UI.sketchExitGuard = function () { asked++; return 'The profile must stay closed: close it first.'; };
      D.querySelector('#pm .pm-ok').click(); await idle(); await wait(60);
      assert(asked === 1, 'Exit Sketch was asked once: ' + asked);
      assert(UI.App.mode === 'sketch' && UI.activeSketchFeature() && UI.activeSketchFeature().id === id0, 'the sketch stays open: ' + UI.App.mode);
      assert(UI.App.model.name === name0 && UI.App.model.features.length === nf0 && JSON.stringify(UI.activeSketchFeature().entities) === ents0, 'the part is as it was: ' + UI.App.model.name + ' ' + UI.App.model.features.length);
      assert($('modal').hidden, 'no Save-changes dialog');
      assert(UI.pmTitle() === 'Geometry Nesting', 'the Nest PropertyManager stays: ' + UI.pmTitle());
      assert(/must stay closed/.test(statusText()), 'the reason is shown: ' + statusText());
      // the sketch may be left now: the check exits it and loads the nest
      UI.sketchExitGuard = null;
      D.querySelector('#pm .pm-ok').click(); await wait(80);
      if (!$('modal').hidden) { clickModalButton("Don't Save"); await wait(40); }
      await idle(); await wait(60);
      assert(UI.App.mode !== 'sketch', 'the sketch is left');
      assert(/^Nest/.test(statusText()) && UI.App.model.features.length >= 1 && UI.App.model.name !== name0, 'the nest is loaded: ' + statusText() + ' | ' + UI.App.model.name);
      return statusText();
    } finally { UI.sketchExitGuard = guard0 || null; await rfRKEndSketch(); }
  });

  // ---- task 5: Silhouette Entities
  step('rfRK: Silhouette Entities (Sketch tab, the Convert Entities flyout; Tools ▸ Sketch Tools): on a block with its four top edges rounded R.5, a sketch on the Front plane: the PropertyManager lists the body, External silhouette is checked; a click on the body takes it out and the next puts it back; the green check adds the outline as 4 lines and 2 arcs R.5 with their true centres, Fixed, Fully Defined, one undo step; with a hole through the block seen from Top, External silhouette off adds the hole\'s circle', async function () {
    try {
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Top").rect(0,-3,4,3).end().extrude(2);\np.fillet(0.5, [[2,2,0],[2,2,3],[0,2,1.5],[4,2,1.5]]);'); await idle();
      assert(!Object.keys(UI.App.build.errors || {}).length, 'the filleted block: ' + JSON.stringify(UI.App.build.errors));
      await UI.newSketchOnPlane('Front'); await idle(); await wait(40);
      UI.setView('Front', false); if (UI.finishViewAnimation) UI.finishViewAnimation(); UI.zoomToFit(); await wait(40);
      var row = menuRows('Silhouette Entities'); if (UI.closeMenus) UI.closeMenus();
      assert(row.length === 1 && row[0].menu === 'Tools', 'Tools ▸ Sketch Tools ▸ Silhouette Entities: ' + JSON.stringify(row.map(function (r) { return r.menu + ': ' + r.text; })));
      assert(W.Icons.has('silhouette') && /<svg/.test(W.Icons('silhouette', 32)), 'its icon');
      rfRKFly('convert', 'Silhouette');
      await wait(60);
      assert(UI.pmTitle() === 'Silhouette Entities' && rfRKGroups().join() === 'Entities to Silhouette', 'the PropertyManager: ' + UI.pmTitle() + ' [' + rfRKGroups().join() + ']');
      var ext = pmField('External silhouette');
      assert(ext && ext.type === 'checkbox' && ext.checked, 'External silhouette, checked');
      assert(/1 body/.test(D.querySelector('#pm').textContent) && rfRKTypes(UI.App.tempEntities || []) === '2 arc, 4 line', 'the one body is listed and previewed: ' + rfRKTypes(UI.App.tempEntities || []));
      // a click on the body takes it out (nothing to add), the next puts it back
      await rfRKClickAt(rfRKScr3([2, 1, 3])); await wait(40);
      assert(!(UI.App.tempEntities || []).length && !/1 body/.test(D.querySelector('#pm').textContent), 'the body is out: ' + rfRKTypes(UI.App.tempEntities || []));
      D.querySelector('#pm .pm-ok').click(); await wait(40);
      assert(UI.pmTitle() === 'Silhouette Entities' && UI.activeSketchFeature().entities.length === 0, 'the check is refused with no body: ' + statusText());
      await rfRKClickAt(rfRKScr3([2, 1, 3])); await wait(40);
      assert(rfRKTypes(UI.App.tempEntities || []) === '2 arc, 4 line', 'the body is back: ' + rfRKTypes(UI.App.tempEntities || []));
      var u0 = UI.App.undo.length;
      await rfRKOK();
      var f = UI.activeSketchFeature(), S = W.SketchSolver;
      assert(rfRKTypes(f.entities) === '2 arc, 4 line' && !UI.hasPM(), 'the outline: ' + rfRKTypes(f.entities));
      var arcs = f.entities.filter(function (e) { return e.t === 'arc'; }).sort(function (a, b) { return a.cx - b.cx; });
      assert(JSON.stringify(arcs) === '[{"t":"arc","cx":0.5,"cy":1.5,"r":0.5,"a0":90,"a1":180},{"t":"arc","cx":3.5,"cy":1.5,"r":0.5,"a0":0,"a1":90}]', 'the rounds seen along their axes: true arcs: ' + JSON.stringify(arcs));
      var lines = f.entities.filter(function (e) { return e.t === 'line'; }).map(function (e) { return [e.x1, e.y1, e.x2, e.y2].join(' '); }).sort().join(' | ');
      assert(lines === '0 0 4 0 | 0 1.5 0 0 | 3.5 2 0.5 2 | 4 0 4 1.5', 'the sides, the bottom and the top between the rounds: ' + lines);
      assert((f.rels || []).length === 6 && f.rels.every(function (r) { return r.type === 'fix'; }) && S.analyze(f).status === 'full', 'Fixed, Fully Defined: ' + rfRKRels().join(' ') + ' ' + S.analyze(f).status);
      near(Math.abs(K.signedArea(K.sketchProfile(f).loops[0].pts || K.sketchProfile(f).loops[0])), 8 - 2 * (0.25 - Math.PI * 0.0625), 5e-3, 'one closed profile: the block\'s side view (the arcs as the profile\'s chords)');
      assert(UI.App.undo.length === u0 + 1, 'one undo step: ' + (UI.App.undo.length - u0));
      rfRKKey('z', { ctrlKey: true }); await idle(); await wait(30);
      assert(UI.activeSketchFeature().entities.length === 0, 'Ctrl+Z takes it back');
      UI.cancelSketch(); await idle();
      // a hole through the block, seen from above: with External silhouette off the opening comes in too
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Top").rect(0,-3,4,3).circle(1.25,-1.5,0.5).end().extrude(2);'); await idle();
      await UI.newSketchOnPlane('Top'); await idle(); await wait(40);
      UI.setView('Top', false); if (UI.finishViewAnimation) UI.finishViewAnimation(); UI.zoomToFit(); await wait(40);
      rfRKFly('convert', 'Silhouette');
      await wait(60);
      assert(rfRKTypes(UI.App.tempEntities || []) === '4 line', 'the outer outline only: ' + rfRKTypes(UI.App.tempEntities || []));
      pmField('External silhouette').click(); await wait(40);
      assert(rfRKTypes(UI.App.tempEntities || []) === '1 circle, 4 line', 'with the opening: ' + rfRKTypes(UI.App.tempEntities || []));
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(JSON.stringify(f.entities.filter(function (e) { return e.t === 'circle'; })) === '[{"t":"circle","cx":1.25,"cy":-1.5,"r":0.5}]' && f.entities.length === 5, 'the hole as its true circle: ' + JSON.stringify(f.entities));
      return rfRKTypes(f.entities) + ' | ' + statusText();
    } finally { await rfRKEnd(); }
  });

  // ---- review round 1: outlines whose round edges are cut by another edge
  async function rfRKExtrudeSketch() {
    var id = UI.activeSketchFeature().id;
    UI.exitSketch(); await idle(); await wait(30);
    UI.App.sel = { kind: 'feature', id: id };
    UI.cmdExtrude(false); await wait(40);
    await rfRKOK();
    var e = UI.App.build.errors || {};
    assert(!Object.keys(e).length && UI.App.model.features[UI.App.model.features.length - 1].type === 'extrude', 'a Boss-Extrude of it without errors: ' + JSON.stringify(e) + ' ' + statusText());
  }
  step('rfRK: Silhouette Entities of a plate and a cylinder across its edge, both bodies clicked: 5 lines and one arc R.7, Fixed, that close (the arc and the plate\'s side missed each other by .0015); Exit Sketch and Boss-Extrude makes the body', async function () {
    try {
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Front").rect(0,0,4,3).end().extrude(.25);\np.sketch("Front",2).circle(4.13,1.47,.7).end().extrude(1,{merge:false});'); await idle();
      await UI.newSketchOnPlane('Front'); await idle(); await wait(40);
      UI.setView('Front', false); if (UI.finishViewAnimation) UI.finishViewAnimation(); UI.zoomToFit(); await wait(40);
      rfRKFly('convert', 'Silhouette'); await wait(60);
      await rfRKClickAt(rfRKScr3([0.5, 0.5, 0.25])); await rfRKClickAt(rfRKScr3([4.4, 1.5, 3])); await wait(60);
      assert(rfRKTypes(UI.App.tempEntities || []) === '1 arc, 5 line', 'preview: ' + rfRKTypes(UI.App.tempEntities || []) + ' ' + statusText());
      await rfRKOK();
      var f = UI.activeSketchFeature(), a = f.entities.filter(function (e) { return e.t === 'arc'; })[0];
      assert(a.r === 0.7 && a.cx === 4.13 && a.cy === 1.47, 'the true circle: ' + JSON.stringify(a));
      await rfRKExtrudeSketch();
      return statusText();
    } finally { await rfRKEnd(); }
  });

  step('rfRK: Convert Entities on faces whose curved edge a later cut shortened: the face of an ellipse with a side cut off, clicked, comes in as one partial ellipse .8 x .4 and a line and extrudes; a disc with a side cut off, its line and its rim converted one after the other by clicks on the edges, stays joined through the rebuild and extrudes ("Sketch has no closed profile.")', async function () {
    try {
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Front").ellipse(1.5,2,0.8,0.4,0).end().extrude(.25);\np.sketch("Front").rect(1.7,1,3,3).end().cut(1,{through:true});'); await idle();
      await rfRKSketchOn([0, 0, 1], 'Front');
      rfRKFly('convert', 'Convert'); await wait(40);
      await rfRKClickAt(rfRKScr3([1.3, 2, 0.25])); await wait(40);
      await rfRKOK();
      var f = UI.activeSketchFeature(), p = f.entities.filter(function (e) { return e.t === 'pellipse'; })[0];
      assert(rfRKTypes(f.entities) === '1 line, 1 pellipse' && p.rx === 0.8 && p.ry === 0.4, 'the face: ' + JSON.stringify(f.entities));
      await rfRKExtrudeSketch();
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Front").circle(2,2,1).end().extrude(.25);\np.sketch("Front").rect(2.13,0,3,4).end().cut(1,{through:true});'); await idle();
      await rfRKSketchOn([0, 0, 1], 'Front');
      rfRKFly('convert', 'Convert'); await wait(40);
      await rfRKClickAt(rfRKScr3([2.13, 2.3, 0.25])); await wait(40);
      await rfRKOK();
      rfRKFly('convert', 'Convert'); await wait(40);
      await rfRKClickAt(rfRKScr3([1, 2, 0.25])); await wait(40);
      await rfRKOK();
      f = UI.activeSketchFeature();
      assert(rfRKTypes(f.entities) === '1 arc, 1 line' && (f.rels || []).filter(function (r) { return r.type === 'onEdge' && r.mref; }).length === 2, 'the line, then the rim: ' + rfRKTypes(f.entities) + ' ' + rfRKRels().join(' '));
      await rfRKExtrudeSketch();
      var id = f.id, g = UI.App.model.features.filter(function (x) { return x.id === id; })[0], L = g.entities.filter(function (e) { return e.t === 'line'; })[0];
      near(Math.max(L.y1, L.y2), 2 + Math.sqrt(1 - 0.0169), 1e-7, 'the line ends on the circle');
      return JSON.stringify(g.entities);
    } finally { await rfRKEnd(); }
  });

  step('rfRK: Convert Entities and Offset Entities of the face of an ellipse with a side cut off at 2.09375 (an odd 1/32 in): converted it is one partial ellipse and a line; offset .1 one closed outline of lines, all on the same side, with its offset dimension; Silhouette Entities of a plate 3.09375 wide with a cylinder across its edge; each extrudes ("Sketch has no closed profile.")', async function () {
    try {
      var cut = 'p.units("in");\np.sketch("Front").ellipse(2,2,1,.6,0).end().extrude(.25);\np.sketch("Front").rect(2.09375,0,3,4).end().cut(1,{through:true});', out = [];
      await anvil.newPart(); await idle(); await anvil.run(cut); await idle();
      await rfRKSketchOn([0, 0, 1], 'Front');
      rfRKFly('convert', 'Convert'); await wait(40);
      await rfRKClickAt(rfRKScr3([1.6, 2, 0.25])); await wait(40);
      await rfRKOK();
      assert(rfRKTypes(UI.activeSketchFeature().entities) === '1 line, 1 pellipse', 'converted: ' + rfRKTypes(UI.activeSketchFeature().entities));
      await rfRKExtrudeSketch();
      await anvil.newPart(); await idle(); await anvil.run(cut); await idle();
      await rfRKSketchOn([0, 0, 1], 'Front');
      rfRKRibbon('Offset Entities').click(); await wait(40);
      var d = pmField('Offset distance'); d.focus(); setInput(d, '.1'); await wait(40);
      await rfRKOK();
      var f = UI.activeSketchFeature(), L = f.entities.filter(function (e) { return !e.construction; }), xs = [];
      L.forEach(function (e) { xs.push(e.x1, e.x2); });
      assert(L.length > 10 && L.every(function (e) { return e.t === 'line'; }), 'offset: ' + rfRKTypes(L));
      near(Math.max.apply(null, xs), 2.19375, 1e-6, 'the side goes out'); near(Math.min.apply(null, xs), 0.9, 2e-3, 'and the ellipse too');
      assert(/with the offset dimension/.test(statusText()) && /Fully Defined/.test(statusText()), 'the status names the dimension: ' + statusText());
      out.push(rfRKTypes(f.entities));
      await rfRKExtrudeSketch();
      await anvil.newPart(); await idle();
      await anvil.run('p.units("in");\np.sketch("Front").rect(0,0,3.09375,3).end().extrude(.25);\np.sketch("Front",2).circle(3,1.5,.7).end().extrude(1,{merge:false});'); await idle();
      await UI.newSketchOnPlane('Front'); await idle(); await wait(40);
      UI.setView('Front', false); if (UI.finishViewAnimation) UI.finishViewAnimation(); UI.zoomToFit(); await wait(40);
      rfRKFly('convert', 'Silhouette'); await wait(60);
      await rfRKClickAt(rfRKScr3([0.5, 0.5, 0.25])); await rfRKClickAt(rfRKScr3([3.4, 1.5, 3])); await wait(60);
      await rfRKOK();
      assert(rfRKTypes(UI.activeSketchFeature().entities) === '1 arc, 5 line', 'silhouette: ' + rfRKTypes(UI.activeSketchFeature().entities));
      await rfRKExtrudeSketch();
      return out.join(' | ');
    } finally { await rfRKEnd(); }
  });

  // ---- review round 3: slots of any width, a face offset twice, also with a free-form edge (as line segments)
  function rfRKState() { return UI.App.sketchState ? UI.App.sketchState.status : ''; }
  function rfRKArcs(list) { return list.filter(function (e) { return e.t === 'arc'; }).map(function (e) { return 'R' + e.r + ' ' + e.a0 + '..' + e.a1; }).join(' , '); }
  function rfRKCount(f, type) { return (f.rels || []).filter(function (r) { return r.type === type; }).length; }
  // Offset Entities from the ribbon with nothing selected (the face the sketch is on), the distance typed, the green check
  async function rfRKOffsetFace(dist) {
    rfRKRibbon('Offset Entities').click(); await wait(40);
    var d = pmField('Offset distance'); d.focus(); setInput(d, dist); await wait(60);
    var pv = (UI.App.tempEntities || []).slice();
    await rfRKOK();
    return pv;
  }
  // the dimension label whose text matches re: double-pressed, the value typed, Enter
  async function rfRKEditDim(re, value) {
    UI.setTool('select'); await wait(20);
    if (UI.drawDims) UI.drawDims(true);
    var t = Array.prototype.filter.call(D.querySelectorAll('#dim-layer text'), function (x) { return re.test(x.textContent); })[0];
    assert(t, 'no label ' + re + ' in ' + rfRKLabels().join('|'));
    var b = t.getBoundingClientRect(), c = [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)];
    // (the two presses are made together, as a hand double-clicks: the double-click is judged by their time stamps)
    var evs = [0, 1].map(function () { return [new W.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: c[0], clientY: c[1] }), new W.MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: c[0], clientY: c[1] })]; });
    for (var k = 0; k < 2; k++) {
      if (k) t = Array.prototype.filter.call(D.querySelectorAll('#dim-layer text'), function (x) { return x._d && x._d === t._d; })[0] || t;
      t.dispatchEvent(evs[k][0]); W.dispatchEvent(evs[k][1]);
      await wait(40);
    }
    var inp = D.querySelector('#dim-edit input');
    assert(inp && !$('dim-edit').hidden, 'Modify box open on ' + re + ' (' + statusText() + ')');
    setInput(inp, value); pressEnter(inp); await idle(); await wait(60);
    if (!$('dim-edit').hidden) { rfRKKey('Escape'); await wait(20); }
  }

  step('rfRK: a plate with a slot 9/64 in wide (its side at y = 2.0703125): Convert Entities of the face, clicked, previews two round ends of 180 degrees and leaves the sketch Fully Defined (the preview read "R.070313 90..1349.694" and the sketch was Over Defined); Offset Entities of the face by .05 is 6 lines and 2 arcs R.120313, Fully Defined with its dimension, and extrudes (it was refused: "The offset conflicts with the sketch\'s relations or dimensions.")', async function () {
    try {
      var part = 'p.units("in");\np.sketch("Front").rect(0,0,6,4).end().extrude(.25);\np.sketch("Front").slot(2,2,3.5,2,0.140625).end().cut(1,{through:true});';
      function ends180(list) { var a = list.filter(function (e) { return e.t === 'arc'; }); return a.length === 2 && a.every(function (e) { return e.a0 >= 0 && e.a0 < 360 && Math.abs(e.a1 - e.a0 - 180) < 0.01; }); }
      await anvil.newPart(); await idle(); await anvil.run(part); await idle();
      await rfRKSketchOn([0, 0, 1], 'Front');
      rfRKFly('convert', 'Convert'); await wait(40);
      await rfRKClickAt(rfRKScr3([1, 1, 0.25])); await wait(60);
      var pv = UI.App.tempEntities || [];
      assert(rfRKTypes(pv) === '2 arc, 6 line' && ends180(pv), 'preview of the face: ' + rfRKTypes(pv) + ', ' + rfRKArcs(pv));
      await rfRKOK();
      var f = UI.activeSketchFeature();
      assert(rfRKTypes(f.entities) === '2 arc, 6 line' && ends180(f.entities) && rfRKState() === 'full', 'converted: ' + rfRKTypes(f.entities) + ', ' + rfRKArcs(f.entities) + ', ' + rfRKState());
      var out = [rfRKArcs(f.entities)];
      await rfRKExtrudeSketch();
      await anvil.newPart(); await idle(); await anvil.run(part); await idle();
      await rfRKSketchOn([0, 0, 1], 'Front');
      pv = await rfRKOffsetFace('.05');
      assert(rfRKTypes(pv) === '2 arc, 6 line', 'offset preview: ' + rfRKTypes(pv) + ' ' + statusText());
      f = UI.activeSketchFeature();
      var made = f.entities.filter(function (e) { return !e.construction; });
      assert(rfRKTypes(made) === '2 arc, 6 line' && ends180(made) && /offset dimension/.test(statusText()) && rfRKState() === 'full', 'offset: ' + rfRKTypes(made) + ', ' + rfRKArcs(made) + ', ' + statusText());
      made.filter(function (e) { return e.t === 'arc'; }).forEach(function (e) { near(e.r, 0.0703125 + 0.05, 1e-6, 'a round end of the slot, .05 larger'); });
      assert(rfRKCount(f, 'offset') === 2 && rfRKCount(f, 'distance') === 2, 'two chains, each with its dimension: ' + rfRKRels(f).filter(function (x) { return /^(offset|distance)/.test(x); }).length);
      await rfRKExtrudeSketch();
      return out.concat([rfRKArcs(made)]).join(' | ');
    } finally { await rfRKEnd(); }
  });

  step('rfRK: Offset Entities of the face of an ellipse with a side cut off, and of a plate with a spline edge, twice (.1, then .2 for a ring): each is one closed outline of lines held by one Offset relation and its dimension, Fully Defined; Ctrl+Z and Ctrl+Y take the second back and make it again; the dimension .100 double-clicked and set to .15 moves that outline whole; Exit Sketch and Boss-Extrude makes the ring, and two more rebuilds leave the sketch as it is', async function () {
    try {
      var out = [], parts = [['ellipse', 'p.units("in");\np.sketch("Front").ellipse(2,2,1,.6,0).end().extrude(.25);\np.sketch("Front").rect(2.13,0,3,4).end().cut(1,{through:true});', 1],
        ['spline', 'p.units("in");\np.sketch("Front").line(0,2,0,0).line(0,0,5,0).line(5,0,5,2).spline([[5,2],[4,2.6],[2.5,1.8],[1,2.5],[0,2]]).end().extrude(.25);', 0]];
      for (var pi = 0; pi < parts.length; pi++) {
        var name = parts[pi][0], x0 = parts[pi][2];
        await anvil.newPart(); await idle(); await anvil.run(parts[pi][1]); await idle();
        await rfRKSketchOn([0, 0, 1], 'Front');
        var made = function () { return UI.activeSketchFeature().entities.filter(function (e) { return !e.construction; }); }, only = function (l) { return l.length > 10 && l.every(function (e) { return e.t === 'line'; }); };
        var lefts = function () { var m = made(), h = m.length / 2; return [m.slice(0, h), m.slice(h)].map(function (l) { return Math.min.apply(null, l.map(function (e) { return Math.min(e.x1, e.x2); })); }); };
        var pv = await rfRKOffsetFace('.1'), f = UI.activeSketchFeature(), n = made().length;
        assert(only(pv) && only(made()) && pv.length === n, name + ', the first offset: ' + rfRKTypes(pv) + ' / ' + rfRKTypes(made()));
        assert(/with the offset dimension/.test(statusText()) && rfRKState() === 'full' && rfRKCount(f, 'offset') === 1 && rfRKCount(f, 'distance') === 1, name + ', held: ' + statusText() + ' | ' + rfRKCount(f, 'offset') + ' Offset, ' + rfRKCount(f, 'distance') + ' dimensions');
        pv = await rfRKOffsetFace('.2'); f = UI.activeSketchFeature();
        assert(pv.length === n && only(made()) && made().length === 2 * n, name + ', the second offset: ' + rfRKTypes(pv) + ' / ' + rfRKTypes(made()) + ' ' + statusText());
        assert(rfRKState() === 'full' && rfRKCount(f, 'offset') === 2 && rfRKCount(f, 'distance') === 2, name + ', both held: ' + rfRKState() + ' ' + rfRKCount(f, 'offset') + ' Offset, ' + rfRKCount(f, 'distance') + ' dimensions');
        assert(K.sketchProfile({ entities: made() }).loops.length === 2, name + ': two closed loops');
        // Ctrl+Z takes the second offset back in one step, Ctrl+Y makes it again as it was
        // (within 1e-5: the bases are taken rounded to 1e-6 and put back on the model's vertices at the next rebuild)
        var snap = function () { var q = UI.activeSketchFeature(), v = []; return { v: v, t: JSON.stringify([q.entities, q.rels], function (k, x) { if (typeof x === 'number') { v.push(x); return 0; } return x; }) }; }, h1 = snap();
        rfRKKey('z', { ctrlKey: true }); await idle(); await wait(40);
        assert(made().length === n && rfRKCount(UI.activeSketchFeature(), 'offset') === 1, name + ', undo: ' + rfRKTypes(made()));
        rfRKKey('y', { ctrlKey: true }); await idle(); await wait(40);
        f = UI.activeSketchFeature();
        var h2 = snap();
        assert(h2.t === h1.t && h2.v.length === h1.v.length && h2.v.every(function (x, k) { return Math.abs(x - h1.v[k]) < 1e-5; }), name + ': redo makes the same offset again: ' + (h2.t === h1.t ? 'off by ' + Math.max.apply(null, h2.v.map(function (x, k) { return Math.abs(x - h1.v[k]); })) : h1.t.length + ' / ' + h2.t.length + ' characters'));
        near(lefts()[0], x0 - 0.1, 2e-3, name + ': the first outline\'s left'); near(lefts()[1], x0 - 0.2, 2e-3, name + ': the second\'s');
        // the first one's dimension to .15
        await rfRKEditDim(/^\.100$/, '.15');
        near(lefts()[0], x0 - 0.15, 2e-3, name + ': the first outline at .15 now'); near(lefts()[1], x0 - 0.2, 2e-3, name + ': the second stays');
        assert(rfRKState() === 'full' && K.sketchProfile({ entities: made() }).loops.length === 2, name + ' at .15: ' + rfRKState());
        var id = f.id, kept = function () { return JSON.stringify(UI.App.model.features.filter(function (x) { return x.id === id; })[0].entities); };
        await rfRKExtrudeSketch();
        var e1 = kept(); await UI.rebuild(); await idle(); var e2 = kept(); await UI.rebuild(); await idle();
        assert(e1 === e2 && e2 === kept() && !Object.keys(UI.App.build.errors || {}).length, name + ', two rebuilds change nothing: ' + (e1 === e2) + ' ' + (e2 === kept()) + ' ' + JSON.stringify(UI.App.build.errors));
        out.push(name + ' ' + n + ' lines');
      }
      return out.join(' | ');
    } finally { await rfRKEnd(); }
  });

  step('rfRK: Offset Entities of a face with a slot at 15 degrees (and at 75) by .1: 6 lines and 2 arcs R.225, the slot\'s round ends .1 larger, Fully Defined, and it extrudes (refused at these angles: "The offset distance is too large for the chain at Arc5: a corner cannot be made.")', async function () {
    try {
      var out = [];
      for (var k = 0; k < 2; k++) {
        var A = (k ? 75 : 15) * Math.PI / 180;
        await anvil.newPart(); await idle();
        await anvil.run('p.units("in");\np.sketch("Front").rect(0,0,6,4).end().extrude(.25);\np.sketch("Front").slot(2,1.5,' + (2 + 1.5 * Math.cos(A)).toFixed(6) + ',' + (1.5 + 1.5 * Math.sin(A)).toFixed(6) + ',.25).end().cut(1,{through:true});'); await idle();
        await rfRKSketchOn([0, 0, 1], 'Front');
        var pv = await rfRKOffsetFace('.1'), f = UI.activeSketchFeature(), made = f.entities.filter(function (e) { return !e.construction; });
        assert(rfRKTypes(pv) === '2 arc, 6 line' && rfRKTypes(made) === '2 arc, 6 line', (k ? 75 : 15) + ' degrees: ' + rfRKTypes(pv) + ' / ' + rfRKTypes(made) + ' ' + statusText());
        made.filter(function (e) { return e.t === 'arc'; }).forEach(function (e) { near(e.r, 0.225, 1e-9, 'a round end, R.125 + .1'); });
        assert(rfRKState() === 'full' && /offset dimension/.test(statusText()), statusText());
        out.push(rfRKArcs(made));
        await rfRKExtrudeSketch();
      }
      return out.join(' | ');
    } finally { await rfRKEnd(); }
  });
