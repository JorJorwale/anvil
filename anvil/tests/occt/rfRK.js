  // --- rfRK (local-2026-12-22a, lane sketch; kernel side tests/kernel/rfRK.js) ---
  // Model edges into a sketch as true curves with OpenCascade driving: its build of a plate (OcctKernel.toBuild: every
  // polygon carries its B-rep face id, a plane is one face of the mesh, a cylinder and the wall of an ellipse many
  // facets) says which edges are straight. Kernel.edgeEntities of the plate's top face: the fillet and the slot's ends
  // are arcs, the round hole a circle, the elliptical hole the sketch's own ellipse, the 16-sided hole 16 lines (not a
  // circle); Kernel.silhouetteEntities from above gives the same outline.
  var rkGon = function (n, cx, cy, r) { var o = []; for (var i = 0; i < n; i++) o.push([cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)]); return o; };
  var rkTypes = function (list) { var o = {}; list.forEach(function (e) { o[e.t] = (o[e.t] || 0) + 1; }); return Object.keys(o).sort().map(function (k) { return o[k] + ' ' + k; }).join(', '); };
  var rkName = 'rfRK: OpenCascade\'s build of a plate with a filleted corner, a round hole, a slot, an elliptical hole and a 16-sided hole: the top face converts to 3 arcs, 1 circle, the ellipse and 22 lines (the polygon stays 16 lines); the silhouette from above is the same outline; a boss and a disc across an edge give one arc each and a closed outline';
  try {
    var tRk = performance.now(), whyRk = [], mRk = K.newModel('rfRK');
    K.runScript(mRk, 'p.units("in");\np.sketch("Top").line(0, 0, 6, 0).line(6, 0, 6, -3.5).arc(5.5, -3.5, 0.5, 270, 360).line(5.5, -4, 0, -4).line(0, -4, 0, 0).circle(1.5, -2, 0.375).slot(3, -2, 4.5, -2, 0.5).ellipse(2.5, -3.2, 0.6, 0.25, 0).polyline(' + JSON.stringify(rkGon(16, 4.5, -0.8, 0.4)) + ', true).end().extrude(0.25);');
    var bRk = K.rebuild(mRk), meRk = K.meshFromBody(bRk.body), rRk = await occt(mRk, { noCache: true }), gotRk = '';
    if (!rRk.ok) whyRk.push('OpenCascade: ' + JSON.stringify(rRk.status));
    else {
      var oRk = OcctKernel.toBuild(rRk, bRk, meRk, null, CSG, K), m2Rk = K.meshFromBody(oRk.body), edRk = K.bodyEdges(m2Rk), fiRk = -1;
      m2Rk.faces.forEach(function (f, i) { if (f.normal[1] > 0.999999 && (fiRk < 0 || f.area > m2Rk.faces[fiRk].area)) fiRk = i; });
      if (!(m2Rk.faces[fiRk].polys[0].face != null)) whyRk.push('the polygons carry no B-rep face id');
      var topRk = { origin: [0, 0.25, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
      var enRk = K.edgeEntities(edRk.filter(function (e) { return e.faces.indexOf(fiRk) >= 0; }), topRk, { mesh: m2Rk, allEdges: edRk, sources: K.sketchSources(mRk, oRk) });
      gotRk = rkTypes(enRk);
      if (gotRk !== '3 arc, 1 circle, 1 ellipse, 22 line') whyRk.push('convert: ' + gotRk);
      var elRk = enRk.filter(function (e) { return e.t === 'ellipse'; })[0], ciRk = enRk.filter(function (e) { return e.t === 'circle'; })[0], arRk = enRk.filter(function (e) { return e.t === 'arc'; }).sort(function (a, b) { return b.r - a.r; });
      if (elRk && JSON.stringify(elRk) !== '{"t":"ellipse","cx":2.5,"cy":-3.2,"rx":0.6,"ry":0.25,"rot":0}') whyRk.push('ellipse: ' + JSON.stringify(elRk));
      if (ciRk && JSON.stringify(ciRk) !== '{"t":"circle","cx":1.5,"cy":-2,"r":0.375}') whyRk.push('circle: ' + JSON.stringify(ciRk));
      if (arRk.length === 3 && !(arRk[0].r === 0.5 && arRk[0].cx === 5.5 && arRk[0].cy === -3.5 && arRk[1].r === 0.25 && arRk[2].r === 0.25)) whyRk.push('arcs: ' + JSON.stringify(arRk));
      var siRk = K.silhouetteEntities(m2Rk, topRk, { edges: edRk, sources: K.sketchSources(mRk, oRk) });
      if (!siRk.ok || rkTypes(siRk.entities) !== '3 arc, 1 circle, 1 ellipse, 22 line') whyRk.push('silhouette: ' + (siRk.ok ? rkTypes(siRk.entities) : siRk.error));
      else gotRk += ' | silhouette ' + rkTypes(siRk.entities);
    }
    // round bodies across an edge: one arc each (three for the merged boss before), ending where the true curves cross
    var crRk = async function (script, want) {
      var m = K.newModel('rfRK2'); K.runScript(m, 'p.units("in");\n' + script);
      var b = K.rebuild(m), r = await occt(m, { noCache: true });
      if (!r.ok) { whyRk.push('OpenCascade: ' + JSON.stringify(r.status)); return; }
      var o = OcctKernel.toBuild(r, b, K.meshFromBody(b.body), null, CSG, K), a = K.silhouetteEntities(K.meshFromBody(o.body), { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, { external: true });
      var m3 = K.newModel('rfRK3'); m3.units = 'in';
      m3.features.push({ id: 's1', type: 'sketch', plane: 'Front', entities: JSON.parse(JSON.stringify(a.entities)) }, { id: 'e1', type: 'extrude', sketch: 's1', depth: 1, end: 'blind' });
      var er = K.rebuild(m3).errors.e1;
      if (rkTypes(a.entities) !== want || er) whyRk.push('crossing outline: ' + rkTypes(a.entities) + (er ? ', ' + er : ''));
    };
    await crRk('p.sketch("Front").rect(0,0,4,3).end().extrude(.25);\np.sketch("Front").circle(4.13,1.47,.7).end().extrude(1);', '1 arc, 5 line');
    await crRk('p.sketch("Front").circle(0,0,1).end().extrude(.25);\np.sketch("Front",2).circle(1.13,.2,.7).end().extrude(1,{merge:false});', '2 arc');
    row(whyRk.length ? 'bad' : 'ok', rkName, whyRk.join('\n') || gotRk, performance.now() - tRk);
    counts[whyRk.length ? 'fail' : 'pass']++;
  } catch (e) { row('bad', rkName, e.message); counts.fail++; }
  // --- end rfRK ---
