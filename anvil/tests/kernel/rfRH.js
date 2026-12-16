  // --- rfRH (2026-12-16, head; found by the GPT agent that works in a copy of this repo, checked by it independently:
  // anvil/headless/step-corner-test.js) ---
  // A hole with 16 flat walls left the flat DXF as a CIRCLE, and 15 equal edges on a semicircle as one ARC: the flat is
  // a list of points, and Kernel.dxfLoopCurves takes three or more equal chords turning by one small angle for an arc
  // (every regular polygon of 15 sides or more). The model knows which vertices are real corners: two true plane walls
  // meet there (csg.js polygon.planar: a wall extruded from a straight sketch edge, a PLANE face read from STEP; with
  // OpenCascade the B-rep face ids, tests/occt/rfRH.js). Kernel.flatPattern lists them (flat.corners) and no arc,
  // circle, fitted piece, weld or merge passes one. A vertex nobody knows about (an STL's facets) is fitted as before.
  (function () {
    group('rfRH: the real corners of a flat: a many-sided polygon is its sides in the DXF, a circle stays a circle');
    function rfRHgon(n, cx, cy, r, a0) { var o = []; for (var i = 0; i < n; i++) { var a = (a0 || 0) + 2 * Math.PI * i / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; }
    // the LINE / ARC / CIRCLE entities of a DXF text, counted as 'TYPE@LAYER'
    function rfRHcount(dxf) {
      var L = dxf.split(/\r?\n/), out = {}, inEnt = false, type = null;
      for (var i = 0; i + 1 < L.length; i += 2) {
        var c = L[i].trim(), v = L[i + 1].trim();
        if (c === '2' && v === 'ENTITIES') inEnt = true;
        if (c === '0') { type = inEnt && (v === 'LINE' || v === 'ARC' || v === 'CIRCLE' || v === 'LWPOLYLINE' || v === 'POLYLINE') ? v : null; if (v === 'ENDSEC') inEnt = false; }
        else if (c === '8' && type) { out[type + '@' + v] = (out[type + '@' + v] || 0) + 1; type = null; }
      }
      return out;
    }
    function rfRHsay(o) { return Object.keys(o).sort().map(function (k) { return o[k] + ' ' + k; }).join(', '); }
    function rfRHflat(script) {
      var m = K.newModel('rfRH'); K.runScript(m, script);
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body);
      return { model: m, build: b, mesh: mesh, flat: K.flatPattern(m, b, mesh) };
    }
    var RFRH_DXF = { version: 'R2000', style: 'entities', bendLines: false, notes: false };
    var RFRH_PLATE = 'p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).polyline(' + JSON.stringify(rfRHgon(16, 30, -20, 7)) + ', true).circle(12, -10, 4).slot(40, -32, 50, -32, 6).end().baseFlange(2);';

    test('rfRH: the writer alone: a regular 16-gon with no corner list is a circle (as before); with its corners listed it is 16 lines, and the corners come back', function () {
      var g = rfRHgon(16, 3, 2, 0.5), a = K.dxfLoopCurves(g), tol = Object.assign({}, K.DXF_TOL, { corner: K.cornerLookup(g) }), b = K.dxfLoopCurves(g, tol);
      assert(a && a.circle, 'no corner list: a circle');
      assert(b && b.segs && b.segs.length === 16 && b.segs.every(function (s) { return s.t === 'line'; }), 'with corners: ' + (b.segs ? b.segs.length + ' segments' : 'a circle'));
      assert(b.hard && b.hard.length === 16, 'the 16 corners are reported');
      assert(K.cornerLookup([]) === null && K.cornerLookup(null) === null, 'no corners, no lookup');
      return '16 lines';
    });

    test('rfRH: the writer alone: sides shorter than the weld (a 96-sided hole of diameter .012, sides .0004) stay 96 sides between real corners; 15 equal edges on a semicircle and its diameter are 16 lines; a corner that only ends an arc leaves the arc whole', function () {
      var tiny = rfRHgon(96, 1, 1, 0.006), t1 = K.dxfLoopCurves(tiny, Object.assign({}, K.DXF_TOL, { corner: K.cornerLookup(tiny) }));
      assert(t1 && t1.segs && t1.segs.length === 96, 'the tiny 96-gon: ' + (t1 && t1.segs ? t1.segs.length : 'circle'));
      var half = []; for (var i = 0; i <= 15; i++) half.push([25 * Math.cos(Math.PI * i / 15), 25 * Math.sin(Math.PI * i / 15)]);
      var h0 = K.dxfLoopCurves(half), h1 = K.dxfLoopCurves(half, Object.assign({}, K.DXF_TOL, { corner: K.cornerLookup(half) }));
      assert(h0.segs.length === 2 && h0.segs.some(function (s) { return s.t === 'arc'; }), 'no corner list: an arc and a line (as before)');
      assert(h1.segs.length === 16 && h1.segs.every(function (s) { return s.t === 'line'; }), 'with corners: ' + h1.segs.length + ' segments');
      // a D shape: only the two ends of the arc are real corners (the straight side meets the arc there)
      var d1 = K.dxfLoopCurves(half, Object.assign({}, K.DXF_TOL, { corner: K.cornerLookup([half[0], half[15]]) }));
      assert(d1.segs.length === 2 && d1.segs.filter(function (s) { return s.t === 'arc'; }).length === 1, 'arc ends as corners: ' + d1.segs.length + ' segments');
      return '96 / 16 / 2';
    });

    test('rfRH: a Base Flange sketched with a 16-sided polyline hole, a round hole and a slot: flat.corners holds the plate\'s 4 and the polygon\'s 16 corners; the DXF has 16 LINE for the polygon, 1 CIRCLE, and the slot\'s 2 ARC + 2 LINE; every corner ends two LINEs there', function () {
      var r = rfRHflat(RFRH_PLATE), fl = r.flat;
      assert(fl.corners.length === 20, fl.corners.length + ' corners');
      assert(r.build.body.polygons.filter(function (p) { return p.planar; }).length >= 20, 'the straight walls carry polygon.planar');
      var dxf = K.exportDXFFlat(fl, 'mm', RFRH_DXF), c = rfRHcount(dxf);
      assert(c['LINE@OUTLINE'] === 4 && c['LINE@HOLES'] === 18 && c['CIRCLE@HOLES'] === 1 && c['ARC@HOLES'] === 2, rfRHsay(c));
      // every corner, in the DXF's coordinates, is the end of exactly two LINEs
      var cn = K.flatDXFCorners(fl, 'mm', RFRH_DXF), L = dxf.split(/\r?\n/), ends = [], cur = null;
      for (var i = 0; i + 1 < L.length; i += 2) {
        var code = L[i].trim(), v = L[i + 1].trim();
        if (code === '0') { cur = v === 'LINE' ? {} : null; if (cur) ends.push(cur); }
        else if (cur && (code === '10' || code === '20' || code === '11' || code === '21')) cur[code] = +v;
      }
      assert(cn.length === 20, cn.length + ' DXF corners');
      cn.forEach(function (q) {
        var hits = 0;
        ends.forEach(function (e) { if (Math.hypot(e['10'] - q[0], e['20'] - q[1]) < 1e-6) hits++; if (Math.hypot(e['11'] - q[0], e['21'] - q[1]) < 1e-6) hits++; });
        assert(hits === 2, 'corner ' + q[0].toFixed(4) + ', ' + q[1].toFixed(4) + ' ends ' + hits + ' LINEs');
      });
      // the default polyline style: the polygon is one closed polyline with no bulge, the round hole still a CIRCLE
      var c2 = rfRHcount(K.exportDXFFlat(fl, 'mm', { version: 'R2000', bendLines: false, notes: false }));
      assert(c2['CIRCLE@HOLES'] === 1 && c2['LWPOLYLINE@HOLES'] === 2, 'polyline style: ' + rfRHsay(c2));
      return rfRHsay(c);
    });

    test('rfRH: polygon holes cut later, in a flange wall, by Selected Contours, by a Normal Cut, patterned and mirrored keep their sides: a 24-sided Cut-Extrude, a 20-sided hole in an Edge Flange\'s wall, an 18-sided polygon entity patterned 5 times, a 20-sided one mirrored', function () {
      var out = [];
      [['24-gon cut', 'p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).end().baseFlange(2); p.sketch("Top").polyline(' + JSON.stringify(rfRHgon(24, 30, -20, 7)) + ', true).circle(12, -10, 4).end().cut("through");', { 'LINE@OUTLINE': 4, 'LINE@HOLES': 24, 'CIRCLE@HOLES': 1 }, 'mm'],
        ['20-gon in a wall', 'p.units("in"); p.sheet(0.0598, 0.03, 0.44); p.sketch("Top").rect(0, -4, 6, 4).end().baseFlange(); p.flange(3, [[3, 0.0598, 0]], {}); p.sketch("Front").polyline(' + JSON.stringify(rfRHgon(20, 3, 1.6, 0.4)) + ', true).end().cut("through");', { 'LINE@OUTLINE': 4, 'LINE@HOLES': 20 }, 'in'],
        ['18-gon patterned', 'p.units("mm"); p.sketch("Top").rect(0, -60, 200, 60).end().baseFlange(2); p.sketch("Top").polygon(20, -30, 7, 18).end().cut("through"); p.linearPattern({ dir: "x", spacing: 30, count: 5 });', { 'LINE@OUTLINE': 4, 'LINE@HOLES': 90 }, 'mm'],
        ['16-gon cut by Selected Contours', 'p.units("mm"); p.sheet(2, 2, 0.5); p.sketch("Top").rect(0, -40, 60, 40).end().baseFlange(); p.sketch("Top").polygon(30, -20, 7, 16, 13).circle(48, -20, 4).end().extrude(1, { cut: true, throughAll: true, both: true, contours: [[30, -20]] });', { 'LINE@OUTLINE': 4, 'LINE@HOLES': 16 }, 'mm'],
        ['16-gon Normal Cut on a flanged part', 'p.units("mm"); p.sheet(2, 2, 0.5); p.sketch("Top").rect(0, -40, 60, 40).end().baseFlange(); p.flange(30, [[30, 2, 0]], { position: "inside" }); p.sketch("Top").polygon(30, -20, 7, 16, 13).end().extrude(1, { cut: true, throughAll: true, both: true, normalCut: true });', { 'LINE@OUTLINE': 4, 'LINE@HOLES': 16 }, 'mm'],
        ['20-gon mirrored', 'p.units("mm"); p.sketch("Top").rect(-80, -60, 160, 60).end().baseFlange(2); p.sketch("Top").polygon(40, -30, 7, 20).end().cut("through"); p.mirror("Right");', { 'LINE@OUTLINE': 4, 'LINE@HOLES': 40 }, 'mm']
      ].forEach(function (q) {
        var r = rfRHflat(q[1]), c = rfRHcount(K.exportDXFFlat(r.flat, q[3], RFRH_DXF));
        assert(JSON.stringify(Object.keys(c).sort().map(function (k) { return [k, c[k]]; })) === JSON.stringify(Object.keys(q[2]).sort().map(function (k) { return [k, q[2][k]]; })), q[0] + ': ' + rfRHsay(c));
        out.push(q[0]);
      });
      return out.join('; ');
    });

    test('rfRH: a polygonal outline: 15 equal edges on a semicircle closed by its diameter, as a Base Flange, is 16 LINE on OUTLINE (was 1 ARC + 1 LINE)', function () {
      var half = []; for (var i = 0; i <= 15; i++) half.push([30 + 25 * Math.cos(Math.PI * i / 15), -5 - 25 * Math.sin(Math.PI * i / 15)]);
      var r = rfRHflat('p.units("mm"); p.sketch("Top").polyline(' + JSON.stringify(half) + ', true).end().baseFlange(2);'), c = rfRHcount(K.exportDXFFlat(r.flat, 'mm', RFRH_DXF));
      assert(c['LINE@OUTLINE'] === 16 && Object.keys(c).length === 1, rfRHsay(c));
      return rfRHsay(c);
    });

    test('rfRH: the same plate through STEP: Anvil\'s writer, Anvil\'s reader (the import keeps `planes`, the triangles of the file\'s PLANE faces), Insert Bends: the polygon is 16 LINE, the round hole a CIRCLE, the slot 2 ARC + 2 LINE; saved and loaded as JSON the same', function () {
      if (typeof Exchange === 'undefined') fail('exchange.js is not loaded');
      var r = rfRHflat(RFRH_PLATE), step = Exchange.exportSTEP(r.model, r.build);
      var res = Exchange.importFile('plate.step', step, { units: 'mm' });
      assert(res.solids.length === 1 && Array.isArray(res.solids[0].planes), 'the import result has planes');
      var part = Exchange.newPartFromImport(res);
      new K.Builder(part).insertBends([5, 2, 5], { thickness: 2, kFactor: 0.5 });
      part = JSON.parse(JSON.stringify(part));
      var b = K.rebuild(part); noErrors({ errors: b.errors });
      var n = b.body.polygons.filter(function (p) { return p.planar; }).length, u = CSG.unpack(b.body.pack()).polygons.filter(function (p) { return p.planar; }).length;
      assert(n > 0 && u === n, 'planar marks: ' + n + ', after pack / unpack ' + u);
      var fl = K.flatPattern(part, b, K.meshFromBody(b.body)), c = rfRHcount(K.exportDXFFlat(fl, 'mm', RFRH_DXF));
      assert(c['LINE@OUTLINE'] === 4 && c['LINE@HOLES'] === 18 && c['CIRCLE@HOLES'] === 1 && c['ARC@HOLES'] === 2, rfRHsay(c));
      return rfRHsay(c);
    });

    test('rfRH: what nobody knows stays as before, and the flat says so: the same 16-sided hole read from an STL (facets only, no PLANE faces) has no corners, is still fitted as a circle, and the flat warns that a mesh file cannot tell a many-sided hole from a round one', function () {
      if (typeof Exchange === 'undefined') fail('exchange.js is not loaded');
      var r = rfRHflat('p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).polyline(' + JSON.stringify(rfRHgon(16, 30, -20, 7)) + ', true).end().baseFlange(2);');
      var res = Exchange.importFile('plate.stl', K.exportSTL(r.mesh, 'plate'), { units: 'mm' });
      assert(!res.solids[0].planes, 'an STL has no planes');
      var part = Exchange.newPartFromImport(res);
      new K.Builder(part).insertBends([5, 2, 5], { thickness: 2, kFactor: 0.5 });
      var b = K.rebuild(part); noErrors({ errors: b.errors });
      var fl = K.flatPattern(part, b, K.meshFromBody(b.body)), c = rfRHcount(K.exportDXFFlat(fl, 'mm', RFRH_DXF));
      assert(fl.corners.length === 0, fl.corners.length + ' corners');
      assert(c['CIRCLE@HOLES'] === 1, rfRHsay(c));
      assert((fl.warnings || []).some(function (w) { return /mesh file/.test(w) && /cannot be told from a round one/.test(w); }), 'the flat says so: ' + JSON.stringify(fl.warnings));
      // a STEP import kept from before the reader recorded the planes (no `planes` on its solid): the same, said
      var old = Exchange.newPartFromImport(Exchange.importFile('plate.step', Exchange.exportSTEP(r.model, r.build), { units: 'mm' }));
      old.features.forEach(function (g) { if (g.type === 'import') g.solids.forEach(function (so) { delete so.planes; }); });
      new K.Builder(old).insertBends([5, 2, 5], { thickness: 2, kFactor: 0.5 });
      var bo = K.rebuild(old); noErrors({ errors: bo.errors });
      var fo = K.flatPattern(old, bo, K.meshFromBody(bo.body));
      assert(fo.corners.length === 0 && (fo.warnings || []).some(function (w) { return /read before Anvil kept/.test(w); }), 'an old STEP import warns: ' + JSON.stringify(fo.warnings));
      // (found by the GPT agent reading the code) a later cut with straight walls gives the part some true planes: the old import's hole is still a fitted circle, and the flat still says so
      K.runScript(old, 'p.sketch("Top").rect(40, -36, 8, 6).end().cut("through");', { append: true });
      var bo2 = K.rebuild(old); noErrors({ errors: bo2.errors });
      var fo2 = K.flatPattern(old, bo2, K.meshFromBody(bo2.body)), c3 = rfRHcount(K.exportDXFFlat(fo2, 'mm', RFRH_DXF));
      assert(c3['LINE@HOLES'] === 4 && c3['CIRCLE@HOLES'] === 1 && fo2.corners.length >= 4, 'old import and a new rectangular cut: ' + rfRHsay(c3) + ', ' + fo2.corners.length + ' corners');
      assert((fo2.warnings || []).some(function (w) { return /read before Anvil kept/.test(w); }), 'still warned after a new cut: ' + JSON.stringify(fo2.warnings));
      return rfRHsay(c) + ', warned';
    });

    test('rfRH: the other readers of the same points: Kernel.exportDXFFace of a plain extruded plate (16 LINE + 1 CIRCLE), the cut list\'s Cutting Length-Inner (the polygon\'s perimeter, not 2 pi r), the drawing\'s flat view (Drawing.flatCurves with the corners) and the nesting part', function () {
      var m = K.newModel('rfRH2');
      K.runScript(m, 'p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).polyline(' + JSON.stringify(rfRHgon(16, 30, -20, 7)) + ', true).circle(12, -10, 4).end().extrude(5);');
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body), top = -1;
      mesh.faces.forEach(function (f, i) { if (f.normal[1] > 0.99 && (top < 0 || f.area > mesh.faces[top].area)) top = i; });
      var c = rfRHcount(K.exportDXFFace(mesh, top, 'mm', { version: 'R2000', style: 'entities' }));
      assert(c['LINE@OUTLINE'] === 4 && c['LINE@HOLES'] === 16 && c['CIRCLE@HOLES'] === 1, 'face DXF: ' + rfRHsay(c));
      assert(K.faceCorners(mesh, top).length === 20, 'faceCorners: ' + K.faceCorners(mesh, top).length);
      var r = rfRHflat('p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).polyline(' + JSON.stringify(rfRHgon(16, 30, -20, 7)) + ', true).circle(12, -10, 4).end().baseFlange(2);');
      var cl = K.sheetCutList(r.model, r.build, r.mesh), want = 16 * 2 * 7 * Math.sin(Math.PI / 16) + 2 * Math.PI * 4;
      near(cl.values['Cutting Length-Inner'], want, 1e-9, 'Cutting Length-Inner');
      if (typeof Drawing !== 'undefined' && Drawing.flatCurves) {
        var dv = Drawing.flatCurves(r.flat.loops, 72, r.flat.corners);
        assert(dv.lines.length === 20 && dv.circles.length === 1 && dv.arcs.length === 0, 'drawing flat view: ' + dv.lines.length + ' lines, ' + dv.circles.length + ' circles, ' + dv.arcs.length + ' arcs');
      }
      if (typeof Nest !== 'undefined' && Nest.flatPart) {
        var np = Nest.flatPart(r.flat, 'P', 1), holes = np.loops.slice(1), circles = holes.filter(function (h) { return h.circle; }).length, polys = holes.filter(function (h) { return h.segs && h.segs.length === 16; }).length;
        assert(circles === 1 && polys === 1, 'nesting part: ' + circles + ' circle holes, ' + polys + ' 16-sided holes of ' + holes.length);
      }
      return rfRHsay(c) + '; inner ' + want.toFixed(4);
    });

    test('rfRH: the drawing\'s flat view draws what the DXF cuts: a straight slot (centres 20 apart, R 7; also 2 apart, and turned 17 degrees) is two half circles of R 7 and two straight sides in Drawing.flatCurves, as in the DXF (its own fitter drew the 20 mm side as an arc of R 109, .46 off at the middle)', function () {
      if (typeof Drawing === 'undefined' || !Drawing.flatCurves) return 'no drawing engine loaded';
      var out = [];
      [[20, -20, 40, -20], [29, -20, 31, -20], [20, -24, 20 + 20 * Math.cos(17 * Math.PI / 180), -24 + 20 * Math.sin(17 * Math.PI / 180)]].forEach(function (q) {
        var r = rfRHflat('p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).slot(' + q.join(', ') + ', 14).end().baseFlange(2);');
        var dv = Drawing.flatCurves(r.flat.loops, 72, r.flat.corners), L = Math.hypot(q[2] - q[0], q[3] - q[1]);
        assert(dv.circles.length === 0 && dv.arcs.length === 2 && dv.lines.length === 6, dv.lines.length + ' lines, ' + dv.arcs.length + ' arcs, ' + dv.circles.length + ' circles');
        dv.arcs.forEach(function (a) { near(a.r, 7, 1e-6, 'arc radius'); near(a.a1 - a.a0, 180, 1e-6, 'arc sweep'); });
        near(Math.hypot(dv.arcs[0].c[0] - dv.arcs[1].c[0], dv.arcs[0].c[1] - dv.arcs[1].c[1]), L, 1e-6, 'distance between the arc centres');
        var sides = dv.lines.filter(function (l) { return Math.abs(Math.hypot(l[2] - l[0], l[3] - l[1]) - L) < 1e-6; });
        assert(sides.length >= 2, sides.length + ' straight sides of length ' + L);
        var c = rfRHcount(K.exportDXFFlat(r.flat, 'mm', RFRH_DXF));
        assert(c['ARC@HOLES'] === 2 && c['LINE@HOLES'] === 2, 'DXF: ' + rfRHsay(c));
        out.push(L.toFixed(0));
      });
      return 'slots ' + out.join(', ') + ' long: 2 arcs R 7 + 2 sides each';
    });
  })();
