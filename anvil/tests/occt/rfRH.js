  // --- rfRH (2026-12-16, head; kernel side tests/kernel/rfRH.js; the wide matrix is headless/step-corner-test.js) ---
  // The real corners of a flat with OpenCascade: a hole with 16 flat walls is 16 planar B-rep faces, a round hole one
  // cylinder face. (1) OpenCascade's own build of the plate (OcctKernel.toBuild: polygon.face ids): the flat DXF has
  // the polygon as 16 LINE and the round hole as a CIRCLE. (2) OpenCascade's STEP of it, as another CAD kernel writes
  // it (planes and cylinders, and NURBS-converted: every face a B-spline surface), read by Anvil's reader (the
  // import's `planes`), Insert Bends, Anvil's own kernel: the same entities.
  var rhGon = function (n, cx, cy, r) { var o = []; for (var i = 0; i < n; i++) o.push([cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)]); return o; };
  var rhCount = function (dxf) {
    var L = dxf.split(/\r?\n/), out = {}, inEnt = false, type = null;
    for (var i = 0; i + 1 < L.length; i += 2) {
      var c = L[i].trim(), v = L[i + 1].trim();
      if (c === '2' && v === 'ENTITIES') inEnt = true;
      if (c === '0') { type = inEnt && (v === 'LINE' || v === 'ARC' || v === 'CIRCLE') ? v : null; if (v === 'ENDSEC') inEnt = false; }
      else if (c === '8' && type) { out[type + '@' + v] = (out[type + '@' + v] || 0) + 1; type = null; }
    }
    return Object.keys(out).sort().map(function (k) { return out[k] + ' ' + k; }).join(', ');
  };
  var rhScript = 'p.units("mm"); p.sketch("Top").rect(0, -40, 60, 40).polyline(' + JSON.stringify(rhGon(16, 30, -20, 7)) + ', true).circle(12, -10, 4).slot(40, -32, 50, -32, 6).end().baseFlange(2);';
  var rhWant = '2 ARC@HOLES, 1 CIRCLE@HOLES, 18 LINE@HOLES, 4 LINE@OUTLINE', rhOpts = { version: 'R2000', style: 'entities', bendLines: false, notes: false };
  for (var rhCase of ['OpenCascade\'s build', 'OpenCascade STEP -> Anvil import -> Insert Bends', 'OpenCascade STEP (NURBS) -> Anvil import -> Insert Bends']) {
    var rhName = 'rfRH: ' + rhCase + ': a plate with a 16-sided polyline hole, a round hole and a slot: the flat DXF has 16 LINE for the polygon, 1 CIRCLE, the slot\'s 2 ARC + 2 LINE';
    try {
      var tRh = performance.now(), whyRh = [], mRh = K.newModel('rfRH');
      K.runScript(mRh, rhScript);
      var bRh = K.rebuild(mRh), meRh = K.meshFromBody(bRh.body), gotRh = '';
      if (rhCase === 'OpenCascade\'s build') {
        var rRh = await occt(mRh, { noCache: true });
        if (!rRh.ok) whyRh.push('OpenCascade: ' + JSON.stringify(rRh.status));
        else {
          var oRh = OcctKernel.toBuild(rRh, bRh, meRh, null, CSG, K), flRh = K.flatPattern(mRh, oRh, K.meshFromBody(oRh.body));
          gotRh = rhCount(K.exportDXFFlat(flRh, 'mm', rhOpts));
          if (flRh.corners.length !== 20) whyRh.push(flRh.corners.length + ' corners, want 20');
        }
      } else {
        var m2Rh = JSON.parse(JSON.stringify(mRh)); if (/NURBS/.test(rhCase)) m2Rh.stepNurbs = true;
        var sRh = await occt(m2Rh, { exports: true, noCache: true });
        if (!sRh.step) throw new Error('no STEP: ' + (sRh.exportError || 'solid not valid'));
        var iRh = Exchange.importFile('customer.step', sRh.step, { units: 'mm' });
        if (!Array.isArray(iRh.solids[0].planes)) whyRh.push('the import has no planes');
        var pRh = Exchange.newPartFromImport(iRh);
        new K.Builder(pRh).insertBends([5, 2, 5], { kFactor: 0.5, thickness: 2 });
        var b2Rh = K.rebuild(pRh);
        if (Object.keys(b2Rh.errors).length) whyRh.push('Insert Bends: ' + JSON.stringify(b2Rh.errors));
        else gotRh = rhCount(K.exportDXFFlat(K.flatPattern(pRh, b2Rh, K.meshFromBody(b2Rh.body)), 'mm', rhOpts));
      }
      if (!whyRh.length && gotRh !== rhWant) whyRh.push(gotRh + ' (want ' + rhWant + ')');
      row(whyRh.length ? 'bad' : 'ok', rhName, whyRh.join('\n') || gotRh, performance.now() - tRh);
      counts[whyRh.length ? 'fail' : 'pass']++;
    } catch (e) { row('bad', rhName, e.message); counts.fail++; }
  }
  // --- end rfRH ---
