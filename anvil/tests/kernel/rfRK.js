  // --- rfRK (local-2026-12-22a, lane sketch) ---
  // Model edges brought into a sketch (Convert Entities, Offset Entities of a face, Silhouette Entities) are true
  // curves, as SolidWorks gives them: a circle / arc for a circular edge (exact centre and radius), an ellipse for a
  // circle seen at a tilt, the sketch's own ellipse or spline for a wall extruded from one, a spline through the points
  // for anything else curved, a line for a straight edge. Never a polyline: since rfRH a polyline entity means straight
  // edges, and a cut through one is written to the flat DXF as LINEs where SolidWorks cuts an arc.
  // Engine: Kernel.edgeEntities / loopEntities / silhouetteEntities / curveRuns / sketchSources (kernel-sketch.js).
  (function () {
    group('rfRK: model edges come into a sketch as true curves (Convert / Offset / Silhouette Entities)');
    var RFRK_PLATE = 'p.units("in");\np.sketch("Front").line(0, 0, 6, 0).line(6, 0, 6, 3.5).arc(5.5, 3.5, 0.5, 0, 90).line(5.5, 4, 0, 4).line(0, 4, 0, 0).circle(1.5, 2, 0.375).slot(3, 2, 4.5, 2, 0.5).end().extrude(0.25);';
    var RFRK_FRONT = { origin: [0, 0, 0.25], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
    function rfRKbuild(script) {
      var m = K.newModel('rfRK'); K.runScript(m, script);
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body);
      return { model: m, build: b, mesh: mesh, edges: K.bodyEdges(mesh) };
    }
    function rfRKface(mesh, n) {
      var fi = -1;
      mesh.faces.forEach(function (f, i) { if (f.normal[0] * n[0] + f.normal[1] * n[1] + f.normal[2] * n[2] > 0.999999 && (fi < 0 || f.area > mesh.faces[fi].area)) fi = i; });
      assert(fi >= 0, 'no face with normal ' + n);
      return fi;
    }
    function rfRKfaceEdges(r, n) { var fi = rfRKface(r.mesh, n); return r.edges.filter(function (e) { return e.faces.indexOf(fi) >= 0; }); }
    function rfRKtypes(list) { var o = {}; list.forEach(function (e) { o[e.t] = (o[e.t] || 0) + 1; }); return Object.keys(o).sort().map(function (k) { return o[k] + ' ' + k; }).join(', '); }
    function rfRKof(list, t) { return list.filter(function (e) { return e.t === t; }); }
    // the LINE / ARC / CIRCLE entities of a DXF text, counted as 'TYPE@LAYER'
    function rfRKdxf(dxf) {
      var L = dxf.split(/\r?\n/), out = {}, inEnt = false, type = null;
      for (var i = 0; i + 1 < L.length; i += 2) {
        var c = L[i].trim(), v = L[i + 1].trim();
        if (c === '2' && v === 'ENTITIES') inEnt = true;
        if (c === '0') { type = inEnt && (v === 'LINE' || v === 'ARC' || v === 'CIRCLE' || v === 'LWPOLYLINE' || v === 'POLYLINE' || v === 'SPLINE') ? v : null; if (v === 'ENDSEC') inEnt = false; }
        else if (c === '8' && type) { out[type + '@' + v] = (out[type + '@' + v] || 0) + 1; type = null; }
      }
      return out;
    }
    function rfRKsay(o) { return Object.keys(o).sort().map(function (k) { return o[k] + ' ' + k; }).join(', '); }
    // a sketch entity as script text
    function rfRKscript(e) {
      if (e.t === 'line') return '.line(' + [e.x1, e.y1, e.x2, e.y2].join(', ') + ')';
      if (e.t === 'arc') return '.arc(' + [e.cx, e.cy, e.r, e.a0, e.a1].join(', ') + ')';
      if (e.t === 'circle') return '.circle(' + [e.cx, e.cy, e.r].join(', ') + ')';
      if (e.t === 'polyline') return '.polyline(' + JSON.stringify(e.pts) + ', true)';
      throw new Error('no script for ' + e.t);
    }

    test('rfRK: the face of a plate with a round hole, a slot and a filleted corner converts to 6 lines, 3 arcs and 1 circle with the exact centres and radii; no polyline; each carries the model edge it came from', function () {
      var r = rfRKbuild(RFRK_PLATE), ents = K.edgeEntities(rfRKfaceEdges(r, [0, 0, 1]), RFRK_FRONT, { mesh: r.mesh });
      assert(rfRKtypes(ents) === '3 arc, 1 circle, 6 line', rfRKtypes(ents));
      var c = rfRKof(ents, 'circle')[0];
      assert(c.cx === 1.5 && c.cy === 2 && c.r === 0.375, 'hole: ' + JSON.stringify(c));
      var arcs = rfRKof(ents, 'arc').sort(function (a, b) { return b.r - a.r; });
      assert(arcs[0].cx === 5.5 && arcs[0].cy === 3.5 && arcs[0].r === 0.5 && arcs[0].a0 === 0 && arcs[0].a1 === 90, 'fillet: ' + JSON.stringify(arcs[0]));
      assert(arcs[1].r === 0.25 && arcs[2].r === 0.25 && arcs[1].a1 - arcs[1].a0 === 180 && arcs[2].a1 - arcs[2].a0 === 180, 'slot ends: ' + JSON.stringify(arcs.slice(1)));
      assert(c._src && c._src.k === 'circle' && c._src.full === true && Math.abs(c._src.r - 0.375) < 1e-12, 'the circle names its model edge');
      assert(rfRKof(ents, 'line').every(function (l) { return l._src && l._src.k === 'edge'; }), 'the lines name their model edges');
      assert(Object.keys(c).indexOf('_src') < 0, '_src is not saved with the entity');
      return rfRKtypes(ents);
    });

    test('rfRK: a circular edge seen straight on from a face that is not its own is the same circle (the hole\'s far rim onto the near face; from behind the arcs keep their ends); only the chords of a rim picked still bring the whole rim', function () {
      var r = rfRKbuild(RFRK_PLATE), back = rfRKfaceEdges(r, [0, 0, -1]), ents = K.edgeEntities(back, RFRK_FRONT, { mesh: r.mesh });
      assert(rfRKtypes(ents) === '3 arc, 1 circle, 6 line', rfRKtypes(ents));
      var c = rfRKof(ents, 'circle')[0];
      assert(c.cx === 1.5 && c.cy === 2 && c.r === 0.375, 'far rim on the near face: ' + JSON.stringify(c));
      // the same face seen from behind (a plane looking the other way: x turned): the fillet is at the other side
      var behind = { origin: [0, 0, 0], x: [-1, 0, 0], y: [0, 1, 0], n: [0, 0, -1] }, e2 = K.edgeEntities(back, behind, { mesh: r.mesh });
      var f2 = rfRKof(e2, 'arc').sort(function (a, b) { return b.r - a.r; })[0];
      assert(f2.cx === -5.5 && f2.cy === 3.5 && f2.r === 0.5 && f2.a0 === 90 && f2.a1 === 180, 'fillet from behind: ' + JSON.stringify(f2));
      // one chord of the hole's rim
      var rim = r.edges.filter(function (e) { return Math.abs(e.a[2] - 0.25) < 1e-9 && Math.abs(e.b[2] - 0.25) < 1e-9 && Math.abs(Math.hypot(e.mid[0] - 1.5, e.mid[1] - 2) - 0.375) < 0.01; });
      assert(rim.length >= 16, rim.length + ' rim chords');
      var one = K.edgeEntities([rim[0]], RFRK_FRONT, { mesh: r.mesh });
      assert(one.length === 1 && one[0].t === 'circle' && one[0].r === 0.375, 'one chord: ' + JSON.stringify(one));
      // whole: false (Silhouette Entities): only the part the chords cover
      var part = K.edgeEntities(rim.slice(0, 4), RFRK_FRONT, { mesh: r.mesh, whole: false });
      assert(part.length >= 1 && part.every(function (e) { return e.t === 'arc' && e.r === 0.375 && e.cx === 1.5 && e.cy === 2; }), 'part of the rim: ' + JSON.stringify(part));
      return 'circle R' + c.r;
    });

    test('rfRK: a round hole through a sloped face: on the sloped face its rim is one ellipse (minor radius the hole\'s, major radius R / cos), seen from the Top plane one circle, and the flat rim seen from the sloped plane an ellipse; edge on it is one line', function () {
      var r = rfRKbuild('p.units("in");\np.sketch("Front").line(0,0,4,0).line(4,0,4,2).line(4,2,0,1).line(0,1,0,0).end().extrude(3);\np.sketch("Top").circle(2,-1.5,0.5).end().cut(10, {through:true});');
      var fi = -1;
      r.mesh.faces.forEach(function (f, i) { if (f.normal[1] > 0.5 && Math.abs(f.normal[2]) < 1e-6 && (fi < 0 || f.area > r.mesh.faces[fi].area)) fi = i; });
      var f = r.mesh.faces[fi], n = f.normal, xl = Math.hypot(n[0], n[1]), x = [n[1] / xl, -n[0] / xl, 0], y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
      var slope = { origin: f.centroid, x: x, y: y, n: n }, ed = r.edges.filter(function (e) { return e.faces.indexOf(fi) >= 0; });
      var a = K.edgeEntities(ed, slope, { mesh: r.mesh });
      assert(rfRKtypes(a) === '1 ellipse, 4 line', 'on the sloped face: ' + rfRKtypes(a));
      var el = rfRKof(a, 'ellipse')[0], cs = 4 / Math.sqrt(17);
      near(el.ry, 0.5, 1e-6, 'minor radius'); near(el.rx, 0.5 / cs, 1e-6, 'major radius');
      var top = { origin: [0, 3, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] }, b = K.edgeEntities(ed, top, { mesh: r.mesh });
      assert(rfRKtypes(b) === '1 circle, 4 line', 'from Top: ' + rfRKtypes(b));
      var c = rfRKof(b, 'circle')[0];
      assert(c.cx === 2 && c.cy === -1.5 && c.r === 0.5, JSON.stringify(c));
      // the flat (bottom) rim, a true circle, seen from the sloped plane: an ellipse from the circle's record
      var bot = r.edges.filter(function (e) { return Math.abs(e.a[1]) < 1e-9 && Math.abs(e.b[1]) < 1e-9; }), d = K.edgeEntities(bot, slope, { mesh: r.mesh });
      var e2 = rfRKof(d, 'ellipse')[0];
      assert(e2, 'bottom rim from the sloped plane: ' + rfRKtypes(d));
      near(e2.rx, 0.5, 1e-6, 'major'); near(e2.ry, 0.5 * cs, 1e-6, 'minor');
      assert(e2._src && e2._src.k === 'circle' && e2._src.full, 'it names the model circle (the sketch follows it)');
      // edge on (the Front plane): the rim is one line as long as the hole is wide
      var front = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, g = K.edgeEntities(bot.filter(function (e) { return Math.hypot(e.mid[0] - 2, e.mid[2] - 1.5) < 0.6; }), front, { mesh: r.mesh });
      assert(g.length === 1 && g[0].t === 'line', 'edge on: ' + JSON.stringify(g));
      near(Math.abs(g[0].x2 - g[0].x1), 1, 1e-9, 'its length is the diameter'); near(g[0].y1, 0, 1e-12, 'on the bottom');
      return 'ellipse ' + el.rx + ' x ' + el.ry;
    });

    test('rfRK: a wall extruded from a sketch ellipse or spline converts to that ellipse and that spline exactly (the wall\'s corners are area-true points off the curve: read from the mesh the ellipse would be 0.14 % large); a 16-sided polyline hole stays 16 lines; without the sketches the curves are splines through the points, never polylines', function () {
      var gon = [];
      for (var i = 0; i < 16; i++) gon.push([4 + 0.4 * Math.cos(2 * Math.PI * i / 16), 1 + 0.4 * Math.sin(2 * Math.PI * i / 16)]);
      var r = rfRKbuild('p.units("in");\np.sketch("Front").rect(0,0,6,4).ellipse(1.5,2,0.8,0.4,30).polyline(' + JSON.stringify(gon) + ', true).spline([[3,2.5],[3.6,3.4],[4.6,3.2],[5.2,2.4],[4.2,2.2]], true).end().extrude(0.25);');
      var ed = rfRKfaceEdges(r, [0, 0, 1]), src = K.sketchSources(r.model, r.build);
      assert(src.length === 1 && src[0].entities.length === 4, 'the sketch with the ellipse and the spline is a source');
      var a = K.edgeEntities(ed, RFRK_FRONT, { mesh: r.mesh, sources: src });
      assert(rfRKtypes(a) === '1 ellipse, 20 line, 1 spline', rfRKtypes(a));
      var el = rfRKof(a, 'ellipse')[0], sp = rfRKof(a, 'spline')[0];
      assert(el.cx === 1.5 && el.cy === 2 && el.rx === 0.8 && el.ry === 0.4 && el.rot === 30, 'the sketch ellipse: ' + JSON.stringify(el));
      assert(JSON.stringify(sp) === '{"t":"spline","pts":[[3,2.5],[3.6,3.4],[4.6,3.2],[5.2,2.4],[4.2,2.2]],"closed":true}', 'the sketch spline: ' + JSON.stringify(sp));
      // seen from behind (x turned): the ellipse is mirrored, the spline's points too
      var behind = { origin: [0, 0, 0], x: [-1, 0, 0], y: [0, 1, 0], n: [0, 0, -1] }, b = K.edgeEntities(rfRKfaceEdges(r, [0, 0, -1]), behind, { mesh: r.mesh, sources: src });
      var el2 = rfRKof(b, 'ellipse')[0], sp2 = rfRKof(b, 'spline')[0];
      assert(el2 && el2.cx === -1.5 && el2.rx === 0.8 && el2.ry === 0.4 && el2.rot === 150, 'mirrored ellipse: ' + JSON.stringify(el2));
      assert(sp2 && sp2.pts[0][0] === -3 && sp2.pts[0][1] === 2.5 && sp2.closed, 'mirrored spline: ' + JSON.stringify(sp2));
      // no sketches given: splines through the wall's corners (within the chord tolerance of the curves), no polyline
      var c = K.edgeEntities(ed, RFRK_FRONT, { mesh: r.mesh });
      assert(rfRKtypes(c) === '20 line, 2 spline', 'without sources: ' + rfRKtypes(c));
      assert(c.every(function (e) { return e.t !== 'polyline'; }), 'no polyline');
      return rfRKtypes(a);
    });

    test('rfRK: a mesh nobody knows anything about (its surface and true-plane tags taken off: an STL) is read by shape: equal chords on one circle are arcs and a circle with the true radius, a spline\'s chords a spline, the rest lines', function () {
      var r = rfRKbuild('p.units("in");\np.sketch("Front").line(0, 0, 6, 0).line(6, 0, 6, 3.5).arc(5.5, 3.5, 0.5, 0, 90).line(5.5, 4, 0, 4).line(0, 4, 0, 0).circle(1.5, 2, 0.375).slot(3, 2, 4.5, 2, 0.5).spline([[3,2.8],[3.6,3.6],[4.6,3.4],[5.0,2.9],[4.2,2.6]], true).end().extrude(0.25);');
      r.build.body.polygons.forEach(function (p) { delete p.surf; delete p.planar; });
      var mesh = K.meshFromBody(r.build.body), fi = rfRKface(mesh, [0, 0, 1]), ed = K.bodyEdges(mesh).filter(function (e) { return e.faces.indexOf(fi) >= 0; });
      var a = K.edgeEntities(ed, RFRK_FRONT, { mesh: mesh });
      assert(rfRKtypes(a) === '3 arc, 1 circle, 6 line, 1 spline', rfRKtypes(a));
      var c = rfRKof(a, 'circle')[0], arcs = rfRKof(a, 'arc').sort(function (p, q) { return q.r - p.r; });
      assert(c.cx === 1.5 && c.cy === 2 && c.r === 0.375, 'hole by shape: ' + JSON.stringify(c));
      assert(arcs[0].r === 0.5 && arcs[0].a0 === 0 && arcs[0].a1 === 90 && arcs[1].r === 0.25 && arcs[1].a1 - arcs[1].a0 === 180, 'arcs by shape: ' + JSON.stringify(arcs));
      return rfRKtypes(a);
    });

    test('rfRK: Kernel.curveRuns: a flat stretch of a spline is not an arc of a huge radius (an arc needs three chords of one length); 15 equal chords on a semicircle with its corners listed stay lines; an arc whose first chord was cut short is still one arc', function () {
      // a spline-like chain: points of y = x^3 / 40 sampled unevenly
      var P = [], xs = [0, 0.31, 0.57, 0.9, 1.18, 1.52, 1.77, 2.1, 2.36, 2.7];
      xs.forEach(function (x) { P.push([x, x * x * x / 40]); });
      var a = K.curveRuns(P, false, { known: true });
      assert(a.length === 1 && a[0].t === 'spline' && a[0].pts.length === 10, 'known chords: ' + a.map(function (o) { return o.t; }).join(' '));
      var b = K.curveRuns(P, false, {});
      assert(b.every(function (o) { return o.t === 'spline' || o.t === 'line'; }) && b.some(function (o) { return o.t === 'spline'; }), 'unknown chords: ' + b.map(function (o) { return o.t; }).join(' '));
      var half = [];
      for (var i = 0; i <= 15; i++) half.push([25 * Math.cos(Math.PI * i / 15), 25 * Math.sin(Math.PI * i / 15)]);
      var c = K.curveRuns(half, true, { hard: function () { return true; } });
      assert(c.length === 16 && c.every(function (o) { return o.t === 'line'; }), 'corners listed: ' + c.length + ' pieces');
      var d = K.curveRuns(half, true, {});
      assert(d.length === 2 && d.filter(function (o) { return o.t === 'arc'; }).length === 1, 'no corners listed: an arc and its chord');
      near(d.filter(function (o) { return o.t === 'arc'; })[0].r, 25, 1e-9, 'radius');
      // the arc's first chord cut at its middle (a neighbour cut it)
      var cut = [[(half[0][0] + half[1][0]) / 2 + 1e-3, (half[0][1] + half[1][1]) / 2]].concat(half.slice(1));
      cut[0] = [25 * Math.cos(Math.PI / 30), 25 * Math.sin(Math.PI / 30)];
      var e = K.curveRuns(cut, false, {});
      assert(e.length === 1 && e[0].t === 'arc' && Math.abs(e[0].r - 25) < 1e-9, 'cut first chord: ' + e.map(function (o) { return o.t; }).join(' '));
      near(e[0].a0, Math.PI / 30, 1e-9, 'it starts at the cut');
      // a long straight edge that runs smoothly into a curve's chords (known to be one chain): a line and a spline
      var mix = [[-5, 0], [0, 0]];
      xs.slice(1).forEach(function (x) { mix.push([x, x * x * x / 40]); });
      var m = K.curveRuns(mix, false, { known: true });
      assert(m.length === 2 && m[0].t === 'line' && m[0].a[0] === -5 && m[0].b[0] === 0 && m[1].t === 'spline' && m[1].pts.length === 10, 'the straight edge stays a line: ' + m.map(function (o) { return o.t; }).join(' '));
      // equal radii from the ellipse reader are a circle's arc: a circle's points at uneven steps
      var un = [0, 14, 33, 47, 66, 80, 99, 113, 132, 150].map(function (d) { return [3 + 2 * Math.cos(d * Math.PI / 180), 1 + 2 * Math.sin(d * Math.PI / 180)]; });
      var u = K.curveRuns(un, false, { known: true });
      assert(u.length === 1 && u[0].t === 'arc' && Math.abs(u[0].r - 2) < 1e-7 && Math.abs(u[0].c[0] - 3) < 1e-7 && Math.abs(u[0].a1 - u[0].a0 - 150 * Math.PI / 180) < 1e-7, 'uneven chords on a circle: ' + JSON.stringify(u.map(function (o) { return [o.t, o.r]; })));
      return 'ok';
    });

    test('rfRK: Kernel.loopEntities reads a face outline (points) as lines, arcs and circles; offset by 0.1 as chains the fillet arc is R0.6, the slot ends R0.35 and the hole R0.475 (it was one polyline a loop)', function () {
      var r = rfRKbuild(RFRK_PLATE), o = K.faceOutline(r.mesh, rfRKface(r.mesh, [0, 0, 1])), base = K.loopEntities(o.loops, { corners: K.faceCorners(r.mesh, rfRKface(r.mesh, [0, 0, 1]), o) });
      assert(rfRKtypes(base) === '3 arc, 1 circle, 6 line', rfRKtypes(base));
      var off = SketchSolver.offsetSelection({ entities: base, rels: [] }, base.map(function (e, i) { return i; }), { d: 0.1, preview: true });
      assert(off.ok, off.error);
      assert(rfRKtypes(off.entities) === '3 arc, 1 circle, 6 line', 'offset: ' + rfRKtypes(off.entities));
      var arcs = rfRKof(off.entities, 'arc').sort(function (a, b) { return b.r - a.r; });
      near(arcs[0].r, 0.6, 1e-9, 'fillet'); near(arcs[1].r, 0.35, 1e-9, 'slot end'); near(rfRKof(off.entities, 'circle')[0].r, 0.475, 1e-9, 'hole');
      return rfRKtypes(off.entities);
    });

    test('rfRK: a cut through the converted hole and slot offset by 0.1 is written to the flat DXF and the face DXF as 1 CIRCLE and 2 ARC + 2 LINE; the same loops as polylines (what a polyline of arc chords gave) are LINE chains', function () {
      var base = 'p.units("in");\np.sheet(0.06, 0.06, 0.5);\np.sketch("Top").line(0, 0, 6, 0).line(6, 0, 6, -3.5).arc(5.5, -3.5, 0.5, 270, 360).line(5.5, -4, 0, -4).line(0, -4, 0, 0).circle(1.5, -2, 0.375).slot(3, -2, 4.5, -2, 0.5).end().baseFlange();\n';
      var r = rfRKbuild(base), top = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
      var ents = K.edgeEntities(rfRKfaceEdges(r, [0, 1, 0]), top, { mesh: r.mesh });
      assert(rfRKtypes(ents) === '3 arc, 1 circle, 6 line', rfRKtypes(ents));
      // the hole and the slot (not the outline), offset outward by 0.1
      var inner = ents.filter(function (e) { return e.t === 'circle' || (e.t === 'arc' && e.r === 0.25) || (e.t === 'line' && e.y1 === e.y2 && e.y1 < -1 && e.y1 > -3); });
      assert(inner.length === 5, inner.length + ' inner entities');
      var off = SketchSolver.offsetSelection({ entities: inner, rels: [] }, inner.map(function (e, i) { return i; }), { d: 0.1, preview: true });
      assert(off.ok && off.entities.length === 5, off.error || off.entities.length);
      var cut = rfRKbuild(base + 'p.sketch("Top")' + off.entities.map(rfRKscript).join('') + '.end().cut(1, { through: true });');
      var flat = K.flatPattern(cut.model, cut.build, cut.mesh), opt = { version: 'R2000', style: 'entities', bendLines: false, notes: false };
      var c = rfRKdxf(K.exportDXFFlat(flat, 'in', opt));
      assert(c['CIRCLE@HOLES'] === 1 && c['ARC@HOLES'] === 2 && c['LINE@HOLES'] === 2 && c['ARC@OUTLINE'] === 1 && c['LINE@OUTLINE'] === 4, 'flat DXF: ' + rfRKsay(c));
      var fc = rfRKdxf(K.exportDXFFace(cut.mesh, rfRKface(cut.mesh, [0, 1, 0]), 'in', opt));
      assert(fc['CIRCLE@HOLES'] === 1 && fc['ARC@HOLES'] === 2 && fc['LINE@HOLES'] === 2, 'face DXF: ' + rfRKsay(fc));
      near(K.massProps(cut.mesh, 1).volume, (24 - (0.25 - Math.PI * 0.0625) - Math.PI * 0.475 * 0.475 - (1.5 * 0.7 + Math.PI * 0.35 * 0.35)) * 0.06, 1e-9, 'volume: the true circle and slot');
      // the same two loops as polylines of the mesh's chords: every chord a LINE (rfRH)
      var o = K.faceOutline(r.mesh, rfRKface(r.mesh, [0, 1, 0])), holes = o.loops.map(function (l) { return l.map(function (q) { return K.to2D(top, K.to3D(o.plane, q[0], q[1])); }); }).filter(function (l) { return Math.abs(K.signedArea(l)) < 5; });
      assert(holes.length === 2, holes.length + ' hole loops');
      var poly = holes.map(function (l) {
        var big = K.offsetLoop(l, 0.1);
        if (Math.abs(K.signedArea(big)) < Math.abs(K.signedArea(l))) big = K.offsetLoop(l, -0.1);   // (outward: the hole made larger)
        return { t: 'polyline', pts: big.map(function (p) { return [p[0], p[1]]; }), closed: true };
      });
      var cut2 = rfRKbuild(base + 'p.sketch("Top")' + poly.map(rfRKscript).join('') + '.end().cut(1, { through: true });');
      var c2 = rfRKdxf(K.exportDXFFlat(K.flatPattern(cut2.model, cut2.build, cut2.mesh), 'in', opt));
      assert(!c2['CIRCLE@HOLES'] && !c2['ARC@HOLES'] && c2['LINE@HOLES'] > 20, 'polylines: ' + rfRKsay(c2));
      return rfRKsay(c) + ' | polylines: ' + rfRKsay(c2);
    });

    test('rfRK: an ellipse and a spline cut through a sloped true-plane wall: the rim on the slope converts onto the sloped plane as the exact ellipse (major radius rx / cos) and one B-spline, from Top as the sketch\'s own ellipse and spline, edge on as lines; without the sketches two splines (a tagged plane beside an untagged facet read as 96 straight edges); one chord of the rim stands for the whole edge (Kernel.edgeRun)', function () {
      var r = rfRKbuild('p.units("in");\np.sketch("Front").line(0,0,4,0).line(4,0,4,2).line(4,2,0,1).line(0,1,0,0).end().extrude(3);\np.sketch("Top").ellipse(2,-1.5,0.8,0.4,0).spline([[0.5,-0.4],[1.0,-0.9],[1.6,-0.5],[1.1,-0.2]], true).end().cut(10, {through:true});');
      var fi = -1, s17 = Math.sqrt(17);
      r.mesh.faces.forEach(function (f, i) { if (f.normal[1] > 0.5 && Math.abs(f.normal[2]) < 1e-6 && (fi < 0 || f.area > r.mesh.faces[fi].area)) fi = i; });
      assert(r.mesh.faces[fi].polys.some(function (p) { return p.planar === true; }), 'the sloped face is a true plane (a wall extruded from a sketch line)');
      var slope = { origin: [0, 1, 0], x: [4 / s17, 1 / s17, 0], y: [0, 0, -1], n: [-1 / s17, 4 / s17, 0] }, ed = r.edges.filter(function (e) { return e.faces.indexOf(fi) >= 0; });
      var src = K.sketchSources(r.model, r.build), a = K.edgeEntities(ed, slope, { mesh: r.mesh, sources: src });
      assert(rfRKtypes(a) === '1 ellipse, 4 line, 1 spline', 'on the slope: ' + rfRKtypes(a));
      var el = rfRKof(a, 'ellipse')[0], sp = rfRKof(a, 'spline')[0];
      near(el.rx, 0.8 * s17 / 4, 1e-9, 'major radius'); near(el.ry, 0.4, 1e-9, 'minor radius'); near(el.cx, 2 * s17 / 4, 1e-9, 'centre along the slope'); near(el.cy, -1.5, 1e-9, 'centre across'); near(el.rot, 0, 1e-9, 'turn');
      assert(sp.style === true && sp.deg === 3 && sp.closed === true && sp.pts.length >= 12, 'the spline as a B-spline of its exact cubic pieces: ' + JSON.stringify(sp).slice(0, 200));
      // its points, seen from above, are on the sketch spline
      var g = K.splineGeom({ t: 'spline', pts: [[0.5, -0.4], [1.0, -0.9], [1.6, -0.5], [1.1, -0.2]], closed: true }), P0 = K.bezPoint(g.bez[0], 0.5), Q = K.entityPolylines(sp)[0].pts, best = Infinity;
      Q.forEach(function (q, i) { var q2 = Q[(i + 1) % Q.length], w = K.to3D(slope, q[0], q[1]), w2 = K.to3D(slope, q2[0], q2[1]); best = Math.min(best, K.pointSegmentDistance([P0[0], 0, -P0[1]], [w[0], 0, w[2]], [w2[0], 0, w2[2]])); });
      assert(best < 2e-3, 'the converted spline lies over the sketch spline: ' + best);
      var top = { origin: [0, 5, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] }, b = K.edgeEntities(ed, top, { mesh: r.mesh, sources: src });
      assert(JSON.stringify(rfRKof(b, 'ellipse')[0]) === '{"t":"ellipse","cx":2,"cy":-1.5,"rx":0.8,"ry":0.4,"rot":0}' && JSON.stringify(rfRKof(b, 'spline')[0]) === '{"t":"spline","pts":[[0.5,-0.4],[1,-0.9],[1.6,-0.5],[1.1,-0.2]],"closed":true}', 'from Top: ' + JSON.stringify(b.filter(function (e) { return e.t !== 'line'; })));
      var front = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, c = K.edgeEntities(ed, front, { mesh: r.mesh, sources: src });
      assert(c.length === 3 && c.every(function (e) { return e.t === 'line'; }), 'edge on: ' + rfRKtypes(c));
      var d = K.edgeEntities(ed, slope, { mesh: r.mesh });
      assert(rfRKtypes(d) === '4 line, 2 spline', 'without the sketches: ' + rfRKtypes(d));
      // one chord of the ellipse rim on the slope
      var rim = ed.filter(function (e) { return Math.hypot(e.mid[0] - 2, e.mid[2] - 1.5) < 0.85 && Math.hypot(e.mid[0] - 2, e.mid[2] - 1.5) > 0.35; });
      var run = K.edgeRun(r.edges, rim[5], { mesh: r.mesh });
      assert(run.length === rim.length && rim.every(function (e) { return run.indexOf(e) >= 0; }), 'the whole rim from one chord: ' + run.length + ' of ' + rim.length);
      var one = K.edgeEntities(run, slope, { mesh: r.mesh, sources: src });
      assert(one.length === 1 && one[0].t === 'ellipse', 'and it converts to the ellipse: ' + rfRKtypes(one));
      var straight = ed.filter(function (e) { return Math.abs(e.a[2]) < 1e-9 && Math.abs(e.b[2]) < 1e-9; })[0];
      assert(K.edgeRun(r.edges, straight, { mesh: r.mesh }).length === 1, 'a straight edge is itself');
      return rfRKtypes(a) + ' | ellipse ' + el.rx + ' x ' + el.ry;
    });

    test('rfRK: two sketches with nearly the same ellipse (.8003 and .8 major radius): the hole cut from the second converts to the second\'s ellipse, the one its wall\'s corners are nearest (the first one that fitted was taken)', function () {
      var r = rfRKbuild('p.units("in");\np.sketch("Front").rect(0,0,6,4).end().extrude(0.25);\np.sketch("Front").ellipse(1.5,2,0.8003,0.4,30).end();\np.sketch("Front").ellipse(1.5,2,0.8,0.4,30).end().cut(1, { through: true });');
      var src = K.sketchSources(r.model, r.build);
      assert(src.length === 2, src.length + ' sketches with an ellipse');
      var a = K.edgeEntities(rfRKfaceEdges(r, [0, 0, 1]), RFRK_FRONT, { mesh: r.mesh, sources: src }), el = rfRKof(a, 'ellipse');
      assert(rfRKtypes(a) === '1 ellipse, 4 line' && JSON.stringify(el[0]) === '{"t":"ellipse","cx":1.5,"cy":2,"rx":0.8,"ry":0.4,"rot":30}', rfRKtypes(a) + ' ' + JSON.stringify(el));
      // the same with the sketches listed the other way round
      var b = rfRKof(K.edgeEntities(rfRKfaceEdges(r, [0, 0, 1]), RFRK_FRONT, { mesh: r.mesh, sources: K.sketchSources(r.model, r.build).reverse() }), 'ellipse');
      assert(b.length === 1 && b[0].rx === 0.8, 'the other way round: ' + JSON.stringify(b));
      return 'rx ' + el[0].rx;
    });

    // ---- Silhouette Entities (Kernel.silhouetteEntities)
    var RFRK_TOP = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] }, RFRK_FRONT0 = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, RFRK_RIGHT = { origin: [0, 0, 0], x: [0, 0, -1], y: [0, 1, 0], n: [1, 0, 0] };
    var RFRK_TILT = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, Math.SQRT1_2, -Math.SQRT1_2], n: [0, Math.SQRT1_2, Math.SQRT1_2] };
    function rfRKloops(r) { return r.loops.map(function (l) { return (l.area > 0 ? '+' : '-') + l.count; }).join(' '); }

    test('rfRK: the silhouette of a block 4 x 3 x 2 with its upright edges rounded R.5 and a hole through it: from Top 4 lines and 4 arcs with the true centres and radius and the hole\'s circle (External silhouette: without the hole); from Front and Right a rectangle (the rounds\' sides are lines); at 45° the rounds are partial ellipses .5 x .354', function () {
      var r = rfRKbuild('p.units("in");\np.sketch("Top").line(0.5,0,3.5,0).arc(3.5,-0.5,0.5,0,90).line(4,-0.5,4,-2.5).arc(3.5,-2.5,0.5,270,360).line(3.5,-3,0.5,-3).arc(0.5,-2.5,0.5,180,270).line(0,-2.5,0,-0.5).arc(0.5,-0.5,0.5,90,180).circle(2,-1.5,0.6).end().extrude(2);');
      var a = K.silhouetteEntities(r.mesh, RFRK_TOP, {});
      assert(a.ok && rfRKtypes(a.entities) === '4 arc, 1 circle, 4 line' && rfRKloops(a) === '+8 -1', 'from Top: ' + rfRKtypes(a.entities) + ' loops ' + rfRKloops(a));
      var arcs = rfRKof(a.entities, 'arc').map(function (e) { return [e.cx, e.cy, e.r, e.a0, e.a1].join(' '); }).sort().join(' | ');
      assert(arcs === '0.5 -0.5 0.5 90 180 | 0.5 -2.5 0.5 180 270 | 3.5 -0.5 0.5 0 90 | 3.5 -2.5 0.5 270 360', 'the four rounds: ' + arcs);
      assert(JSON.stringify(rfRKof(a.entities, 'circle')) === '[{"t":"circle","cx":2,"cy":-1.5,"r":0.6}]', 'the hole: ' + JSON.stringify(rfRKof(a.entities, 'circle')));
      assert(a.entities.every(function (e) { return e.t !== 'polyline'; }), 'no polyline');
      var b = K.silhouetteEntities(r.mesh, RFRK_TOP, { external: true });
      assert(b.ok && rfRKtypes(b.entities) === '4 arc, 4 line' && rfRKloops(b) === '+8', 'External silhouette: ' + rfRKtypes(b.entities));
      var c = K.silhouetteEntities(r.mesh, RFRK_FRONT0, {}), d = K.silhouetteEntities(r.mesh, RFRK_RIGHT, {});
      assert(rfRKtypes(c.entities) === '4 line' && Math.abs(c.loops[0].area - 8) < 1e-9, 'from Front, 4 x 2: ' + rfRKtypes(c.entities) + ' ' + c.loops[0].area);
      assert(rfRKtypes(d.entities) === '4 line' && Math.abs(d.loops[0].area - 6) < 1e-9, 'from Right, 3 x 2: ' + rfRKtypes(d.entities) + ' ' + d.loops[0].area);
      var e = K.silhouetteEntities(r.mesh, RFRK_TILT, { external: true });
      assert(rfRKtypes(e.entities) === '4 line, 4 pellipse', 'at 45°: ' + rfRKtypes(e.entities));
      rfRKof(e.entities, 'pellipse').forEach(function (q) { near(q.rx, 0.5, 1e-6, 'major radius'); near(q.ry, 0.5 * Math.SQRT1_2, 1e-6, 'minor radius'); near(q.a1 - q.a0, 90, 1e-6, 'a quarter'); });
      return rfRKtypes(a.entities) + ' | ' + rfRKtypes(e.entities);
    });

    test('rfRK: silhouettes of other bodies: a block with its top edges filleted seen from Front has two true arcs (the rounds along the view and the corner patches behind them); a tube seen along its axis two circles; a hole seen at a tilt the lens of two partial ellipses; a blind hole none; two bodies one loop each, their union where one hides part of the other, and only the bodies asked for; nothing to see is said', function () {
      var r = rfRKbuild('p.units("in");\np.sketch("Top").rect(0,-3,4,3).end().extrude(2);\np.fillet(0.5, [[2,2,0],[2,2,3],[0,2,1.5],[4,2,1.5]]);');
      var a = K.silhouetteEntities(r.mesh, RFRK_FRONT0, { external: true });
      assert(a.ok && rfRKtypes(a.entities) === '2 arc, 4 line', 'filleted block from Front: ' + rfRKtypes(a.entities));
      var arcs = rfRKof(a.entities, 'arc').map(function (e) { return [e.cx, e.cy, e.r, e.a0, e.a1].join(' '); }).sort().join(' | ');
      assert(arcs === '0.5 1.5 0.5 90 180 | 3.5 1.5 0.5 0 90', 'its rounds: ' + arcs);
      assert(rfRKtypes(K.silhouetteEntities(r.mesh, RFRK_TOP, {}).entities) === '4 line', 'from Top a rectangle');
      var tube = rfRKbuild('p.units("in");\np.sketch("Front").circle(0,0,1).circle(0,0,0.8).end().extrude(3);'), t1 = K.silhouetteEntities(tube.mesh, RFRK_FRONT0, {});
      assert(JSON.stringify(t1.entities) === '[{"t":"circle","cx":0,"cy":0,"r":1},{"t":"circle","cx":0,"cy":0,"r":0.8}]', 'tube along its axis: ' + JSON.stringify(t1.entities));
      assert(JSON.stringify(K.silhouetteEntities(tube.mesh, RFRK_FRONT0, { external: true }).entities) === '[{"t":"circle","cx":0,"cy":0,"r":1}]', 'tube, External silhouette');
      assert(rfRKtypes(K.silhouetteEntities(tube.mesh, RFRK_TOP, {}).entities) === '4 line', 'tube from the side: a rectangle');
      var plate = rfRKbuild('p.units("in");\np.sketch("Top").rect(0,-3,4,3).circle(2,-1.5,0.75).end().extrude(0.5);'), h = K.silhouetteEntities(plate.mesh, RFRK_TILT, {});
      assert(rfRKtypes(h.entities) === '4 line, 2 pellipse' && rfRKloops(h) === '+4 -2', 'a hole seen at 45°: ' + rfRKtypes(h.entities) + ' ' + rfRKloops(h));
      rfRKof(h.entities, 'pellipse').forEach(function (q) { near(q.rx, 0.75, 1e-6, 'lens major radius'); near(q.ry, 0.75 * Math.SQRT1_2, 1e-6, 'lens minor radius'); });
      var blind = rfRKbuild('p.units("in");\np.sketch("Top").rect(0,-3,4,3).end().extrude(1);\np.sketch("Top").circle(2,-1.5,0.75).end().cut(0.5);');
      assert(rfRKtypes(K.silhouetteEntities(blind.mesh, RFRK_TOP, {}).entities) === '4 line', 'a blind hole is no opening');
      var two = rfRKbuild('p.units("in");\np.sketch("Top").rect(0,-3,4,3).end().extrude(2);\np.sketch("Top").circle(7,-1.5,1).end().extrude(3, { merge: false });');
      var f2 = K.silhouetteEntities(two.mesh, RFRK_FRONT0, { external: true });
      assert(rfRKtypes(f2.entities) === '8 line' && rfRKloops(f2) === '+4 +4', 'two bodies from Front: ' + rfRKtypes(f2.entities) + ' ' + rfRKloops(f2));
      var f1 = K.silhouetteEntities(two.mesh, RFRK_FRONT0, { external: true, bodies: [1] });
      assert(rfRKtypes(f1.entities) === '4 line' && Math.abs(f1.loops[0].area - 6) < 1e-9, 'the second body alone: ' + rfRKtypes(f1.entities));
      var t2 = K.silhouetteEntities(two.mesh, RFRK_TOP, { external: true });
      assert(rfRKtypes(t2.entities) === '1 circle, 4 line' && rfRKof(t2.entities, 'circle')[0].r === 1, 'two bodies from Top: ' + rfRKtypes(t2.entities));
      var r2 = K.silhouetteEntities(two.mesh, RFRK_RIGHT, { external: true });
      assert(rfRKtypes(r2.entities) === '8 line' && rfRKloops(r2) === '+8' && Math.abs(r2.loops[0].area - 8) < 1e-9, 'one behind the other: one outline of both: ' + rfRKtypes(r2.entities) + ' ' + rfRKloops(r2));
      var none = K.silhouetteEntities({ faces: [] }, RFRK_TOP, {}), gone = K.silhouetteEntities(two.mesh, RFRK_TOP, { bodies: [5] });
      assert(!none.ok && /no body/.test(none.error) && !gone.ok && gone.error, 'nothing to see: ' + none.error + ' / ' + gone.error);
      return rfRKtypes(a.entities) + ' | lens ' + rfRKtypes(h.entities);
    });

    // ---- review round 1: a curved edge a later feature cuts. The mesh vertex there lies on a chord, not on the curve;
    // the two entities that end there end where the true curves cross
    function rfRKmakes(ents) {
      var m = K.newModel('rfRKx'); m.units = 'in';
      m.features.push({ id: 's1', type: 'sketch', plane: 'Front', entities: JSON.parse(JSON.stringify(ents)) });
      m.features.push({ id: 'e1', type: 'extrude', sketch: 's1', depth: 1, end: 'blind' });
      var b = K.rebuild(m);
      return b.errors && b.errors.e1 ? { error: b.errors.e1 } : { area: K.massProps(K.meshFromBody(b.body)).volume };
    }
    function rfRKend(e, k) {
      if (e.t === 'line') return k ? [e.x2, e.y2] : [e.x1, e.y1];
      var a = (k ? e.a1 : e.a0) * Math.PI / 180;
      if (e.t === 'arc') return [e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)];
      if (e.t === 'pellipse') return K.ellipsePoint(e, a);
      return e.pts[k ? e.pts.length - 1 : 0];
    }
    // the widest gap between an entity's end and the nearest end of another
    function rfRKgap(list) {
      var P = [], w = 0;
      list.forEach(function (e, i) { if (/^(line|arc|pellipse)$/.test(e.t) || (e.t === 'spline' && !e.closed)) [0, 1].forEach(function (k) { P.push([i, rfRKend(e, k)]); }); });
      P.forEach(function (a) { var d = Infinity; P.forEach(function (b) { if (a !== b) d = Math.min(d, Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1])); }); w = Math.max(w, d); });
      return w;
    }
    function rfRKconv(r) { return K.edgeEntities(rfRKfaceEdges(r, [0, 0, 1]), RFRK_FRONT, { mesh: r.mesh, allEdges: r.edges, sources: K.sketchSources(r.model, r.build) }); }
    var RFRK_IN = 'p.units("in");\n', RFRK_F = 'p.sketch("Front")', RFRK_BLOB = '.spline([[3,2.5],[3.6,3.4],[4.6,3.2],[5.2,2.4],[4.2,2.2]], true)';
    function rfRKbox(x, y, w, h) { return RFRK_F + '.rect(' + [x, y, w, h].join(',') + ').end().cut(1, { through: true });\n'; }

    test('rfRK: Convert Entities of a face whose curved edge a later feature cut makes a closed profile: a disc and an ellipse with a side cut off, a round and an elliptical hole joined by a slot, two holes joined, a spline blob cut straight and by a round notch, a fillet on the corner; each curve keeps its true size and ends where it crosses its neighbour (gaps of .0001 to .0014 in: "Sketch has no closed profile.")', function () {
      var P4 = RFRK_F + '.rect(0,0,4,4).end().extrude(0.25);\n', disc = RFRK_F + '.circle(2,2,1).end().extrude(0.25);\n', ell = RFRK_F + '.ellipse(1.5,2,0.8,0.4,0).end().extrude(0.25);\n', hole = RFRK_F + '.circle(2,2,0.5).end().cut(1, { through: true });\n', eh = RFRK_F + '.ellipse(1.6,2,0.7,0.4,10).end().cut(1, { through: true });\n', out = [];
      [
        ['disc, side cut off', disc + rfRKbox(2.13, 0, 3, 4), '1 arc, 1 line'],
        ['disc R8 cut near its edge', RFRK_F + '.circle(9,9,8).end().extrude(0.25);\n' + rfRKbox(16.8, 0, 3, 20), '1 arc, 1 line'],
        ['ellipse, side cut off', ell + rfRKbox(1.7, 1, 3, 3), '1 line, 1 pellipse'],
        ['ellipse at 20 degrees', RFRK_F + '.ellipse(1.5,2,0.8,0.4,20).end().extrude(0.25);\n' + rfRKbox(1.63, 1, 3, 3), '1 line, 1 pellipse'],
        ['round hole and slot', P4 + hole + rfRKbox(1.8, 2, 0.43, 3), '1 arc, 7 line'],
        ['elliptical hole and slot', P4 + eh + rfRKbox(1.5, 2, 0.43, 3), '7 line, 1 pellipse'],
        ['two round holes', P4 + hole + RFRK_F + '.circle(2.5,2.2,0.4).end().cut(1, { through: true });', '2 arc, 4 line'],
        ['two elliptical holes', P4 + eh + RFRK_F + '.ellipse(2.4,2.1,0.6,0.35,60).end().cut(1, { through: true });', '4 line, 2 pellipse'],
        ['elliptical and round hole', P4 + eh + RFRK_F + '.circle(2.3,2.1,0.4).end().cut(1, { through: true });', '1 arc, 4 line, 1 pellipse'],
        ['spline blob cut straight', RFRK_F + RFRK_BLOB + '.end().extrude(0.25);\n' + rfRKbox(4.13, 1, 3, 3), '1 line, 1 spline'],
        ['spline blob, round notch', RFRK_F + RFRK_BLOB + '.end().extrude(0.25);\n' + RFRK_F + '.circle(5.1,2.7,0.4).end().cut(1, { through: true });', '1 arc, 1 spline'],
        ['disc cut and filleted', disc + rfRKbox(2.13, 0, 3, 4) + 'p.fillet(0.06, [[2.13,2.9915,0.125]]);', '2 arc, 2 line'],
        ['ellipse cut and filleted', ell + rfRKbox(1.7, 1, 3, 3) + 'p.fillet(0.05, [[1.7,2.3873,0.125]]);', '1 arc, 1 line, 1 pellipse']
      ].forEach(function (c) {
        var r = rfRKbuild(RFRK_IN + c[1]), a = rfRKconv(r), g = rfRKgap(a), x = rfRKmakes(a), face = r.mesh.faces[rfRKface(r.mesh, [0, 0, 1])].area;
        assert(!x.error, c[0] + ': ' + x.error + ' (gap ' + g + ', ' + rfRKtypes(a) + ')');
        assert(rfRKtypes(a) === c[2] && g < 1e-6, c[0] + ': ' + rfRKtypes(a) + ', gap ' + g);
        assert(Math.abs(x.area - face) < 0.003 * face, c[0] + ': area ' + x.area + ', the face ' + face);
        a.forEach(function (e) { if (e.t === 'pellipse') assert([0.8, 0.7, 0.6].indexOf(e.rx) >= 0 && [0.4, 0.35].indexOf(e.ry) >= 0, c[0] + ': the sketch\'s radii: ' + JSON.stringify(e)); });
        out.push(c[0] + ' ' + g.toExponential(0));
      });
      // the corner itself: x = 2.13 on the circle R1 about (2, 2)
      var d = rfRKconv(rfRKbuild(RFRK_IN + disc + rfRKbox(2.13, 0, 3, 4))), L = rfRKof(d, 'line')[0], y = Math.sqrt(1 - 0.0169);
      near(Math.max(L.y1, L.y2), 2 + y, 1e-8, 'upper corner'); near(Math.min(L.y1, L.y2), 2 - y, 1e-8, 'lower corner'); near(L.x1, 2.13, 1e-9, 'on the cut'); near(rfRKof(d, 'arc')[0].r, 1, 1e-9, 'the radius');
      return out.join(', ');
    });

    test('rfRK: a spline edge cut short converts to that part of the sketch\'s spline, not to a spline through the mesh corners: every point of it is on the sketch spline within 1e-7; the end of one cut edge converted alone is the true corner', function () {
      var r = rfRKbuild(RFRK_IN + RFRK_F + RFRK_BLOB + '.end().extrude(0.25);\n' + rfRKbox(4.13, 1, 3, 3)), a = rfRKconv(r), sp = rfRKof(a, 'spline')[0], G = K.splineGeom({ t: 'spline', pts: [[3, 2.5], [3.6, 3.4], [4.6, 3.2], [5.2, 2.4], [4.2, 2.2]], closed: true }), g = K.splineGeom(sp), worst = 0;
      g.bez.forEach(function (B) {
        for (var k = 0; k <= 4; k++) {
          var p = K.bezPoint(B, k / 4), bd = Infinity, bB = null, bs = 0;
          G.bez.forEach(function (C) { for (var j = 0; j <= 200; j++) { var q = K.bezPoint(C, j / 200), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bB = C; bs = j / 200; } } });
          for (var h = 1 / 200; h > 1e-10; h /= 2) [bs - h, bs + h].forEach(function (s) { var q = K.bezPoint(bB, s), d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bs = s; } });
          worst = Math.max(worst, bd);
        }
      });
      assert(worst < 1e-7, 'off the sketch spline by ' + worst);
      var open = rfRKconv(rfRKbuild(RFRK_IN + RFRK_F + '.line(0,2,0,0).line(0,0,5,0).line(5,0,5,2).spline([[5,2],[4,2.6],[2.5,1.8],[1,2.5],[0,2]]).end().extrude(0.25);\n' + rfRKbox(4.37, -1, 3, 5)));
      assert(rfRKtypes(open) === '3 line, 1 spline' && rfRKgap(open) < 1e-6 && !rfRKmakes(open).error, 'an open spline side, one end cut: ' + rfRKtypes(open));
      // one edge picked: its end is where the neighbour it was cut by crosses it
      r = rfRKbuild(RFRK_IN + RFRK_F + '.ellipse(1.5,2,0.8,0.4,0).end().extrude(0.25);\n' + rfRKbox(1.7, 1, 3, 3));
      var rim = rfRKfaceEdges(r, [0, 0, 1]).filter(function (e) { return e.mid[0] < 1.69; }), one = K.edgeEntities(rim, RFRK_FRONT, { mesh: r.mesh, allEdges: r.edges, sources: K.sketchSources(r.model, r.build) });
      assert(one.length === 1 && one[0].t === 'pellipse', 'the rim alone: ' + rfRKtypes(one));
      [0, 1].forEach(function (k) { var q = rfRKend(one[0], k); near(q[0], 1.7, 1e-8, 'its end is on the cut'); near(Math.abs(q[1] - 2), 0.4 * Math.sqrt(1 - 0.0625), 1e-8, 'and on the ellipse'); });
      return 'off by ' + worst.toExponential(1);
    });

    test('rfRK: converted lines and arcs that follow the model (On Edge with a model reference) still meet at the true corner after a rebuild, and again after the cut is moved; the rebuild after that changes nothing (each went back to its own mesh vertex)', function () {
      var m = K.newModel('rfRKref');
      K.runScript(m, RFRK_IN + RFRK_F + '.circle(2,2,1).end().extrude(0.25);\n' + rfRKbox(2.13, 0, 3, 4) + RFRK_F + '.rect(9,9,1,1).end();');
      var b = K.rebuild(m), mesh = K.meshFromBody(b.body), edges = K.bodyEdges(mesh), r = { model: m, build: b, mesh: mesh, edges: edges }, a = rfRKconv(r), f = m.features[m.features.length - 1];
      noErrors({ errors: b.errors });
      f.entities = []; f.rels = []; f.dims = [];
      var fids = m.features.slice(0, -1).map(function (x) { return x.id; });
      a.forEach(function (e, i) {
        var mr = K.modelRefFor(b.bodies && b.bodies.length ? b.bodies : [b.body], e._src, { fids: fids });
        assert(mr, 'a reference for the ' + e.t);
        f.entities.push(JSON.parse(JSON.stringify(e))); f.rels.push({ type: 'onEdge', refs: [String(i)], mref: mr });
      });
      function check(x, what) {
        var bb = K.rebuild(m); noErrors({ errors: bb.errors });
        var L = rfRKof(f.entities, 'line')[0], y = Math.sqrt(1 - (x - 2) * (x - 2));
        assert(!f.rels.some(function (q) { return q.dangling; }), what + ': nothing dangles');
        near(L.x1, x, 1e-8, what + ': the line is on the cut'); near(Math.max(L.y1, L.y2), 2 + y, 1e-7, what + ': the upper corner');
        assert(rfRKgap(f.entities) < 1e-7 && !rfRKmakes(f.entities).error, what + ': closed, gap ' + rfRKgap(f.entities));
      }
      check(2.13, 'as converted');
      var cut = m.features.filter(function (x) { return x.type === 'sketch'; })[1], js = JSON.stringify(cut.entities);
      cut.entities = JSON.parse(js.replace(/2\.13/g, '1.62'));
      assert(JSON.stringify(cut.entities) !== js, 'the cut is moved: ' + js);
      check(1.62, 'the cut moved to 1.62');
      var s1 = JSON.stringify(f.entities); K.rebuild(m);
      assert(JSON.stringify(f.entities) === s1, 'a second rebuild changes nothing');
      return s1;
    });

    test('rfRK: a silhouette whose round edges are crossed by other edges is a closed profile: a cylinder across a plate\'s edge at 12 places, two discs, an ellipse and a spline blob over a plate, two ellipses, a cylinder over a plate seen at a tilt; the arcs keep their radius and end where the true curves cross (gaps of .001 to .002 in: "Sketch has no closed profile.")', function () {
      function sil(s, pl) { var r = rfRKbuild(RFRK_IN + s); return K.silhouetteEntities(r.mesh, pl || RFRK_FRONT0, { external: true, edges: r.edges, sources: K.sketchSources(r.model, r.build) }).entities; }
      function ok(what, a, types) { var x = rfRKmakes(a); assert(!x.error && rfRKtypes(a) === types && rfRKgap(a) < 1e-6, what + ': ' + rfRKtypes(a) + ', gap ' + rfRKgap(a) + (x.error ? ', ' + x.error : '')); return x.area; }
      var plate = RFRK_F + '.rect(0,0,4,3).end().extrude(0.25);\np.sketch("Front",2)', sep = '.end().extrude(1, { merge: false });', i;
      for (i = 0; i < 12; i++) {
        var x = 3.64 + 0.061 * i, a = sil(plate + '.circle(' + x + ',1.47,0.7)' + sep), h = Math.sqrt(0.49 - (4 - x) * (4 - x));
        ok('cylinder at ' + x, a, '1 arc, 5 line');
        near(rfRKof(a, 'arc')[0].r, 0.7, 1e-9, 'radius');
        assert(rfRKof(a, 'line').some(function (l) { return Math.abs(l.x1 - 4) < 1e-9 && Math.abs(l.x2 - 4) < 1e-9 && Math.min(Math.abs(l.y1 - 1.47 - h), Math.abs(l.y2 - 1.47 - h)) < 1e-8; }), 'the plate\'s side ends on the circle at ' + (1.47 + h));
      }
      var area = ok('two discs', sil(RFRK_F + '.circle(0,0,1).end().extrude(0.25);\np.sketch("Front",2).circle(1.13,0.2,0.7)' + sep), '2 arc');
      var e = sil(plate + '.ellipse(4,1.5,0.8,0.4,30)' + sep); ok('ellipse over the edge', e, '5 line, 1 pellipse');
      assert(rfRKof(e, 'pellipse')[0].rx === 0.8 && rfRKof(e, 'pellipse')[0].ry === 0.4, 'its radii: ' + JSON.stringify(rfRKof(e, 'pellipse')));
      ok('two ellipses', sil(RFRK_F + '.ellipse(1.5,2,0.8,0.4,0).end().extrude(0.25);\np.sketch("Front",2).ellipse(1.7,2.1,0.8,0.3,70)' + sep), '4 pellipse');
      ok('spline blob and disc', sil(RFRK_F + RFRK_BLOB + '.end().extrude(0.25);\np.sketch("Front",2).circle(5,3,0.6)' + sep), '1 arc, 1 spline');
      ok('at a tilt', sil(plate + '.circle(3.7,1.47,0.7)' + sep, { origin: [0, 0, 0], x: [1, 0, 0], y: [0, Math.cos(0.5), -Math.sin(0.5)], n: [0, Math.sin(0.5), Math.cos(0.5)] }), '6 line, 2 pellipse');
      return 'two discs ' + area.toFixed(4);
    });

    test('rfRK: the silhouette of a body extruded from a sketch ellipse or spline is that ellipse or spline (it was a spline through the wall\'s corners, .0011 in larger)', function () {
      var r = rfRKbuild(RFRK_IN + RFRK_F + '.ellipse(1.5,2,0.8,0.4,0).end().extrude(0.25);\n' + RFRK_F + RFRK_BLOB.replace(/\[(\d)/g, '[1$1') + '.end().extrude(0.5, { merge: false });'), a = K.silhouetteEntities(r.mesh, RFRK_FRONT0, { external: true, sources: K.sketchSources(r.model, r.build) }).entities;
      assert(JSON.stringify(rfRKof(a, 'ellipse')) === '[{"t":"ellipse","cx":1.5,"cy":2,"rx":0.8,"ry":0.4,"rot":0}]', 'the ellipse: ' + JSON.stringify(a).slice(0, 300));
      assert(JSON.stringify(rfRKof(a, 'spline')) === '[{"t":"spline","pts":[[13,2.5],[13.6,3.4],[14.6,3.2],[15.2,2.4],[14.2,2.2]],"closed":true}]', 'the spline: ' + JSON.stringify(rfRKof(a, 'spline')).slice(0, 300));
      return rfRKtypes(a);
    });

    test('rfRK: a face with 64 elliptical holes asks each rim only about the sketch ellipses beside it (counted, not timed: every rim was measured against every ellipse, 3 s a preview with 225 holes)', function () {
      var s = RFRK_IN + RFRK_F + '.rect(0,0,11,11)', i, j;
      for (i = 0; i < 8; i++) for (j = 0; j < 8; j++) s += '.ellipse(' + [0.8 + 1.3 * i, 0.8 + 1.3 * j, 0.4, 0.2, i * 7].join(',') + ')';
      var r = rfRKbuild(s + '.end().extrude(0.25);'), ed = rfRKfaceEdges(r, [0, 0, 1]), src = K.sketchSources(r.model, r.build), n = 0, hy = Math.hypot, a;
      Math.hypot = function () { n++; return hy.apply(Math, arguments); };
      try { a = K.edgeEntities(ed, RFRK_FRONT, { mesh: r.mesh, allEdges: r.edges, curveOf: function () { return null; }, sources: src }); } finally { Math.hypot = hy; }
      assert(rfRKtypes(a) === '64 ellipse, 4 line', rfRKtypes(a));
      assert(n < 64 * 90000, n + ' distances');
      return Math.round(n / 64) + ' distances a hole';
    });

    // ---- review round 2
    test('rfRK: outlines close wherever the cut sits: cuts and edges at every 1/32 in from 1.53 to 2.47 (half of them end in 5 at the fifth decimal, where a line\'s end and an arc\'s computed end rounded to two names of the profile chain: "Sketch has no closed profile."): a disc, an ellipse, a hole with a slot, a slot inside a plate, and the silhouettes of a cylinder and of an ellipse over a plate\'s edge', function () {
      var P4 = RFRK_F + '.rect(0,0,4,3).end().extrude(0.25);\n', sep = '.end().extrude(1, { merge: false });', bad = [], n = 0, k, x;
      function conv(name, script) {
        var r = rfRKbuild(RFRK_IN + script), m = rfRKmakes(rfRKconv(r)), face = r.mesh.faces[rfRKface(r.mesh, [0, 0, 1])].area;
        n++; if (m.error || Math.abs(m.area - face) > 0.004 * face) bad.push(name + ' ' + k + '/32: ' + (m.error || 'area ' + m.area + ', the face ' + face));
      }
      function sil(name, script) {
        var r = rfRKbuild(RFRK_IN + script), a = K.silhouetteEntities(r.mesh, RFRK_FRONT0, { external: true, edges: r.edges, sources: K.sketchSources(r.model, r.build) }), m = rfRKmakes(a.entities);
        n++; if (m.error || Math.abs(m.area - a.loops[0].area) > 0.004 * m.area) bad.push(name + ' ' + k + '/32: ' + (m.error || 'area ' + m.area));
      }
      for (k = -15; k <= 15; k += 2) {
        x = k / 32;
        conv('disc', RFRK_F + '.circle(2,2,1).end().extrude(0.25);\n' + rfRKbox(2 + x, 0, 3, 4));
        conv('ellipse', RFRK_F + '.ellipse(2,2,1,.6,0).end().extrude(0.25);\n' + rfRKbox(2 + x, 0, 3, 4));
        conv('hole and slot', P4 + RFRK_F + '.circle(2,1.5,.5).end().cut(1, { through: true });\n' + rfRKbox(1.51 + x, 1.5, 0.4375, 3));
        sil('cylinder', RFRK_F + '.rect(0,0,' + (3 + x) + ',3).end().extrude(0.25);\np.sketch("Front",2).circle(3,1.5,.7)' + sep);
        sil('ellipse over the edge', RFRK_F + '.rect(0,0,' + (3 + x) + ',3).end().extrude(0.25);\np.sketch("Front",2).ellipse(3,1.5,.7,.4,20)' + sep);
      }
      k = 0; conv('slot inside', P4 + RFRK_F + '.slot(2.2498,1.8737,2.9705,1.8746,0.2483).end().cut(1, { through: true });');   // (it was left out without a word)
      assert(!bad.length, bad.length + ' of ' + n + ': ' + bad.slice(0, 4).join('; '));
      // the chain itself: ends a hair apart across a cell's border join, ends a real gap apart do not, and an ellipse keeps its curve there
      function loops(gap) { return K.sketchProfile({ entities: [{ t: 'line', x1: 0, y1: 0, x2: 2.09375 - gap, y2: 0 }, { t: 'line', x1: 2.09375, y1: 0, x2: 2.09375, y2: 1 }, { t: 'line', x1: 2.09375, y1: 1, x2: 0, y2: 0 }] }).loops.length; }
      assert(loops(0) === 1 && loops(1e-10) === 1 && loops(1e-6) === 1 && loops(2e-4) === 0, 'gaps of 0, 1e-10, 1e-6 and 2e-4: ' + [loops(0), loops(1e-10), loops(1e-6), loops(2e-4)]);
      var e = rfRKconv(rfRKbuild(RFRK_IN + RFRK_F + '.ellipse(2,2,1,.6,0).end().extrude(0.25);\n' + rfRKbox(2.09375, 0, 3, 4))), q = K.sketchProfile({ entities: e }).loops[0];
      assert(q.fseg && q.fseg.filter(function (v) { return v === -1; }).length === 1, 'every segment but the cut is on the ellipse');
      return n + ' outlines';
    });

    test('rfRK: a slot whose round ends a hair past the plate\'s edge: the silhouette walk steps back from the piece .00008 long that leads nowhere ("The silhouette could not be found."), in inches and in millimetres', function () {
      var a = K.silhouetteEntities, out = [];
      [[RFRK_IN + RFRK_F + '.rect(0,0,4,3).end().extrude(0.25);\np.sketch("Front",2).slot(2.2584,0.4564,2.0800,0.0984,0.2075).end().extrude(1, { merge: false });', 12],
       ['p.units("mm");\n' + RFRK_F + '.rect(0,0,100,75).end().extrude(6.25);\np.sketch("Front",50).slot(40.9577,11.5317,50.0492,3.2229,7.1163).end().extrude(25, { merge: false });', 7500]].forEach(function (c) {
        [true, false].forEach(function (ext) {
          var r = rfRKbuild(c[0]), s = a(r.mesh, RFRK_FRONT0, { external: ext, edges: r.edges }), m = s.ok ? rfRKmakes(s.entities) : null;
          assert(s.ok && rfRKtypes(s.entities) === '1 arc, 5 line' && rfRKgap(s.entities) < 1e-6, (s.error || rfRKtypes(s.entities)) + '');
          assert(!m.error && m.area > c[1] && m.area < c[1] * 1.001, 'area ' + m.area + ' ' + m.error);
          out.push(m.area.toFixed(4));
        });
      });
      return out.join(', ');
    });

    test('rfRK: two cuts that cross beside a third edge: the corner a boolean leaves as two vertices .00002 apart is one corner (it stayed .0025 open), and a chord it split off on top of the slot\'s round is no line of the sketch (the opening was .0001 open and left out)', function () {
      return [['ellipse(1.5711,2.2815,0.7406,0.2097,63.9488)', 'slot(1.3551,1.8010,1.7570,2.4635,0.3818)', '3 arc, 6 line, 2 pellipse'], ['circle(0.8848,0.6816,0.5573)', 'ellipse(0.9412,0.4798,0.8104,0.3650,30.8925)', '1 arc, 5 line, 2 pellipse']].map(function (c) {
        var r = rfRKbuild(RFRK_IN + RFRK_F + '.rect(0,0,4,3).end().extrude(0.25);\n' + c.slice(0, 2).map(function (x) { return RFRK_F + '.' + x + '.end().cut(1, { through: true });\n'; }).join('')), a = rfRKconv(r), m = rfRKmakes(a), face = r.mesh.faces[rfRKface(r.mesh, [0, 0, 1])].area;
        assert(rfRKtypes(a) === c[2] && rfRKgap(a) < 1e-6, rfRKtypes(a) + ', gap ' + rfRKgap(a));
        assert(!m.error && Math.abs(m.area - face) < 0.001 * face, 'area ' + m.area + ', the face ' + face + ' ' + m.error);
        return m.area.toFixed(4);
      }).join(', ');
    });
    // ---- review round 3 -----------------------------------------------------------------------------------------
    // the face z = .25 (every flat face that looks along +z) of the part a script makes, converted
    function rfRKslotPlate(x1, y1, x2, y2, w) { return RFRK_IN + RFRK_F + '.rect(0,0,4,3).end().extrude(0.25);\n' + RFRK_F + '.slot(' + [x1, y1, x2, y2, w].join(',') + ').end().cut(1, { through: true });'; }
    function rfRKarcsOk(a) { return rfRKof(a, 'arc').every(function (e) { return e.a0 >= 0 && e.a0 < 360 && e.a1 > e.a0 && e.a1 - e.a0 <= 360; }); }
    function rfRKsayArcs(a) { return rfRKof(a, 'arc').map(function (e) { return e.a0 + '..' + e.a1; }).join(' , '); }

    test('rfRK: a slot whose width is an odd number of 64ths (its side at y = 1.5703125, a 5 in the seventh decimal), 4.5 mm or 1/3 in, at 0 to 90 degrees: the face converts to 6 lines and 2 arcs of 180 degrees that extrude to the face, and the silhouette of a slot-shaped body to 2 lines and 2 arcs (a side rounded to 1e-6 missed its arc by a hair over 1e-6, the solve at the tangent point landed on a crossing .0004 along and wrote the arc\'s end whole turns away: arcs 90..1349.69, "Sketch profile crosses itself")', function () {
      var n = 0;
      [7 / 64, 9 / 64, 11 / 64, 13 / 64, 15 / 64, 17 / 64, 3 / 16, 4.5 / 25.4, 1 / 3].forEach(function (w) {
        [0, 7.5, 22.5, 45, 67.5, 90].forEach(function (deg) {
          var A = deg * Math.PI / 180, L = 0.75, x1 = 2 - L / 2 * Math.cos(A), y1 = 1.5 - L / 2 * Math.sin(A), x2 = 2 + L / 2 * Math.cos(A), y2 = 1.5 + L / 2 * Math.sin(A), what = 'slot ' + w.toFixed(6) + ' at ' + deg + ' deg: ';
          var r = rfRKbuild(rfRKslotPlate(x1, y1, x2, y2, w)), a = rfRKconv(r), m = rfRKmakes(a), face = r.mesh.faces[rfRKface(r.mesh, [0, 0, 1])].area;
          assert(rfRKtypes(a) === '2 arc, 6 line' && rfRKarcsOk(a), what + rfRKtypes(a) + ', arcs ' + rfRKsayArcs(a));
          rfRKof(a, 'arc').forEach(function (e) { near(e.a1 - e.a0, 180, 0.01, what + 'an end round of 180 degrees'); near(e.r, w / 2, 1e-6, what + 'its radius'); });
          assert(!m.error && Math.abs(m.area - (12 - L * w - Math.PI * w * w / 4)) < 1e-4 && Math.abs(m.area - face) < 1e-4 * face, what + 'extruded ' + m.area + ', the plate less the slot ' + (12 - L * w - Math.PI * w * w / 4) + ', the face ' + face + ' ' + (m.error || ''));
          if (deg === 0 || deg === 22.5 || deg === 67.5) {
            var b = rfRKbuild(RFRK_IN + RFRK_F + '.slot(' + [x1, y1, x2, y2, w].join(',') + ').end().extrude(0.25);'), s = K.silhouetteEntities(b.mesh, RFRK_FRONT0, { external: true, edges: b.edges }), ms = s.ok ? rfRKmakes(s.entities) : { error: s.error };
            assert(s.ok && rfRKtypes(s.entities) === '2 arc, 2 line' && rfRKarcsOk(s.entities) && !ms.error, what + 'silhouette ' + (s.ok ? rfRKtypes(s.entities) + ', arcs ' + rfRKsayArcs(s.entities) : '') + ' ' + (ms.error || ''));
            near(ms.area, L * w + Math.PI * w * w / 4, 1e-4, what + 'the silhouette extruded: the slot\'s own area');
          }
          n++;
        });
      });
      return n + ' slots';
    });

    test('rfRK: Kernel._.joinPair: a line that runs a hair (.00001) inside the arc it is tangent to ends at the arc\'s end and the arc stays as it is (their crossing is .0045 along the arc: taken, the arc lost a quarter of a degree for a gap of .00001); a line that really crosses still ends at the crossing, the arc\'s end angle staying within one turn of where it was', function () {
      var arc = { t: 'arc', cx: 0, cy: 0, r: 1, a0: 270, a1: 360 }, line = { t: 'line', x1: -2, y1: -0.99998, x2: 0, y2: -0.99999 };
      assert(K._.joinPair(line, 1, arc, 0) === true, 'joined');
      assert(arc.a0 === 270 && arc.a1 === 360, 'the arc is untouched: ' + JSON.stringify(arc));
      near(line.x2, 0, 1e-9, 'the line ends at the arc\'s end, x'); near(line.y2, -1, 1e-9, 'y');
      // a real corner: the line cuts the circle at 60 degrees to the tangent, the ends .0005 apart
      var a2 = { t: 'arc', cx: 0, cy: 0, r: 1, a0: 350, a1: 440 }, c = Math.cos(350 * Math.PI / 180), s = Math.sin(350 * Math.PI / 180), l2 = { t: 'line', x1: c * 0.9995 - 0.5, y1: s * 0.9995 - 0.8, x2: c * 0.9995, y2: s * 0.9995 };
      assert(K._.joinPair(l2, 1, a2, 0) === true, 'joined at the crossing');
      near(Math.hypot(l2.x2, l2.y2), 1, 1e-8, 'the line ends on the circle');
      near(Math.atan2(l2.y2, l2.x2) * 180 / Math.PI + 360, a2.a0, 1e-6, 'at the arc\'s new start');
      assert(a2.a0 >= 0 && a2.a0 < 360 && a2.a1 > a2.a0 && a2.a1 - a2.a0 < 91 && a2.a1 - a2.a0 > 89, 'its angles: ' + a2.a0 + '..' + a2.a1);
      // an end that comes back a turn away is written within a turn
      var a3 = { t: 'arc', cx: 0, cy: 0, r: 1, a0: 359.99, a1: 450 }, l3 = { t: 'line', x1: 1.0004, y1: -1, x2: 1.0004, y2: 0.0002 };
      assert(K._.joinPair(l3, 1, a3, 0) === true && a3.a0 >= 0 && a3.a0 < 360 && a3.a1 > a3.a0 && a3.a1 - a3.a0 <= 360, 'an arc that starts at 359.99: ' + a3.a0 + '..' + a3.a1);
      return arc.a0 + '..' + arc.a1 + ', ' + a2.a0.toFixed(4) + '..' + a2.a1 + ', ' + a3.a0.toFixed(4) + '..' + a3.a1;
    });

    // Offset Entities of a face as the command makes it: the face's edges come in as construction bases On Edge, then
    // SketchSolver.offsetSelection with Select chain on. -> { sk, added, base, state }
    function rfRKfaceOffset(sk, r, d, extra, edges) {
      var S0 = SketchSolver, base = [], geo = edges || rfRKconv(r);
      geo.forEach(function (g) { var o = JSON.parse(JSON.stringify(g)); o.construction = true; sk.entities.push(o); base.push(sk.entities.length - 1); assert(S0.addRelation(sk, 'onEdge', [String(sk.entities.length - 1)]).ok, 'On Edge'); });
      var opt = { d: d, chain: true, dims: true };
      Object.keys(extra || {}).forEach(function (k) { opt[k] = extra[k]; });
      var res = S0.offsetSelection(sk, base, opt);
      if (!res.ok) return { error: res.error };
      res.added.forEach(function (i) { delete sk.entities[i].construction; });
      return { added: res.added, base: base, copies: res.added.map(function (i) { return sk.entities[i]; }), state: S0.analyze(sk).status };
    }
    // the face's edges as the command takes them when one of them is elliptical or free-form (ui-sketch-tools.js
    // chordGeometry), but for collinear pieces, which that joins: a line a chord
    function rfRKchords(r) {
      var out = [];
      K.edgeEntities(rfRKfaceEdges(r, [0, 0, 1]), RFRK_FRONT, { mesh: r.mesh, allEdges: r.edges, pieces: true }).forEach(function (e) { out.push(JSON.parse(JSON.stringify(e))); });
      return out;
    }
    function rfRKcount(sk, type) { return (sk.rels || []).filter(function (q) { return q.type === type; }).length; }
    function rfRKloopsOf(ents) { return K.sketchProfile({ entities: JSON.parse(JSON.stringify(ents)) }); }
    var RFRK_CUT = '.end().cut(1, { through: true });\n';
    var RFRK_MIXED = {
      'ellipse cut': RFRK_IN + RFRK_F + '.ellipse(2,2,1,.6,0).end().extrude(0.25);\n' + rfRKbox(2.13, 0, 3, 4),
      'spline edge': RFRK_IN + RFRK_F + '.line(0,0,4,0).line(4,0,4,2).spline([[4,2],[3,2.6],[2,2.2],[1,2.7],[0,2]]).line(0,2,0,0).end().extrude(0.25);',
      'hole and slot': RFRK_IN + RFRK_F + '.rect(0,0,6,4).end().extrude(0.25);\n' + RFRK_F + '.ellipse(2,2,.8,.5,0)' + RFRK_CUT + RFRK_F + '.slot(2.5,2,4,2,.3)' + RFRK_CUT
    };

    test('rfRK: Offset Entities of the same face a second and a third time (a ring, a groove) is again one outline: the plate with a hole, a slot and a fillet gets 2 Offset relations and 3 dimensions each time, not one a line (the first offset\'s bases lie under the new ones, every corner held four ends and each edge was a chain of its own: 9 more Offset relations, 10 more dimensions, the corners open); a face with an elliptical or a spline edge, its edges as chords, gets one Offset relation and one dimension a loop each time (one a line); also with a centreline drawn to a corner of the outline and with a third line of the sketch at a corner of two entities picked by hand', function () {
      var S0 = SketchSolver, out = [], r = rfRKbuild(RFRK_PLATE), sk = { entities: [], rels: [] };
      [0.1, 0.2, 0.05].forEach(function (d, k) {
        var o = rfRKfaceOffset(sk, r, d), p = o.error ? null : rfRKloopsOf(o.copies);
        assert(!o.error && rfRKtypes(o.copies) === '3 arc, 1 circle, 6 line' && p.loops.length === 3 && !p.warnings.length, 'plate, offset ' + (k + 1) + ': ' + (o.error || rfRKtypes(o.copies) + ', ' + p.loops.length + ' loops ' + p.warnings.join(' ')));
        assert(rfRKcount(sk, 'offset') === 2 * (k + 1) && rfRKcount(sk, 'distance') === 3 * (k + 1) && o.state === 'full', 'plate, offset ' + (k + 1) + ': ' + rfRKcount(sk, 'offset') + ' Offset relations, ' + rfRKcount(sk, 'distance') + ' dimensions, ' + o.state);
        near(rfRKof(o.copies, 'arc').sort(function (a, b) { return b.r - a.r; })[0].r, 0.5 + d, 1e-9, 'the fillet at ' + d);
      });
      out.push('plate x3');
      Object.keys(RFRK_MIXED).forEach(function (name) {
        var r2 = rfRKbuild(RFRK_MIXED[name]), s2 = { entities: [], rels: [] }, areas = [];
        [0.05, name === 'hole and slot' ? 0.06 : 0.1, 0.03].forEach(function (d, k) {   // (at .1 the slot's end leaves the chords of the hole: refused, as before this round)
          var o = rfRKfaceOffset(s2, r2, d, null, rfRKchords(r2)), p = o.error ? null : rfRKloopsOf(o.copies), want = name === 'hole and slot' ? 2 : 1;
          assert(!o.error && p.loops.length === want && !p.warnings.length && rfRKgap(o.copies) < 1e-7, name + ', offset ' + (k + 1) + ' at ' + d + ': ' + (o.error || p.loops.length + ' loops ' + p.warnings.join(' ') + ', gap ' + rfRKgap(o.copies)));
          assert(rfRKcount(s2, 'offset') === want * (k + 1) && rfRKcount(s2, 'distance') === want * (k + 1) && o.state === 'full', name + ', offset ' + (k + 1) + ': ' + rfRKcount(s2, 'offset') + ' Offset relations, ' + rfRKcount(s2, 'distance') + ' dimensions, ' + o.state);
          areas.push(p.loops.map(function (l) { return Math.abs(K.signedArea(l.pts)); }).sort(function (a, b) { return a - b; })[0]);
        });
        assert(areas[1] > areas[0] && areas[0] > areas[2], name + ': the three outlines by size (.05, .1 or .06, .03) ' + areas);
        out.push(name + ' x3');
      });
      // a centreline (construction) and a real line to a corner of the outline; Select chain on
      [true, false].forEach(function (cons) {
        var q = [[0, 0], [4, 0], [4, 2], [0, 2]], s3 = { entities: q.map(function (a, k) { var b = q[(k + 1) % 4]; return { t: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1] }; }).concat([{ t: 'line', x1: 1, y1: 1, x2: 4, y2: 2 }]), rels: [] };
        if (cons) s3.entities[4].construction = true;
        var o3 = S0.offsetSelection(s3, [0, 1, 2, 3], { d: 0.1, chain: true, dims: true }), c3 = o3.ok ? o3.added.map(function (i) { return s3.entities[i]; }) : [];
        assert(o3.ok && c3.length === 4 && rfRKcount(s3, 'offset') === 1 && rfRKloopsOf(c3).loops.length === 1, 'a ' + (cons ? 'centreline' : 'line') + ' to a corner: ' + (o3.error || rfRKtypes(c3) + ', ' + rfRKcount(s3, 'offset') + ' Offset relations, ' + rfRKloopsOf(c3).loops.length + ' loops'));
      });
      var s4 = { entities: [{ t: 'line', x1: 0, y1: 0, x2: 2, y2: 0 }, { t: 'line', x1: 2, y1: 0, x2: 2, y2: 1 }, { t: 'line', x1: 2, y1: 0, x2: 3, y2: -1 }], rels: [] }, o4 = S0.offsetSelection(s4, [0, 1], { d: 0.1, chain: true, dims: true });
      assert(o4.ok && rfRKcount(s4, 'offset') === 1 && o4.added.length === 2, 'two lines picked at a corner a third line ends at are one chain: ' + (o4.error || rfRKcount(s4, 'offset') + ' Offset relations'));
      var c4 = o4.added.map(function (i) { return s4.entities[i]; });
      near(rfRKgap(c4.concat([{ t: 'line', x1: c4[0].x1, y1: c4[0].y1, x2: c4[1].x2, y2: c4[1].y2 }])), 0, 1e-9, 'their copies meet at the corner');
      // three selected entities at one corner: no chain goes through (as before)
      var s5 = JSON.parse(JSON.stringify({ entities: s4.entities.slice(0, 3), rels: [] })), o5 = S0.offsetSelection(s5, [0, 1, 2], { d: 0.1, chain: true, dims: true });
      assert(o5.ok && rfRKcount(s5, 'offset') === 3, 'a branch of three selected lines is three chains: ' + (o5.error || rfRKcount(s5, 'offset')));
      return out.join(', ');
    });

    test('rfRK: the offset of a face with an elliptical or a spline edge, its edges as chords, is one closed outline of lines a loop with one Offset relation and one dimension, Fully Defined; every loop is on one side at the distance, outward and Reverse; the outline offset again, out by .02 to .2 and in by .02 and .05, is one outline (outward was refused: "The offset distance is too large for the chain at Spline3"); two lines Coincident to the outline follow its dimension from .1 to .25 in one solve and the profile extrudes (left .15 behind: "Sketch has no closed profile."); script round trip', function () {
      var S0 = SketchSolver, out = [];
      function area(l) { return Math.abs(K.signedArea(l.pts)); }
      function sum(l) { return l.map(area).sort(function (x, y) { return x - y; }); }
      Object.keys(RFRK_MIXED).forEach(function (name) {
        var r = rfRKbuild(RFRK_MIXED[name]), geo = rfRKchords(r), B = rfRKloopsOf(geo).loops, n = B.length;
        assert(geo.length > 10 && geo.every(function (e) { return e.t === 'line' || (e.t === 'arc' && name === 'hole and slot'); }), name + ' as chords: ' + rfRKtypes(geo));
        [false, true].forEach(function (rev) {
          if (rev && name === 'ellipse cut') return;   // the ellipse's last chord is too short to be offset inward: refused, as before this round
          var sr = { entities: [], rels: [] }, o = rfRKfaceOffset(sr, r, 0.05, { reverse: rev }, geo), what = name + (rev ? ' reversed' : ''), L = o.error ? [] : rfRKloopsOf(o.copies).loops;
          assert(!o.error && o.copies.length === geo.length && L.length === n && rfRKgap(o.copies) < 1e-7 && o.state === 'full', what + ': ' + (o.error || rfRKtypes(o.copies) + ', ' + L.length + ' loops, ' + o.state));
          assert(rfRKcount(sr, 'offset') === n && rfRKcount(sr, 'distance') === n, what + ': ' + rfRKcount(sr, 'offset') + ' Offset relations, ' + rfRKcount(sr, 'distance') + ' dimensions');
          var A0 = sum(B), A1 = sum(L);
          A0.forEach(function (x, k) { assert(rev ? A1[k] < x : A1[k] > x, what + ': loop areas ' + A0 + ' -> ' + A1); });
          L.forEach(function (l) {
            var lo = Infinity;
            l.pts.forEach(function (p0, j) { var p1 = l.pts[(j + 1) % l.pts.length], p = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, 0]; B.forEach(function (b) { b.pts.forEach(function (q, k) { var t = b.pts[(k + 1) % b.pts.length]; lo = Math.min(lo, K.pointSegmentDistance(p, [q[0], q[1], 0], [t[0], t[1], 0])); }); }); });
            near(lo, 0.05, 2e-3, what + ': nearest point');
          });
          assert(!rfRKmakes(o.copies).error, what + ': ' + rfRKmakes(o.copies).error);
        });
        var sk = { entities: [], rels: [] }, of = rfRKfaceOffset(sk, r, n === 1 ? 0.1 : 0.05, null, geo), before = JSON.stringify(sk.entities), A = sum(rfRKloopsOf(of.copies).loops)[n - 1];
        assert(S0.solve(sk).ok && JSON.stringify(sk.entities) === before, name + ': a second solve changes nothing');
        if (n === 1) [0.02, 0.05, 0.1, 0.2].forEach(function (d) {
          [false, true].forEach(function (rev) {
            if (rev && d > 0.05) return;   // (in past the face's own outline: the short chord again)
            var k = JSON.parse(before), k2 = { entities: k, rels: JSON.parse(JSON.stringify(sk.rels)) }, o2 = S0.offsetSelection(k2, of.added, { d: d, chain: true, dims: true, reverse: rev });
            var L2 = o2.ok ? rfRKloopsOf(o2.added.map(function (i) { return k2.entities[i]; })).loops : [];
            assert(o2.ok && L2.length === 1 && (rev ? area(L2[0]) < A : area(L2[0]) > A) && S0.analyze(k2).status === 'full', name + ' offset again ' + (rev ? 'in ' : 'out ') + d + ': ' + (o2.error || L2.length + ' loops'));
          });
        });
        // one line of the outline taken out of the profile, two lines Coincident to its ends in its place: they follow
        var j = 0; of.copies.forEach(function (e, q) { if (e.t === 'line' && of.copies[j].t === 'line' && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) > Math.hypot(of.copies[j].x2 - of.copies[j].x1, of.copies[j].y2 - of.copies[j].y1)) j = q; });
        var ci = of.added[j], C = sk.entities[ci], N = sk.entities.length, M = [(C.x1 + C.x2) / 2, (C.y1 + C.y2) / 2];
        C.construction = true;
        sk.entities.push({ t: 'line', x1: C.x1, y1: C.y1, x2: M[0], y2: M[1] }, { t: 'line', x1: M[0], y1: M[1], x2: C.x2, y2: C.y2 });
        [[N + '.p1', ci + '.p1'], [N + '.p2', (N + 1) + '.p1'], [(N + 1) + '.p2', ci + '.p2'], [N + '.p2', String(ci)]].forEach(function (q) { var a = S0.addRelation(sk, 'coincident', q); assert(a.ok, name + ': Coincident ' + q + ' ' + a.error); });
        var lead = -1; sk.rels.forEach(function (q, i) { if (lead < 0 && q.type === 'distance') lead = i; });
        if (n === 1) {
          assert(S0.setRelValue(sk, lead, 0.25).ok, name + ': the dimension to .25');
          var prof = sk.entities.filter(function (e) { return !e.construction; }), mk = rfRKmakes(prof);
          assert(Math.hypot(sk.entities[N].x1 - C.x1, sk.entities[N].y1 - C.y1) < 1e-7 && Math.hypot(sk.entities[N + 1].x2 - C.x2, sk.entities[N + 1].y2 - C.y2) < 1e-7, name + ': the attached lines followed');
          assert(rfRKgap(prof) < 1e-7 && !mk.error && mk.area > A + 0.05, name + ' at .25: ' + (mk.error || 'area ' + A + ' -> ' + mk.area));
          out.push(name + ' ' + A.toFixed(4) + ' -> ' + mk.area.toFixed(4));
        }
        var m = K.newModel('rfRKm'); m.units = 'in';
        m.features.push({ id: 1, type: 'sketch', plane: 'Front', name: 'Sketch1', entities: JSON.parse(JSON.stringify(sk.entities)), rels: JSON.parse(JSON.stringify(sk.rels)) });
        var m2 = K.newModel('rfRKm2'); K.runScript(m2, K.generateScript(m));
        assert(rfRKcount(m2.features[0], 'offset') === n && rfRKcount(m2.features[0], 'distance') === n, name + ': the relations after the script round trip');
      });
      return out.join(', ');
    });

    test('rfRK: Offset Entities of picked sketch entities with a spline or a partial ellipse among them: each spline and partial ellipse is offset on its own, the lines and arcs beside it as their own chains with their Offset relation and dimension, no relation through the curve (as before this round)', function () {
      var S0 = SketchSolver, SP = { t: 'spline', pts: [[4, 2], [3, 2.6], [2, 2.2], [1, 2.7], [0, 2]] }, E = { t: 'pellipse', cx: 2, cy: 2, rx: 1, ry: 0.6, rot: 0, a0: 90, a1: 270 }, out = [];
      function L(a, b, c, d) { return { t: 'line', x1: a, y1: b, x2: c, y2: d }; }
      [['a spline', [SP], '1 spline', 0], ['an ellipse', [{ t: 'ellipse', cx: 0, cy: 0, rx: 2, ry: 1, rot: 0 }], '1 spline', 0], ['a partial ellipse and its chord', [E, L(2, 1.4, 2, 2.6)], '1 line, 1 spline', 1],
       ['line, spline, line', [L(4, 0, 4, 2), SP, L(0, 2, 0, 0)], '2 line, 1 spline', 2]].forEach(function (c) {
        var sk = { entities: JSON.parse(JSON.stringify(c[1])), rels: [] }, o = S0.offsetSelection(sk, c[1].map(function (e, i) { return i; }), { d: 0.1, chain: true, dims: true });
        assert(o.ok, c[0] + ': ' + o.error);
        var got = rfRKtypes(o.added.map(function (i) { return sk.entities[i]; })), d = rfRKcount(sk, 'distance');
        assert(got === c[2] && d === c[3] && !sk.rels.some(function (q) { return q.type === 'offset' && q.refs.some(function (i) { return /spline|ellipse/.test(sk.entities[parseInt(i, 10)].t); }); }), c[0] + ': ' + got + ', ' + d + ' dimensions ' + JSON.stringify(sk.rels));
        out.push(c[0] + ': ' + got);
      });
      return out.join(' | ');
    });

    test('rfRK: Offset Entities of a face with a slanted slot is lines and arcs at every angle of the slot, the round ends\' radius changed by the distance and the two copies meeting on the arc (a converted side and its round, rounded to 1e-6, are not tangent to 1e-6; taken for a corner their offsets do not cross: refused at 15, 45, 75 ... degrees with "The offset distance is too large for the chain at Arc5"); the offset is Fully Defined and a solve leaves it where it is', function () {
      var S0 = SketchSolver, n = 0;
      [0.25, 9 / 64, 0.05, 1 / 3].forEach(function (w) {
        for (var deg = 0; deg < 180; deg += 15) {
          var A = deg * Math.PI / 180, r = rfRKbuild(rfRKslotPlate(2, 1.5, (2 + 1.2 * Math.cos(A)).toFixed(6), (1.5 + 1.2 * Math.sin(A)).toFixed(6), w)), what = 'slot ' + w.toFixed(4) + ' at ' + deg + ' deg: ';
          var base = rfRKconv(r), pv = S0.offsetSelection({ entities: JSON.parse(JSON.stringify(base)), rels: [] }, base.map(function (e, i) { return i; }), { d: 0.02, chain: true, preview: true });
          assert(pv.ok && rfRKtypes(pv.entities) === '2 arc, 6 line' && rfRKgap(pv.entities) < 2e-6, what + (pv.error || rfRKtypes(pv.entities) + ', gap ' + rfRKgap(pv.entities)));
          rfRKof(pv.entities, 'arc').forEach(function (e) { near(e.r, rfRKof(base, 'arc')[0].r + 0.02, 1e-9, what + 'the round end\'s radius'); });
          assert(rfRKloopsOf(pv.entities).loops.length === 2, what + rfRKloopsOf(pv.entities).loops.length + ' loops');
          if (deg % 45 === 15) {
            var sk = { entities: [], rels: [] }, o = rfRKfaceOffset(sk, r, 0.02), was = JSON.stringify(sk.entities);
            assert(!o.error && o.state === 'full' && rfRKcount(sk, 'offset') === 2, what + (o.error || o.state + ', ' + rfRKcount(sk, 'offset') + ' Offset relations'));
            assert(S0.solve(sk).ok && JSON.stringify(sk.entities) === was, what + 'a solve changes nothing');
          }
          n++;
        }
      });
      return n + ' slots';
    });

    test('rfRK: small parts convert as large ones do: a plate 1 x .75 in with an ellipse .15 long over its edge and a hexagon (an edge .00014 long was left out: both its ends have one name in Kernel.bodyEdges\' .001 grid, so it was read as a closed chain of one chord, "Sketch has no closed profile."), an elliptical hole .15 long joined by a slot .04 wide (the round\'s last chords ended on a vertex of their own .00015 from the face\'s corner: the opening was left out) and two slots with a hole at the plate\'s corner (the flat face\'s first chord of the hole .00006 beside the wall\'s came in as a line next to the arc)', function () {
      var P = function (w, h, t) { return RFRK_IN + RFRK_F + '.rect(0,0,' + w + ',' + h + ').end().extrude(' + t + ');\n'; }, cut = function (s, d) { return RFRK_F + '.' + s + '.end().cut(' + d + ', { through: true });\n'; };
      return [
        ['ellipse over the edge and a hexagon', P(1, 0.75, 0.0625) + cut('ellipse(0.994236,0.464027,0.148599,0.068430,129.709461)', 0.25) + cut('polygon(0.779247,0.413958,0.174313,6,34.295658)', 0.25), '12 line, 2 pellipse'],
        ['elliptical hole and slot', P(0.4, 0.3, 0.0625) + cut('ellipse(0.15711,0.22815,0.07406,0.02097,63.9488)', 0.1) + cut('slot(0.13551,0.18010,0.17570,0.24635,0.03818)', 0.1), '3 arc, 6 line, 2 pellipse'],
        ['two slots and a hole at the corner', P(1, 0.75, 0.0625) + cut('slot(0.327525,0.641734,0.458246,0.441136,0.107513)', 0.25) + cut('slot(0.335334,0.603193,0.420818,0.463813,0.105812)', 0.25) + cut('circle(0.077640,0.012045,0.063189)', 0.25), null]
      ].map(function (c) {
        var r = rfRKbuild(c[1]), a = rfRKconv(r), m = rfRKmakes(a), face = r.mesh.faces[rfRKface(r.mesh, [0, 0, 1])].area;
        assert(!m.error && Math.abs(m.area - face) < 5e-4 * face && rfRKarcsOk(a) && (!c[2] || rfRKtypes(a) === c[2]), c[0] + ': ' + rfRKtypes(a) + ', extruded ' + m.area + ', the face ' + face + ' ' + (m.error || ''));
        return c[0] + ' ' + m.area.toFixed(5);
      }).join(', ');
    });
  })();
