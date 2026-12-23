  // --- rfRJ (2026-12-22, lane flatstep; kernel side tests/kernel/rfRJ.js) ---
  // (1) The reported part with OpenCascade driving: a 6.614 x 5.259 plate, T .06, R .075, two holes, a 90 degree Edge
  // Flange and a 65 degree one on the far edge. The flat is laid from OpenCascade's solid with the flange records of
  // Anvil's own rebuild: those records were 3.937 in long for the second flange, so the flat's bend line was too, on a
  // solid whose bend is 6.614 long. Both bend lines 6.614, no warning. (2) OpenCascade's STEP of a small part, written
  // in inches, read by Anvil's reader into an inch and a millimetre document: closed, the same triangles, the same
  // volume within 1e-9 (positions were kept to 1e-9 of the document's unit: 25 times coarser in inches).
  // (3) review 1: parts with butt corners (separate Material Inside flanges on neighbouring edges), a flange narrower
  // than its edge and two flanges side by side on one edge, laid from OpenCascade's solid: no warning, every bend line
  // as long as its flange record (the flat said "the part's bend runs on" where the neighbour's bend or the plate
  // beside the bend was taken for this bend going on).
  var rjLen = function (b) { return Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]); };
  var rj161 = 'p.units("in");p.sheet(0.06,0.075,0.42);p.sketch("Top").rect(0,-5.259,6.614,5.259).end().baseFlange();p.sketch("Top").circle(5.489,-4.155,0.238).circle(1.058,-3.524,0.194).end().extrude(1,{cut:true,throughAll:true,both:true});' +
    'p.flange(1.429,[[3.307,0.06,0]],{angle:90,radius:0.075,position:"bendOutside"});p.flange(0.692,[[3.307,0.06,5.259]],{angle:65,radius:0.075,position:"bendOutside"});';
  var rjSmall = {
    'two holes + 90 and 65 flanges at a tenth': 'p.units("in");p.sheet(0.006,0.0075,0.42);p.sketch("Top").rect(0,-0.5259,0.6614,0.5259).end().baseFlange();p.sketch("Top").circle(0.5489,-0.4155,0.0238).circle(0.1058,-0.3524,0.0194).end().extrude(0.1,{cut:true,throughAll:true,both:true});' +
      'p.flange(0.1429,[[0.3307,0.006,0]],{angle:90,radius:0.0075,position:"bendOutside"});p.flange(0.0692,[[0.3307,0.006,0.5259]],{angle:65,radius:0.0075,position:"bendOutside"});'
  };
  var rjQuiet = {
    'the README tray (four Material Inside flanges, 16 ga R = T)': 'p.units("in");p.sheet(0.0598,0.0598,0.5);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();[[2,0.0598,0],[4,0.0598,1.5],[2,0.0598,3],[0,0.0598,1.5]].forEach(function (e) { p.flange(1,[e],{position:"inside",lengthRef:"outer"}); });',
    'two 45 degree Bend from Virtual Sharp flanges, R = 2 T': 'p.units("in");p.sheet(0.0598,0.1196,0.44);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();p.flange(0.8,[[2,0.0598,0]],{angle:45,position:"virtualSharp"});p.flange(0.8,[[0,0.0598,1.5]],{angle:45,position:"virtualSharp"});',
    'an L plate with a Material Inside flange up to its inside corner, 2 mm': 'p.units("mm");p.sheet(2,2,0.44);p.sketch("Top").polyline([[0,0],[100,0],[100,-80],[60,-80],[60,-50],[0,-50]],true).end().baseFlange();p.flange(20,[[30,2,50]],{position:"inside"});'
  };
  for (var rjCase of ['OpenCascade\'s build of the reported part'].concat(Object.keys(rjSmall), Object.keys(rjQuiet))) {
    var rjName = 'rfRJ: ' + (rjQuiet[rjCase] ? 'review 1: OpenCascade\'s build of ' + rjCase + ': no warning in the flat, every bend line as long as its bend' : rjSmall[rjCase] ? 'OpenCascade STEP in inches -> Anvil import, inch and millimetre documents: ' + rjCase + ': closed, the same triangles, the same volume within 1e-9' : rjCase + ': both bend lines 6.614 in long (the second was 3.937), no warning');
    try {
      var tRj = performance.now(), whyRj = [], mRj = K.newModel('rfRJ'), gotRj = '';
      K.runScript(mRj, rjQuiet[rjCase] || rjSmall[rjCase] || rj161);
      var bRj = K.rebuild(mRj), meRj = K.meshFromBody(bRj.body);
      if (Object.keys(bRj.errors).length) whyRj.push('rebuild: ' + JSON.stringify(bRj.errors));
      if (rjQuiet[rjCase]) {
        var qRj = await occt(mRj, { noCache: true });
        if (!qRj.ok) whyRj.push('OpenCascade: ' + JSON.stringify(qRj.status));
        else {
          var qbRj = OcctKernel.toBuild(qRj, bRj, meRj, null, CSG, K), qfRj = K.flatPattern(mRj, qbRj, K.meshFromBody(qbRj.body)), qnRj = 0;
          if (qfRj.warnings.length) whyRj.push(qfRj.warnings.join(' | '));
          Object.keys(bRj.flanges).forEach(function (id) {
            bRj.flanges[id].forEach(function (rec, j) {
              var bd = qfRj.bends.filter(function (x) { return x.id === id + ':' + j; })[0];
              if (!bd) whyRj.push('a flange has no bend line'); else if (Math.abs(rjLen(bd) - rec.len) > 1e-6 * (1 + rec.len)) whyRj.push('bend line ' + rjLen(bd) + ' for a bend ' + rec.len + ' long');
              qnRj++;
            });
          });
          gotRj = qnRj + ' bends, ' + qfRj.warnings.length + ' warnings';
        }
      } else if (!rjSmall[rjCase]) {
        var rRj = await occt(mRj, { noCache: true });
        if (!rRj.ok) whyRj.push('OpenCascade: ' + JSON.stringify(rRj.status));
        else {
          var oRj = OcctKernel.toBuild(rRj, bRj, meRj, null, CSG, K), flRj = K.flatPattern(mRj, oRj, K.meshFromBody(oRj.body));
          gotRj = flRj.bends.map(function (b) { return rjLen(b).toFixed(4); }).join(', ');
          if (flRj.bends.length !== 2 || flRj.bends.some(function (b) { return Math.abs(rjLen(b) - 6.614) > 1e-6; })) whyRj.push('bend lines ' + gotRj + ' (want 6.6140, 6.6140)');
          if (flRj.warnings.length) whyRj.push(flRj.warnings.join(' | '));
          if (Math.abs(flRj.size[0] - 6.614) > 1e-6) whyRj.push('blank ' + flRj.size[0] + ' wide');
        }
      } else {
        var sRj = await occt(mRj, { exports: true, noCache: true });
        if (!sRj.step) throw new Error('no STEP: ' + (sRj.exportError || 'solid not valid'));
        var uRj = {};
        ['in', 'mm'].forEach(function (u) {
          var imp = Exchange.importFile('rfRJ.step', sRj.step, { units: u }), pm = Exchange.newPartFromImport(imp), pb = K.rebuild(pm);
          uRj[u] = { open: imp.stats.openEdges, tris: imp.stats.triangles, vol: K.massProps(K.meshFromBody(pb.body)).volume };
        });
        var relRj = Math.abs(uRj.mm.vol / Math.pow(25.4, 3) - uRj['in'].vol) / uRj['in'].vol;
        if (uRj['in'].open || uRj.mm.open) whyRj.push('open edges: ' + uRj['in'].open + ' in inches, ' + uRj.mm.open + ' in millimetres');
        if (uRj['in'].tris !== uRj.mm.tris) whyRj.push(uRj['in'].tris + ' triangles in inches, ' + uRj.mm.tris + ' in millimetres');
        if (!(relRj <= 1e-9)) whyRj.push('volume ' + relRj.toExponential(2) + ' apart');
        gotRj = uRj.mm.tris + ' triangles, volumes ' + relRj.toExponential(1) + ' apart';
      }
      row(whyRj.length ? 'bad' : 'ok', rjName, whyRj.join('\n') || gotRj, performance.now() - tRj);
      counts[whyRj.length ? 'fail' : 'pass']++;
    } catch (e) { row('bad', rjName, e.message); counts.fail++; }
  }
  // (4) review 3 and 4: a bend whose last vertex the flange angle puts a hair off the sheet's face plane (cos A = R /
  // (R + T)) is built, recorded and flattened with the radius asked (two rounds drew it with another: the record and the
  // flat said R .0750045, the blank was 2e-6 in off). OpenCascade's solid, laid with Anvil's records: the bend in the
  // flat has the radius asked, the allowance is that radius's, the blank is base - setback + allowance + wall.
  var rjHair = [['in', 0.06, 0.075, 56.25, 'inside'], ['in', 0.06, 0.075, 56.25, 'bendOutside'], ['mm', 2, 2.5, 56.25, 'outside'], ['in', 0.06, 0.12, 48.19, 'virtualSharp']];
  for (var rjH of rjHair) {
    var rjHname = 'rfRJ: review 3 and 4: OpenCascade\'s build of a ' + rjH[3] + ' degree flange, T ' + rjH[1] + ', R ' + rjH[2] + ' ' + rjH[0] + ', ' + rjH[4] + ' (the bend\'s last vertex a hair off the sheet\'s face): the flat has the radius asked, its allowance, and the blank of the asked radius within 1e-9';
    try {
      var tH = performance.now(), whyH = [], kH = rjH[0] === 'mm' ? 25.4 : 1, TH = rjH[1], RH = rjH[2], AH = rjH[3] * Math.PI / 180, nH = function (x) { return +(+x).toPrecision(12); };
      var mH = K.newModel('rfRJ');
      K.runScript(mH, 'p.units("' + rjH[0] + '");p.sheet(' + TH + ',' + RH + ',0.44);p.sketch("Top").rect(0,' + nH(-3 * kH) + ',' + nH(5 * kH) + ',' + nH(3 * kH) + ').end().baseFlange();p.flange(' + nH(0.9 * kH) + ',[[' + nH(2.5 * kH) + ',' + TH + ',0]],{angle:' + rjH[3] + ',position:"' + rjH[4] + '"});');
      var bH = K.rebuild(mH), meH = K.meshFromBody(bH.body), rH = await occt(mH, { noCache: true }), gotH = '';
      if (Object.keys(bH.errors).length) whyH.push('rebuild: ' + JSON.stringify(bH.errors));
      if (!rH.ok) whyH.push('OpenCascade: ' + JSON.stringify(rH.status));
      else {
        var oH = OcctKernel.toBuild(rH, bH, meH, null, CSG, K), fH = K.flatPattern(mH, oH, K.meshFromBody(oH.body));
        var baH = AH * (RH + 0.44 * TH), shH = { bendOutside: 0, inside: ((RH + TH) - RH * Math.cos(AH)) / Math.sin(AH), outside: RH * Math.tan(AH / 2), virtualSharp: (RH + TH) * Math.tan(AH / 2) }[rjH[4]];
        var wantH = nH(3 * kH) - shH + baH + nH(0.9 * kH), dH = [fH.bbox.max[0] - fH.bbox.min[0], fH.bbox.max[1] - fH.bbox.min[1]], blH = Math.abs(dH[0] - wantH) < Math.abs(dH[1] - wantH) ? dH[0] : dH[1];
        if (fH.warnings.length) whyH.push(fH.warnings.join(' | '));
        if (fH.bends.length !== 1) whyH.push(fH.bends.length + ' bends');
        else {
          if (fH.bends[0].R !== RH) whyH.push('the flat\'s bend radius is ' + fH.bends[0].R + ', asked ' + RH);
          if (Math.abs(fH.bends[0].ba - baH) > 1e-12 * kH) whyH.push('bend allowance ' + fH.bends[0].ba + ', want ' + baH);
        }
        if (Math.abs(blH - wantH) > 1e-9 * kH) whyH.push('blank ' + blH + ', want ' + wantH);
        gotH = 'blank ' + blH.toFixed(7) + ', R ' + (fH.bends[0] && fH.bends[0].R);
      }
      row(whyH.length ? 'bad' : 'ok', rjHname, whyH.join('\n') || gotH, performance.now() - tH);
      counts[whyH.length ? 'fail' : 'pass']++;
    } catch (e) { row('bad', rjHname, e.message); counts.fail++; }
  }
  // (5) review 4: three parts the drawn radius had moved with OpenCascade's build too (a Miter Flange of two lines got
  // teeth 0.5 x 0.18 mm on its blank: 20 outline points for 16; a Corner Relief on two such flanges and a hole in the
  // wall of one sat up to 2.6e-4 mm from their place): the flat laid from OpenCascade's solid is the one the code before
  // this lane gave, numbers from main (outline points, bends, the blank's two sizes, the outlines' area, the bend
  // lines' length, every outline point and every bend line end as one sum each) and its volume.
  var rjMain = [
    ['a Miter Flange with a two-line profile on two edges, mm, T 2, R 2.5, 56.25 degrees', 25.4, 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.sketch("Right",0).line(0,2,8.46689035122,14.6715968915).line(8.46689035122,14.6715968915,21.1668903512,14.6715968915).end().miterFlange([[63.5,2,0],[127,2,38.1]],{});',
      [16, 4, 103.026123573449, 153.826123573449, 15547.9719894377, 416.331089096898, 2730.14936296219, 1130.33195541984], 31235.8358473847],
    ['a Rectangular Corner Relief on two 56.25 degree flanges, mm, T 2, R 2.5', 25.4, 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.flange(22.86,[[63.5,2,0],[127,2,38.1]],{"angle":56.25,"position":"inside"});p.cornerRelief([[127,2,0]],3.81,{reliefType:"rect"});',
      [16, 2, 98.6366498527371, 149.436649852737, 14426.6040600113, 195.22499246512, 2587.89893314202, 527.160730786056], 28899.3939141907],
    ['a hole in the wall of a 48.19 degree flange, in, T .06, R .12', 1, 'p.units("in");p.sheet(0.06,0.12,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(1.2,[[2.5,0.06,0]],{"angle":48.19,"position":"inside"});p.sketch("Front").circle(2.5,0.39541184541,0.12).end().cut(null,{through:true,both:true});',
      [79, 1, 4.18896917932725, 5, 20.8842335287667, 5, 380.960121338614, 9.09836357047153], 1.25395746773903]
  ];
  for (var rjM of rjMain) {
    var rjMname = 'rfRJ: review 4: OpenCascade\'s build of ' + rjM[0] + ' (the bend\'s last vertex a hair off the sheet\'s face): the flat and the volume are the ones the code before this lane gave, within 1e-9';
    try {
      var tM = performance.now(), whyM = [], kM = rjM[1], wM = rjM[3], mM = K.newModel('rfRJ'), gotM = '';
      K.runScript(mM, rjM[2]);
      var bM = K.rebuild(mM), meM = K.meshFromBody(bM.body), rM = await occt(mM, { noCache: true });
      if (Object.keys(bM.errors).length) whyM.push('rebuild: ' + JSON.stringify(bM.errors));
      if (!rM.ok) whyM.push('OpenCascade: ' + JSON.stringify(rM.status));
      else {
        var oM = OcctKernel.toBuild(rM, bM, meM, null, CSG, K), omM = K.meshFromBody(oM.body), fM = K.flatPattern(mM, oM, omM), mnM = fM.bbox.min, sM = [0, fM.bends.length, 0, 0, 0, 0, 0, 0];
        fM.loops.forEach(function (lp) { var L = lp.points || lp, a = 0; for (var i = 0; i < L.length; i++) { var p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; sM[6] += (p[0] - mnM[0]) + 0.7 * (p[1] - mnM[1]); sM[0]++; } sM[4] += a / 2; });
        fM.bends.forEach(function (b) { sM[5] += rjLen(b); sM[7] += (b.a[0] - mnM[0]) + 0.7 * (b.a[1] - mnM[1]) + (b.b[0] - mnM[0]) + 0.7 * (b.b[1] - mnM[1]); });
        var dM = [fM.bbox.max[0] - mnM[0], fM.bbox.max[1] - mnM[1]].sort(function (x, y) { return x - y; }); sM[2] = dM[0]; sM[3] = dM[1];
        var tolM = [0, 0, 1e-9 * kM, 1e-9 * kM, 2e-9 * kM * (wM[2] + wM[3]), 1e-9 * kM * (1 + wM[1]), 2e-9 * kM * wM[0], 4e-9 * kM * (1 + wM[1])], whatM = ['outline points', 'bends', 'blank', 'blank', 'area of the outlines', 'length of the bend lines', 'outline points (sum)', 'bend line ends (sum)'];
        sM.forEach(function (v, i) { if (!(Math.abs(v - wM[i]) <= tolM[i])) whyM.push(whatM[i] + ' ' + v + ', main ' + wM[i]); });
        var opM = K.meshQuality(omM).openEdges, volM = K.massProps(omM).volume;
        if (opM) whyM.push(opM + ' open edges');
        if (fM.warnings.length) whyM.push(fM.warnings.join(' | '));
        if (!(Math.abs(volM - rjM[4]) <= 1e-9 * rjM[4])) whyM.push('volume ' + volM + ', main ' + rjM[4]);
        gotM = sM[0] + ' outline points, ' + sM[1] + ' bends, blank ' + sM[2].toFixed(6) + ' x ' + sM[3].toFixed(6);
      }
      row(whyM.length ? 'bad' : 'ok', rjMname, whyM.join('\n') || gotM, performance.now() - tM);
      counts[whyM.length ? 'fail' : 'pass']++;
    } catch (e) { row('bad', rjMname, e.message); counts.fail++; }
  }
  // (6) review 5 and 6: a cut made after the bend, across it, the flat laid from OpenCascade's solid. Review 6 (the
  // head's decision): which outline the flat draws is chosen as on main (the tracked surface's; a rule that drew the
  // larger one cut a counterbore through at the counterbore's size), and the flat SAYS when the cut's openings on the
  // two surfaces of the bend and the hole drawn disagree; OpenCascade's solid goes through the same check. Each row:
  // the hole of the flat from OpenCascade's solid and from Anvil's own within its range, one warning of that kind on
  // each flat (none for a Normal Cut), and the two flats within `near` of each other where given.
  // [name, script, [lo, hi] OpenCascade's hole, [lo, hi] Anvil's own, near, warned]
  var rjAcross = [
    ['mm, T 2.5, R 3.125, a 135 degree flange, hole r 6 centred 2 mm inside the edge (1.7 mm2 of the bend\'s inside surface, 62 of its outside one): the small mark, as main draws it, and the warning with both openings',
      'p.units("mm");p.sheet(2.5,3.125,0.44);p.sketch("Top").rect(0,-80,120,80).end().baseFlange();p.flange(25,[[60,2.5,0]],{"angle":135,"position":"inside"});p.sketch("Top",2.5).circle(60,-2,6).end().cut(null,{through:true,both:true});', [1.4, 2], [0.3, 2.1], 0, true],
    ['mm, T 4, R 5, a 90 degree flange, hole r 4.5 centred 1 mm outside the edge (no hole in the flat of Anvil\'s own solid before review 5): one hole, warned',
      'p.units("mm");p.sheet(4,5,0.44);p.sketch("Top").rect(0,-80,120,80).end().baseFlange();p.flange(25,[[60,4,0]],{"angle":90,"position":"inside"});p.sketch("Top",4).circle(60,1,4.5).end().cut(null,{through:true,both:true});', [44.4, 45.8], [44.4, 45.8], 1, true],
    ['mm, T 3, R 3.75, a 135 degree flange, hole r 3 centred 6 mm inside the edge (no hole before review 5): one hole, warned',
      'p.units("mm");p.sheet(3,3.75,0.44);p.sketch("Top").rect(0,-80,120,80).end().baseFlange();p.flange(25,[[60,3,0]],{"angle":135,"position":"inside"});p.sketch("Top",3).circle(60,-6,3).end().cut(null,{through:true,both:true});', [42.5, 43.8], [42.5, 43.8], 1, true],
    ['in, T .125, R .25, a 90 degree flange, a .125 through hole with a .300 counterbore from the outside on the bend: the through hole (.018 in2; was the counterbore\'s outline, .061), warned',
      'p.units("in");p.sheet(0.125,0.25,0.44);p.sketch("Top").rect(0,-3,3,3).end().baseFlange();p.flange(1.5,[[1.5,0.125,0]],{angle:90,position:"bendOutside"});p.sketch("Top",0.1).circle(1.5,0.13125,0.15).end().cut(0.4,{reverse:true});p.sketch("Top",0.125).circle(1.5,0.13125,0.0625).end().cut(null,{through:true,both:true});', [0.0176, 0.0186], [0.0178, 0.0183], 0.0006, true]
  ];
  for (var rjA of rjAcross) {
    var rjAname = 'rfRJ: review 6: a cut across a bend, the flat laid from OpenCascade\'s solid and from Anvil\'s own: ' + rjA[0];
    try {
      var tA = performance.now(), whyA = [], mA = K.newModel('rfRJ'), gotA = '';
      K.runScript(mA, rjA[1]);
      var bA = K.rebuild(mA), meA = K.meshFromBody(bA.body), rA = await occt(mA, { noCache: true });
      var arA = function (L) { var a = 0; for (var i = 0; i < L.length; i++) { var p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); };
      var holesA = function (f) { return f.loops.slice(1).map(function (L) { return arA(L.points || L); }); };
      var cutA = function (f) { return f.warnings.filter(function (w) { return /cuts? cross(es)? .*at an angle to the sheet or only part of the way through it/.test(w); }); };
      if (Object.keys(bA.errors).length) whyA.push('rebuild: ' + JSON.stringify(bA.errors));
      if (!rA.ok) whyA.push('OpenCascade: ' + JSON.stringify(rA.status));
      else {
        var oA = OcctKernel.toBuild(rA, bA, meA, null, CSG, K), fO = K.flatPattern(mA, oA, K.meshFromBody(oA.body)), fK = K.flatPattern(mA, bA, meA), hO = holesA(fO), hK = holesA(fK);
        [[fO, 'OpenCascade\'s solid'], [fK, 'Anvil\'s own solid']].forEach(function (x) {
          var cw = cutA(x[0]);
          if (cw.length !== (rjA[5] ? 1 : 0) || x[0].warnings.length !== cw.length) whyA.push(x[1] + ': ' + (x[0].warnings.join(' | ') || 'no warning'));
          else if (cw.length && !/the bend of Edge-Flange1 .* on the outside of the bend and .* on the inside\. On the bend, the flat pattern shows /.test(cw[0])) whyA.push(x[1] + ': ' + cw[0]);
        });
        if (hO.length !== 1 || !(hO[0] > rjA[2][0] && hO[0] < rjA[2][1])) whyA.push('OpenCascade\'s solid: holes ' + JSON.stringify(hO) + ', expected one of ' + rjA[2].join(' to '));
        if (hK.length !== 1 || !(hK[0] > rjA[3][0] && hK[0] < rjA[3][1])) whyA.push('Anvil\'s own solid: holes ' + JSON.stringify(hK) + ', expected one of ' + rjA[3].join(' to '));
        if (rjA[4] && hO.length === 1 && hK.length === 1 && !(Math.abs(hO[0] - hK[0]) < rjA[4])) whyA.push('the two flats differ: ' + hO[0] + ' and ' + hK[0]);
        gotA = 'hole ' + (hO[0] || 0).toFixed(4) + ' from OpenCascade\'s solid, ' + (hK[0] || 0).toFixed(4) + ' from Anvil\'s own; ' + (cutA(fO)[0] || 'nothing said').replace(/^.*through it[:;] /, '').replace(/; check.*$/, '');
      }
      row(whyA.length ? 'bad' : 'ok', rjAname, whyA.join('\n') || gotA, performance.now() - tA);
      counts[whyA.length ? 'fail' : 'pass']++;
    } catch (e) { row('bad', rjAname, e.message); counts.fail++; }
  }
  // --- end rfRJ ---
