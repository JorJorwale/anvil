  // --- rfRJ (2026-12-22, lane flatstep; found by another agent's batch trials) ---
  // (1) A second full-edge Edge Flange got a bend line 3.937 in long on a 6.614 in edge, no warning: with R .075 and
  // T .06 (R / (R + T) = cos 56.25 degrees) a chord vertex of the first bend's outer surface lay 2e-6 off the sheet's
  // own face plane, inside the boolean's heal band; the union moved the sheet's corners 6.9e-7, the mesher then split
  // the top face into the pieces that share whole edges, and the next flange was built on one piece of its edge (the
  // flat pattern also unfolded one piece of the base). Four layers, each shown alone through K.smWhole: the cause
  // (flangeProfile), whole faces, whole edges, the pick against the sheet's corner; and the flat says when a bend is
  // missing, short, or built on a piece of its edge.
  // (2) The same solid read from an inch STEP into a millimetre document came in with 4 open edges: the reader's
  // lengths were 1e-6 of the document's unit. (3) Kernel.sheetThicknessAt read 0.05979362 for 16 ga from the back of
  // such a part: a fanned sliver's tilted plane taken for the back face.
  // Review 4 (the head's decision): a bend is ALWAYS built, recorded and flattened with the radius asked. Three rounds
  // drew a bend with a radius a hair off where the flange ANGLE itself puts the bend's last vertex a hair off the
  // sheet's face (56.25 degrees at R = 1.25 T, 53.13 at 1.5 T, 48.19 at 2 T, 36.87 at 4 T, 70.53 at 0.5 T, beside 60
  // at R = T): it reached the blank, a two-line Miter Flange's corner, a Jog's length, Corner Relief, holes in the
  // wall, and a second try made rebuilds of perforated panels 4 to 240 times slower. All of it is gone. At such an
  // angle the solid may come out open, as before this lane; the flat is right all the same (the readers), and it says
  // when the solid is open.
  (function () {
    group('rfRJ: a flange is as long as its edge, the flat says when a bend line is short, an inch STEP reads the same in millimetres');
    var RJ_W = 6.614, RJ_D = 5.259;
    // edges of the W x D plate: 0 front (z = 0), 1 back (z = D), 2 left (x = 0), 3 right (x = W)
    function rfRJedge(i, T) { return [{ at: [RJ_W / 2, T, 0], len: RJ_W }, { at: [RJ_W / 2, T, RJ_D], len: RJ_W }, { at: [0, T, RJ_D / 2], len: RJ_D }, { at: [RJ_W, T, RJ_D / 2], len: RJ_D }][i]; }
    var RJ_HOLES = { none: '', near: '.circle(5.489,-4.155,0.238).circle(1.058,-3.524,0.194)', far: '.circle(3.3,-2.6,0.2)' };
    function rfRJplate(T, R, holes, order, angles) {
      var s = 'p.units("in");p.sheet(' + T + ',' + R + ',0.42);p.sketch("Top").rect(0,-' + RJ_D + ',' + RJ_W + ',' + RJ_D + ').end().baseFlange();';
      if (RJ_HOLES[holes]) s += 'p.sketch("Top")' + RJ_HOLES[holes] + '.end().extrude(1,{cut:true,throughAll:true,both:true});';
      order.forEach(function (e, k) { s += 'p.flange(' + (0.6 + 0.2 * k).toFixed(3) + ',[[' + rfRJedge(e, T).at + ']],{angle:' + angles[k] + ',radius:' + R + ',position:"bendOutside"});'; });
      return s;
    }
    var RJ_161 = 'p.units("in");p.sheet(0.06,0.075,0.42);p.sketch("Top").rect(0,-5.259,6.614,5.259).end().baseFlange();p.sketch("Top").circle(5.489,-4.155,0.238).circle(1.058,-3.524,0.194).end().extrude(1,{cut:true,throughAll:true,both:true});' +
      'p.flange(1.429,[[3.307,0.06,0]],{angle:90,radius:0.075,position:"bendOutside"});p.flange(0.692,[[3.307,0.06,5.259]],{angle:65,radius:0.075,position:"bendOutside"});';
    function rfRJbuild(script) {
      var m = K.newModel('rfRJ'); K.runScript(m, script);
      var b = K.rebuild(m), mesh = K.meshFromBody(b.body);
      return { model: m, build: b, mesh: mesh };
    }
    function rfRJlen(bd) { return Math.hypot(bd.b[0] - bd.a[0], bd.b[1] - bd.a[1]); }
    // run fn with some of the lane's layers switched off (K.smWhole), and put them back
    function rfRJwith(off, fn) {
      var sw = K.smWhole || {}, keep = {};
      Object.keys(sw).forEach(function (k) { keep[k] = sw[k]; });
      off.forEach(function (k) { sw[k] = false; });
      try { return fn(); } finally { Object.keys(keep).forEach(function (k) { sw[k] = keep[k]; }); }
    }
    // every flange record as long as its edge, every bend in the flat with a line that long, the solid closed
    function rfRJcheck(r, order, T, label, hair) {
      noErrors({ errors: r.build.errors });
      var fl = K.flatPattern(r.model, r.build, r.mesh), ids = Object.keys(r.build.flanges).map(Number).sort(function (a, b) { return a - b; });
      assert(ids.length === order.length, label + ': ' + ids.length + ' flange features');
      ids.forEach(function (id, k) {
        var want = rfRJedge(order[k], T).len, rec = r.build.flanges[id][0];
        near(rec.len, want, 1e-9, label + ': flange ' + (k + 1) + ' length');
        var bd = fl.bends.filter(function (x) { return x.id === id + ':0'; })[0];
        assert(bd, label + ': flange ' + (k + 1) + ' has no bend line in the flat');
        near(rfRJlen(bd), want, 1e-9, label + ': bend line ' + (k + 1));
      });
      if (hair) { rfRJsaid({ mesh: r.mesh, flat: fl }, label); return fl; }
      assert(!fl.warnings.length, label + ': ' + fl.warnings.join(' | '));
      assert(K.meshQuality(r.mesh).openEdges === 0, label + ': ' + K.meshQuality(r.mesh).openEdges + ' open edges');
      return fl;
    }
    // review 4: a part with a bend that ends a hair off the sheet's face may be open. Its flat says "the solid is not
    // closed" exactly when K.meshQuality counts an open edge, with that count (K.smHair.openEdges: the same count,
    // made for the flat), and has nothing else to say. -> the open edges
    function rfRJsaid(r, label) {
      var q = K.meshQuality(r.mesh).openEdges, mine = K.smHair.openEdges(r.mesh);
      assert(mine === q, label + ': K.smHair.openEdges counts ' + mine + ', K.meshQuality ' + q);
      var w = r.flat.warnings.filter(function (x) { return /solid is not closed/.test(x); }), rest = r.flat.warnings.filter(function (x) { return !/solid is not closed|is applied unchanged/.test(x); });
      assert(w.length === (q ? 1 : 0), label + ': ' + q + ' open edges, and the flat says ' + (w.length ? '"' + w[0] + '"' : 'nothing'));
      if (q) assert(w[0].indexOf('(' + q + ' open edge') > 0, label + ': ' + q + ' open edges, said as: ' + w[0]);
      assert(!rest.length, label + ': ' + rest.join(' | '));
      return q;
    }

    test('rfRJ: the reported part: a 6.614 x 5.259 plate, T .06, R .075, two holes, a 90 degree flange, then a 65 degree flange on the far edge: both bends and both bend lines 6.614 long, no warning, the solid closed (was 3.937 for the second)', function () {
      var r = rfRJbuild(RJ_161), fl = rfRJcheck(r, [0, 1], 0.06, '161');
      near(fl.size[0], RJ_W, 1e-9, 'blank width');
      return fl.bends.map(function (b) { return rfRJlen(b).toFixed(3); }).join(', ');
    });

    test('rfRJ: the cause: the flange section of R .075, T .06 at 90 degrees has no vertex a hair off the sheet\'s face plane (it was 1.98e-6 under it) and every vertex on its even angle, inner and outer (9 equal chords, K.bendSegs); a section that had none (16 ga, R = T) is unchanged', function () {
      var T = 0.06, R = 0.075, loop = K.flangeProfile(Math.PI / 2, R, T, 1, T), offPlane = [];
      loop.forEach(function (p) { if (p[0] > 1e-9 && Math.abs(p[1]) > 1e-12 && Math.abs(p[1]) < 1e-4) offPlane.push(p[1]); });
      assert(!offPlane.length, 'vertices just off the plane u = 0: ' + offPlane.join(', '));
      var N = K.bendSegs(Math.PI / 2, R, T);
      assert(N === 9 && K.bendSegs(Math.PI / 2, 0.06, 0.06) === 8 && K.bendSegs(Math.PI / 2, 0.076, 0.06) === 8, 'chords: ' + N);
      for (var v = 0; v <= N; v++) [R, R + T].forEach(function (r) {
        var a = Math.PI / 2 * v / N, q = [r * Math.sin(a), R - r * Math.cos(a)];
        assert(loop.some(function (p) { return Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-12; }), 'no vertex at ' + v + ' of ' + N + ', radius ' + r);
      });
      var T2 = 0.0598, l2 = K.flangeProfile(Math.PI / 2, T2, T2, 1, T2), exact = true;
      for (var s = 0; s <= 8; s++) { var th = Math.PI / 2 * s / 8, want = [2 * T2 * Math.sin(th), T2 - 2 * T2 * Math.cos(th)]; if (!l2.some(function (p) { return p[0] === want[0] && p[1] === want[1]; })) exact = false; }
      assert(exact, 'the 16 ga section moved');
      // a roll of 300 degrees at R = T comes back to the sheet's plane at its own end (cos 300 = cos 60): the end stays
      var roll = K.flangeProfile(300 * Math.PI / 180, T2, T2, 0, 0), endO = [2 * T2 * Math.sin(300 * Math.PI / 180), T2 - 2 * T2 * Math.cos(300 * Math.PI / 180)];
      assert(roll.some(function (p) { return p[0] === endO[0] && p[1] === endO[1]; }), 'the roll\'s outer end moved');
      return 'even chords, 16 ga and the 300 degree roll bit for bit';
    });

    test('rfRJ: the same hair at other angles: for first flanges of 45 to 150 degrees, the radius that puts an outer chord vertex 1.2e-6 under the sheet\'s face plane, exactly on it, and 1.2e-6 over: every solid closed, the next two flanges whole (was 17 or 18 open edges at 45, 60 and 75 degrees). The bend\'s LAST vertex (R / (R + T) = cos A) cannot go to another chord: such a part may be open (review 4: its radius is the one asked, K.smWhole has no second try), its next two flanges and its flat are whole all the same, and the flat says when the solid is open', function () {
      var T = 0.06, n = 0, lastOpen = 0, lastN = 0;
      assert(K.smWhole.retry === undefined && !K.recRn, 'the second try or the drawn radius is back');
      [45, 60, 75, 90, 120, 150].forEach(function (A) {
        var segs = Math.max(4, Math.round(8 * A / 90));
        for (var s = 1; s <= segs; s++) {
          var th = A * s / segs * Math.PI / 180, c = Math.cos(th), R0 = T * c / (1 - c);
          if (!(th < Math.PI / 2 - 0.05) || R0 < 0.3 * T || R0 > 6 * T || (s !== segs && s % 2)) continue;
          [-2e-5 * T, 0, 2e-5 * T].forEach(function (dR) {
            var R = R0 + dR, label = 'A ' + A + ' vertex ' + s + ' of ' + segs + ' dR ' + dR.toExponential(1);
            var r = rfRJbuild('p.units("in");p.sheet(' + T + ',' + R + ',0.42);p.sketch("Top").rect(0,-' + RJ_D + ',' + RJ_W + ',' + RJ_D + ').end().baseFlange();p.sketch("Top").circle(5.489,-4.155,0.238).end().extrude(1,{cut:true,throughAll:true,both:true});' +
              'p.flange(1.2,[[' + rfRJedge(0, T).at + ']],{angle:' + A + ',radius:' + R + ',position:"bendOutside"});p.flange(0.9,[[' + rfRJedge(1, T).at + ']],{angle:90,radius:' + R + ',position:"bendOutside"});p.flange(0.7,[[' + rfRJedge(2, T).at + ']],{angle:60,radius:' + R + ',position:"bendOutside"});');
            var hairEnd = s === segs && dR !== 0;
            rfRJcheck(r, [0, 1, 2], T, label, hairEnd);
            if (hairEnd) { lastN++; if (K.meshQuality(r.mesh).openEdges) lastOpen++; r.build.flanges[Object.keys(r.build.flanges)[0]].forEach(function (rec) { assert(rec.R === R && rec.Rn === undefined, label + ': the bend is recorded with R ' + rec.R); }); }
            n++;
          });
        }
      });
      assert(n >= 30 && lastN >= 4, n + ' cases, ' + lastN + ' with the last vertex a hair off');
      return n + ' plates; of the ' + lastN + ' whose last vertex is a hair off, ' + lastOpen + ' open and said so';
    });

    test('rfRJ: a sweep: one to four full-edge flanges in different orders, angles 30 to 150, holes near, far and none, T .06 / R .075 and 12 ga / R = T: every bend as long as its edge, every bend line as long as its bend, no warning, every solid closed', function () {
      var orders = [[0], [1, 0], [2, 0], [0, 1], [2, 0, 3], [0, 1, 2], [3, 2, 1], [2, 1, 3], [0, 1, 2, 3], [3, 2, 1, 0], [2, 1, 0, 3], [1, 3, 0, 2]], n = 0;
      [[0.06, 0.075], [0.1046, 0.1046]].forEach(function (tr) {
        ['none', 'near', 'far'].forEach(function (holes) {
          [30, 65, 90, 120, 150].forEach(function (A, ai) {
            orders.forEach(function (ord, oi) {
              if ((oi + ai + (holes === 'far' ? 1 : 0)) % (tr[0] === 0.06 ? 2 : 4)) return;   // a spread of the cases, not all 360
              var angles = ord.map(function (e, k) { return k === 0 ? 90 : A; });
              rfRJcheck(rfRJbuild(rfRJplate(tr[0], tr[1], holes, ord, angles)), ord, tr[0], 'T ' + tr[0] + ' holes ' + holes + ' angle ' + A + ' order ' + ord.join(''));
              n++;
            });
          });
        });
      });
      assert(n >= 100, n + ' cases');
      return n + ' plates';
    });

    test('rfRJ: the readers alone (the cause left in: K.smWhole.profile off): the sheet\'s top face, split by a healed corner, is one face again (K.wholeFaces), its edge one edge, and the next flange and the flat are whole: plain plate with flanges on two sides at 30 degrees, and the reported part', function () {
      return rfRJwith(['profile'], function () {
        var T = 0.06, one = rfRJbuild(rfRJplate(T, 0.075, 'none', [2], [90])), top = function (mesh) { return mesh.faces.filter(function (f) { return f.normal[1] > 0.999999 && Math.abs(f.w - T) < 1e-4; }); };
        var raw = top(one.mesh), whole = top(K.wholeFaces(one.mesh));
        assert(raw.length > 1, 'the mesher gives the top face in ' + raw.length + ' piece (the healed corner is gone: this test shows nothing)');
        assert(whole.length === 1, 'whole faces: ' + whole.length);
        near(whole[0].area, RJ_W * RJ_D, 1e-6, 'the top face\'s area');
        assert(K.wholeFaces(K.meshFromBody(rfRJbuild('p.units("in");p.box(4,3,2);').build.body)) !== null, 'a clean body');
        var clean = K.meshFromBody(rfRJbuild(rfRJplate(0.1046, 0.1046, 'near', [0], [90])).build.body);
        assert(K.wholeFaces(clean) === clean, 'a clean mesh comes back as it is');
        // two flanges: the flat held half the base and one bend
        var two = rfRJbuild(rfRJplate(T, 0.075, 'none', [2, 0], [90, 30])), fl = K.flatPattern(two.model, two.build, two.mesh);
        assert(fl.bends.length === 2, fl.bends.length + ' bends in the flat');
        near(Math.abs(K.signedArea(fl.loops[0])), RJ_W * RJ_D + RJ_D * (fl.bends[0].ba + 0.6) + RJ_W * (fl.bends[1].ba + 0.8), 1e-6, 'blank area');
        var r = rfRJbuild(RJ_161), ids = Object.keys(r.build.flanges).map(Number).sort(function (a, b) { return a - b; });
        near(r.build.flanges[ids[1]][0].len, RJ_W, 1e-9, 'the second flange of the reported part');
        var f2 = K.flatPattern(r.model, r.build, r.mesh);
        near(rfRJlen(f2.bends[1]), RJ_W, 1e-9, 'its bend line');
        return raw.length + ' pieces -> 1 face; flanges whole';
      });
    });

    test('rfRJ: the corner check alone (profile, faces and edges off): the pick is a 3.937 in piece of the 6.614 in corner (K.cornerSpan) and flangeLayout takes all of it; with the check off too the flange is short, its record says so (narrow) and the flat warns', function () {
      var short = rfRJwith(['profile', 'faces', 'edges', 'corner'], function () {
        var r = rfRJbuild(RJ_161), ids = Object.keys(r.build.flanges).map(Number).sort(function (a, b) { return a - b; }), rec = r.build.flanges[ids[1]][0];
        near(rec.len, 3.936851924481646, 1e-6, 'the short flange (everything off: the code before)');
        near(rec.narrow, RJ_W, 1e-6, 'record.narrow');
        var fl = K.flatPattern(r.model, r.build, r.mesh);
        assert(fl.warnings.some(function (w) { return /6\.614/.test(w) && /3\.93685/.test(w) && /Edge-Flange2/.test(w); }), 'no warning: ' + fl.warnings.join(' | '));
        return fl.warnings.length;
      });
      rfRJwith(['profile', 'faces', 'edges'], function () {
        var r = rfRJbuild(RJ_161), ids = Object.keys(r.build.flanges).map(Number).sort(function (a, b) { return a - b; }), rec = r.build.flanges[ids[1]][0];
        near(rec.len, RJ_W, 1e-6, 'the flange with the corner check');
        assert(rec.narrow == null, 'no narrow mark on a whole flange');
      });
      return 'short + warned with the check off, 6.614 with it';
    });

    test('rfRJ: with every layer off (the code before) a flat that loses a bend says so: flanges on the left and front edges, the flat has one bend and names the other; with the layers on there is nothing to say', function () {
      var script = rfRJplate(0.06, 0.075, 'none', [2, 0], [90, 30]);
      rfRJwith(['profile', 'faces', 'edges', 'corner'], function () {
        var r = rfRJbuild(script), fl = K.flatPattern(r.model, r.build, r.mesh);
        assert(fl.bends.length === 1, fl.bends.length + ' bends (the split face is gone: this test shows nothing)');
        assert(fl.warnings.some(function (w) { return /Edge-Flange2/.test(w) && /not in the flat pattern/.test(w); }), 'no warning: ' + fl.warnings.join(' | '));
      });
      var r2 = rfRJbuild(script), f2 = K.flatPattern(r2.model, r2.build, r2.mesh);
      assert(f2.bends.length === 2 && !f2.warnings.length, f2.bends.length + ' bends, ' + f2.warnings.join(' | '));
      return 'named when lost';
    });

    test('rfRJ: a bend line shorter than the part\'s bend is warned (a record cut 1 in short at each end against the whole solid), and the short lines that are right are not: a flange narrower than its edge (offsets), reliefs at a tab\'s flange, a hole across the bend line, a notch cut through the bend\'s end, a mitred tray, a hem', function () {
      var T = 0.0598, base = 'p.units("in");p.sheet(' + T + ',' + T + ',0.44);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();';
      var r = rfRJbuild(base + 'p.flange(1,[[2,' + T + ',0]],{});'), id = Object.keys(r.build.flanges)[0], rec = r.build.flanges[id][0];
      var d = [(rec.b[0] - rec.a[0]) / rec.len, (rec.b[1] - rec.a[1]) / rec.len, (rec.b[2] - rec.a[2]) / rec.len];
      function moved(p, s) { return [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s]; }
      var cut = Object.assign({}, rec, { a: moved(rec.a, 1), b: moved(rec.b, -1), mid: rec.mid, len: rec.len - 2 }), fl2 = {};
      fl2[id] = [cut];
      var bad = K.flatPattern(r.model, Object.assign({}, r.build, { flanges: fl2 }), r.mesh);
      near(rfRJlen(bad.bends[0]), 2, 1e-9, 'the short bend line');
      assert(bad.warnings.some(function (w) { return /bend line of Edge-Flange1 is 2 in long/.test(w) && /runs on/.test(w); }), 'a short bend line is not warned: ' + bad.warnings.join(' | '));
      var good = K.flatPattern(r.model, r.build, r.mesh);
      assert(!good.warnings.length, 'the whole flange warns: ' + good.warnings.join(' | '));
      // the legitimate short lines
      var cases = {
        'offsets': [base + 'var f = p.flange(1,[[2,' + T + ',0]],{}).last();', function (m) { var f = m.features[m.features.length - 1]; f.startOffset = 0.75; f.endOffset = 0.5; }, 2.75],
        'tab with reliefs': ['p.units("in");p.sheet(' + T + ',' + T + ',0.44);p.sketch("Top").polyline([[0,0],[4,0],[4,-3],[3,-3],[3,-3.5],[1,-3.5],[1,-3],[0,-3]],true).end().baseFlange();p.flange(1,[[2,' + T + ',3.5]],{position:"inside",relief:"rect"});', null, 2],
        'hole across the bend': [base + 'p.flange(1,[[2,' + T + ',0]],{});p.sketch("Top").circle(2,0.02,0.3).end().extrude(1,{cut:true,throughAll:true,both:true});', null, 4],
        'notch through the bend\'s end': [base + 'p.flange(1,[[2,' + T + ',0]],{});p.sketch("Top").rect(3.4,-0.4,0.7,0.9).end().extrude(3,{cut:true,throughAll:true,both:true});', null, 3.4],
        'mitred tray': [base + 'p.flange(0.75,[[2,' + T + ',0],[2,' + T + ',3],[0,' + T + ',1.5],[4,' + T + ',1.5]],{position:"inside",miter:true,miterGap:0.02});', null, null],
        'hem': [base + 'p.hem(0.4,[[2,' + T + ',0]],{hemType:"closed"});', null, 4]
      }, said = [];
      Object.keys(cases).forEach(function (k) {
        var c = cases[k], m = K.newModel('rfRJ'); K.runScript(m, c[0]);
        if (c[1]) c[1](m);
        var b = K.rebuild(m); noErrors({ errors: b.errors });
        var fl = K.flatPattern(m, b, K.meshFromBody(b.body));
        assert(!fl.warnings.length, k + ' warns: ' + fl.warnings.join(' | '));
        if (c[2] != null) near(rfRJlen(fl.bends[0]), c[2], 2e-3, k + ': bend line');
        said.push(k + ' ' + fl.bends.map(function (x) { return rfRJlen(x).toFixed(3); }).join('/'));
      });
      return 'warned at 2 of 4; quiet: ' + said.join(', ');
    });

    // ---- review 1: the "bend runs on" and "not in the flat pattern" warnings on parts that are right
    function rfRJflat(script, after) {
      var m = K.newModel('rfRJ'); K.runScript(m, script);
      if (after) after(m);
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body);
      return { model: m, build: b, mesh: mesh, flat: K.flatPattern(m, b, mesh) };
    }
    // every bend line of the flat as long as its flange record, and nothing said
    function rfRJquiet(r, label, count) {
      assert(!r.flat.warnings.length, label + ' warns: ' + r.flat.warnings.join(' | '));
      assert(K.meshQuality(r.mesh).openEdges === 0, label + ': the solid is open');
      var n = 0;
      Object.keys(r.build.flanges).forEach(function (id) {
        r.build.flanges[id].forEach(function (rec, j) {
          if (rec.kind !== 'edge') return;
          var bd = r.flat.bends.filter(function (x) { return x.id === id + ':' + j; })[0];
          assert(bd, label + ': a flange has no bend line');
          near(rfRJlen(bd), rec.len, 1e-6 * (1 + rec.len), label + ': bend line against its bend');
          n++;
        });
      });
      if (count != null) assert(n === count, label + ': ' + n + ' bends');
      return n;
    }
    var RJ_T16 = 0.0598, RJ_BASE16 = 'p.units("in");p.sheet(' + RJ_T16 + ',' + RJ_T16 + ',0.44);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();';
    var RJ_TRAY = 'p.units("in");p.sheet(0.0598,0.0598,0.5);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();[[2,0.0598,0],[4,0.0598,1.5],[2,0.0598,3],[0,0.0598,1.5]].forEach(function (e) { p.flange(1,[e],{position:"inside",lengthRef:"outer"}); });';

    test('rfRJ: review 1: a bend that ends against the neighbour flange\'s bend (butt corners: separate Edge Flanges on neighbouring edges, no relief) does not "run on": the README\'s tray (four Material Inside flanges, 16 ga R = T), Bend from Virtual Sharp, 14 ga, millimetres, R under T, 45 and 65 degrees with R = 2 T, every position at 30 to 135 degrees: no warning, every bend line as long as its bend (was "the part\'s bend runs on at least 0.064 in past it" on three of the tray\'s four)', function () {
      var cases = {
        'README tray': [RJ_TRAY, 4],
        'Bend from Virtual Sharp': [RJ_BASE16 + 'p.flange(1,[[2,0.0598,0]],{position:"virtualSharp"});p.flange(1,[[0,0.0598,1.5]],{position:"virtualSharp"});', 2],
        '14 ga': ['p.units("in");p.sheet(0.0747,0.0747,0.44);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();p.flange(1,[[2,0.0747,0]],{position:"inside",lengthRef:"outer"});p.flange(1,[[0,0.0747,1.5]],{position:"inside",lengthRef:"outer"});', 2],
        '2 mm, R 2': ['p.units("mm");p.sheet(2,2,0.44);p.sketch("Top").rect(0,-80,100,80).end().baseFlange();p.flange(25,[[50,2,0]],{position:"inside",lengthRef:"outer"});p.flange(25,[[0,2,40]],{position:"inside",lengthRef:"outer"});', 2],
        '3 mm, R 1, four walls': ['p.units("mm");p.sheet(3,1,0.44);p.sketch("Top").rect(0,-80,120,80).end().baseFlange();[[60,3,0],[120,3,40],[60,3,80],[0,3,40]].forEach(function (e) { p.flange(25,[e],{position:"inside",lengthRef:"outer"}); });', 4]
      }, n = 0;
      [30, 45, 65, 90, 120, 135].forEach(function (A) {
        ['inside', 'virtualSharp', 'outside', 'bendOutside'].forEach(function (pos) {
          [[RJ_T16, RJ_T16], [RJ_T16, 2 * RJ_T16], [0.1046, 0.03]].forEach(function (tr, ti) {
            if ((A + ti) % 2 && pos !== 'inside') return;   // a spread
            cases[pos + ' ' + A + ' deg T ' + tr[0] + ' R ' + tr[1]] = ['p.units("in");p.sheet(' + tr[0] + ',' + tr[1] + ',0.44);p.sketch("Top").rect(0,-3,4,3).end().baseFlange();' +
              'p.flange(0.8,[[2,' + tr[0] + ',0]],{angle:' + A + ',position:"' + pos + '"});p.flange(0.8,[[0,' + tr[0] + ',1.5]],{angle:' + A + ',position:"' + pos + '"});p.flange(0.6,[[2,' + tr[0] + ',3]],{angle:90,position:"' + pos + '"});', 3];
          });
        });
      });
      Object.keys(cases).forEach(function (k) { rfRJquiet(rfRJflat(cases[k][0]), k, cases[k][1]); n++; });
      return n + ' parts quiet';
    });

    test('rfRJ: review 1: the same tray read from STEP and bent with Insert Bends, in an inch and in a millimetre document: four bends, no "runs on" (the STEP batch tool holds a part on any flat warning: it held this one)', function () {
      var r = rfRJflat(RJ_TRAY), sh = K.sheetParams(r.model), step = Exchange.exportSTEP(r.model, r.build), said = [];
      ['in', 'mm'].forEach(function (u) {
        var k = u === 'mm' ? 25.4 : 1, imp = Exchange.importFile('rfRJ.step', step, { units: u }), m2 = Exchange.newPartFromImport(imp);
        new K.Builder(m2).insertBends([1 * k, 0.0598 * k, 1.5 * k], { kFactor: sh.kFactor, thickness: sh.thickness * k });
        var b2 = K.rebuild(m2); noErrors({ errors: b2.errors });
        var ib = K.flatPattern(m2, b2, K.meshFromBody(b2.body));
        assert(ib.bends.length === 4, u + ': ' + ib.bends.length + ' bends');
        assert(!ib.warnings.some(function (w) { return /runs on|not in the flat pattern|long on an edge/.test(w); }), u + ': ' + ib.warnings.join(' | '));
        ib.bends.map(rfRJlen).sort(function (a, b) { return a - b; }).forEach(function (L, i) { near(L / k, [2.7608, 2.8804, 3.8804, 4][i], 1e-6, u + ': bend line ' + i); });
        said.push(u + ' ' + ib.warnings.length + ' warnings');
      });
      return said.join(', ');
    });

    test('rfRJ: review 1: a bend end Insert Bends read as a mitre is not asked (its line ends on the mitre, as a Miter Flange\'s own): a Miter Flange L round a corner with its lip turned in 120 degrees, out 37 degrees and level, through STEP: four bends and no "runs on" (the lip turned in said "runs on at least 0.004 in" for two bends beside its two mitre warnings)', function () {
      var said = [];
      [120, 37, 0].forEach(function (deg) {
        var a = deg * Math.PI / 180, r = rfRJflat('p.units("in");p.sheet(0.06,0.06,0.5);p.sketch("Top").rect(0,-2,4,2).end().baseFlange();p.sketch("Right").line(0,0.06,0,1.06).line(0,1.06,' + 0.5 * Math.cos(a) + ',' + (1.06 + 0.5 * Math.sin(a)) + ').end();p.miterFlange([[2,0.06,0],[0,0.06,1]],{});');
        assert(!r.flat.warnings.length, 'lip ' + deg + ', the part\'s own flat: ' + r.flat.warnings.join(' | '));
        var m2 = Exchange.newPartFromImport(Exchange.importFile('rfRJ.step', Exchange.exportSTEP(r.model, r.build), { units: 'in' }));
        new K.Builder(m2).insertBends([1, 0.06, 1.3], { kFactor: 0.5 });
        var b2 = K.rebuild(m2); noErrors({ errors: b2.errors });
        var ib = K.flatPattern(m2, b2, K.meshFromBody(b2.body));
        assert(ib.bends.length === 4, 'lip ' + deg + ': ' + ib.bends.length + ' bends');
        assert(!ib.warnings.some(function (w) { return /runs on|not in the flat pattern|long on an edge/.test(w); }), 'lip ' + deg + ': ' + ib.warnings.join(' | '));
        said.push('lip ' + deg + ': ' + ib.warnings.length + ' mitre warnings');
      });
      return said.join(', ');
    });

    test('rfRJ: review 1: the plate beside a bend is not the bend running on: a Material Inside flange narrower than its edge with no relief, a flange on an edge that ends at an inside corner of an L-shaped plate (Material Inside and Bend Outside): no warning (was "runs on at least 0.768 in" and "1.02 in")', function () {
      var L = 'p.units("in");p.sheet(' + RJ_T16 + ',' + RJ_T16 + ',0.44);p.sketch("Top").polyline([[0,0],[4,0],[4,-3],[2.5,-3],[2.5,-2],[0,-2]],true).end().baseFlange();';
      var off = function (m) { var f = m.features[m.features.length - 1]; f.startOffset = 0.75; f.endOffset = 0.5; };
      rfRJquiet(rfRJflat(RJ_BASE16 + 'p.flange(1,[[2,' + RJ_T16 + ',0]],{position:"inside"});', off), 'narrow Material Inside flange, no relief', 1);
      rfRJquiet(rfRJflat(RJ_BASE16 + 'p.flange(1,[[2,' + RJ_T16 + ',0]],{position:"inside",angle:45});', off), 'the same at 45 degrees', 1);
      rfRJquiet(rfRJflat(L + 'p.flange(0.8,[[1.2,' + RJ_T16 + ',2]],{position:"inside"});'), 'L plate, Material Inside', 1);
      rfRJquiet(rfRJflat(L + 'p.flange(0.8,[[1.2,' + RJ_T16 + ',2]],{});'), 'L plate, Bend Outside', 1);
      rfRJquiet(rfRJflat(L + 'p.flange(0.8,[[1.2,' + RJ_T16 + ',2]],{angle:60});'), 'L plate, 60 degrees', 1);
      return 'quiet';
    });

    test('rfRJ: review 1: two Edge Flanges side by side on one edge (the first stops half way, the second takes the rest): the part\'s bend is one, the flat has it in two lines that meet, and neither "runs on" (was warned for both); a bend that does run on past its line with no other line there is still said (Mirror of the body: half the bend has no line)', function () {
      var side = function (m) { m.features[m.features.length - 1].endOffset = 2; };
      var m = K.newModel('rfRJ'); K.runScript(m, RJ_BASE16 + 'p.flange(1,[[2,' + RJ_T16 + ',0]],{});'); side(m);
      new K.Builder(m).flange(1, [[1, RJ_T16, 0]], {});
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body), r = { model: m, build: b, mesh: mesh, flat: K.flatPattern(m, b, mesh) };
      rfRJquiet(r, 'side by side', 2);
      near(rfRJlen(r.flat.bends[0]) + rfRJlen(r.flat.bends[1]), 4, 1e-9, 'the two lines together');
      // different flange lengths, Material Inside
      var m2 = K.newModel('rfRJ'); K.runScript(m2, RJ_BASE16 + 'p.flange(1,[[2,' + RJ_T16 + ',0]],{position:"inside"});'); m2.features[m2.features.length - 1].endOffset = 2.5;
      new K.Builder(m2).flange(0.6, [[0.7, RJ_T16, 0]], { position: 'inside' });
      var b2 = K.rebuild(m2); noErrors({ errors: b2.errors });
      var me2 = K.meshFromBody(b2.body);
      rfRJquiet({ model: m2, build: b2, mesh: me2, flat: K.flatPattern(m2, b2, me2) }, 'side by side, Material Inside', 2);
      // Mirror of the body: the part's bend is 4 long; until the flat lays the mirrored half's line it must say so
      var mir = rfRJflat('p.units("in");p.sheet(' + RJ_T16 + ',' + RJ_T16 + ',0.44);p.sketch("Top").rect(0,-3,2,3).end().baseFlange();p.flange(1,[[1,' + RJ_T16 + ',0]],{});p.mirror("Right",{body:true});');
      var total = mir.flat.bends.reduce(function (s, x) { return s + rfRJlen(x); }, 0);
      assert(Math.abs(total - 4) < 1e-6 || mir.flat.warnings.some(function (w) { return /runs on/.test(w); }), 'the mirrored part has ' + total.toFixed(4) + ' in of bend line for a 4 in bend, and no warning');
      return 'two lines quiet; the mirrored half ' + (Math.abs(total - 4) < 1e-6 ? 'has its line' : 'is said');
    });

    test('rfRJ: review 1: a flange a later Cut-Extrude removes whole is not in the part: one bend in the flat and nothing said (was "Edge-Flange1 has a bend ... that is not in the flat pattern"); cut away in part it keeps its line; with the layers off a bend the unfold loses is still named (the test above)', function () {
      var two = RJ_BASE16 + 'p.flange(1,[[2,' + RJ_T16 + ',0]],{});p.flange(1,[[2,' + RJ_T16 + ',3]],{});';
      var gone = rfRJflat(two + 'p.sketch("Top").rect(-1,-0.02,6,2).end().extrude(5,{cut:true,throughAll:true,both:true});');
      assert(gone.flat.bends.length === 1, gone.flat.bends.length + ' bends');
      assert(!gone.flat.warnings.length, 'warns: ' + gone.flat.warnings.join(' | '));
      near(Math.abs(K.signedArea(gone.flat.loops[0])), 4 * 2.98 + 4 * (gone.flat.bends[0].ba + 1), 1e-6, 'blank area');
      // Material Inside, removed with its strip of the plate; and both flanges of a channel removed by one cut each
      var ins = rfRJflat(RJ_BASE16 + 'p.flange(1,[[2,' + RJ_T16 + ',0]],{position:"inside"});p.flange(1,[[0,' + RJ_T16 + ',1.5]],{position:"inside",angle:60});p.sketch("Top").rect(-1,-0.3,6,2).end().extrude(5,{cut:true,throughAll:true,both:true});');
      assert(ins.flat.bends.length === 1 && !ins.flat.warnings.length, 'Material Inside: ' + ins.flat.bends.length + ' bends, ' + ins.flat.warnings.join(' | '));
      var half = rfRJflat(two + 'p.sketch("Top").rect(-1,-0.5,3,2).end().extrude(5,{cut:true,throughAll:true,both:true});');
      assert(half.flat.bends.length === 2 && !half.flat.warnings.length, 'half cut away: ' + half.flat.bends.length + ' bends, ' + half.flat.warnings.join(' | '));
      near(Math.min(rfRJlen(half.flat.bends[0]), rfRJlen(half.flat.bends[1])), 2, 1e-6, 'the half flange\'s bend line');
      return 'quiet';
    });

    // ---- STEP: the same solid in an inch and a millimetre document
    function rfRJn(x) { return +(+x).toPrecision(12); }
    var RJ_SHAPES = {
      'slanted slot + 90 flange': function (f) { var T = rfRJn(0.06 * Math.min(1, f)); return 'p.units("in");p.sheet(' + T + ',' + T + ',0.42);p.sketch("Top").rect(0,' + rfRJn(-6.224 * f) + ',' + rfRJn(10.855 * f) + ',' + rfRJn(6.224 * f) + ').end().baseFlange();p.sketch("Top").slot(' + [4.342, -2.988, 6.341, -3.495, 0.375].map(function (v) { return rfRJn(v * f); }) + ').end().extrude(' + rfRJn(f) + ',{cut:true,throughAll:true,both:true});p.flange(' + rfRJn(1.139 * f) + ',[[' + rfRJn(5.427 * f) + ',' + T + ',' + rfRJn(6.224 * f) + ']],{angle:90,radius:' + rfRJn(0.075 * Math.min(1, f)) + ',position:"bendOutside"});'; },
      'two holes + flange': function (f) { var T = rfRJn(0.06 * Math.min(1, f)), R = rfRJn(0.075 * Math.min(1, f)); return 'p.units("in");p.sheet(' + T + ',' + R + ',0.42);p.sketch("Top").rect(0,' + rfRJn(-7.962 * f) + ',' + rfRJn(8.479 * f) + ',' + rfRJn(7.962 * f) + ').end().baseFlange();p.sketch("Top").circle(' + [7.037, -6.29, 0.217].map(function (v) { return rfRJn(v * f); }) + ').circle(' + [1.357, -5.335, 0.122].map(function (v) { return rfRJn(v * f); }) + ').end().extrude(' + rfRJn(f) + ',{cut:true,throughAll:true,both:true});p.flange(' + rfRJn(0.965 * f) + ',[[' + rfRJn(4.239 * f) + ',' + T + ',0]],{angle:90,radius:' + R + ',position:"bendOutside"});'; },
      'two holes + 90 and 65 flanges': function (f) { var T = rfRJn(0.06 * Math.min(1, f)), R = rfRJn(0.075 * Math.min(1, f)); return 'p.units("in");p.sheet(' + T + ',' + R + ',0.42);p.sketch("Top").rect(0,' + rfRJn(-5.259 * f) + ',' + rfRJn(6.614 * f) + ',' + rfRJn(5.259 * f) + ').end().baseFlange();p.sketch("Top").circle(' + [5.489, -4.155, 0.238].map(function (v) { return rfRJn(v * f); }) + ').circle(' + [1.058, -3.524, 0.194].map(function (v) { return rfRJn(v * f); }) + ').end().extrude(' + rfRJn(f) + ',{cut:true,throughAll:true,both:true});p.flange(' + rfRJn(1.429 * f) + ',[[' + rfRJn(3.307 * f) + ',' + T + ',0]],{angle:90,radius:' + R + ',position:"bendOutside"});p.flange(' + rfRJn(0.692 * f) + ',[[' + rfRJn(3.307 * f) + ',' + T + ',' + rfRJn(5.259 * f) + ']],{angle:65,radius:' + R + ',position:"bendOutside"});'; },
      'tray with reliefs and a hole': function (f) { var T = rfRJn(0.0747 * Math.min(1, f)); return 'p.units("in");p.sheet(' + T + ',' + T + ',0.44);p.sketch("Top").rect(0,' + rfRJn(-3 * f) + ',' + rfRJn(5 * f) + ',' + rfRJn(3 * f) + ').circle(' + [2.5, -1.5, 0.4].map(function (v) { return rfRJn(v * f); }) + ').end().baseFlange();p.flange(' + rfRJn(0.9 * f) + ',[[' + rfRJn(2.5 * f) + ',' + T + ',0],[' + rfRJn(2.5 * f) + ',' + T + ',' + rfRJn(3 * f) + '],[0,' + T + ',' + rfRJn(1.5 * f) + '],[' + rfRJn(5 * f) + ',' + T + ',' + rfRJn(1.5 * f) + ']],{angle:90,position:"inside",lengthRef:"outer",relief:"rect"});'; },
      'block with a hole, a slot and a cross hole': function (f) { return 'p.units("in");p.sketch("Top").rect(0,' + rfRJn(-4 * f) + ',' + rfRJn(7 * f) + ',' + rfRJn(4 * f) + ').circle(' + [2, -2, 0.6].map(function (v) { return rfRJn(v * f); }) + ').slot(' + [4.5, -1, 6, -3, 0.5].map(function (v) { return rfRJn(v * f); }) + ').end().extrude(' + rfRJn(1.25 * f) + ');p.sketch("Front").circle(' + [3, 0.6, 0.3].map(function (v) { return rfRJn(v * f); }) + ').end().extrude(' + rfRJn(f) + ',{cut:true,throughAll:true,both:true});'; }
    };
    // the STEP of a script's solid read into an inch and a millimetre document: { in, mm: { open, tris, vol, body } }
    function rfRJboth(script) {
      var r = rfRJbuild(script); noErrors({ errors: r.build.errors });
      var step = Exchange.exportSTEP(r.model, r.build), out = { source: K.massProps(r.mesh).volume, sourceOpen: K.meshQuality(r.mesh).openEdges, step: step };
      ['in', 'mm'].forEach(function (u) {
        var imp = Exchange.importFile('rfRJ.step', step, { units: u }), pm = Exchange.newPartFromImport(imp), pb = K.rebuild(pm);
        noErrors({ errors: pb.errors });
        var mesh = K.meshFromBody(pb.body);
        out[u] = { open: imp.stats.openEdges, tris: imp.stats.triangles, vol: K.massProps(mesh).volume, open2: K.meshQuality(mesh).openEdges, body: pb.body, warnings: imp.warnings };
      });
      return out;
    }

    test('rfRJ: a solid whose corners sit 6.9e-7 in off an edge (the part as it was written before: K.smWhole.profile off), written to STEP in inches: read closed into an inch document and into a millimetre one, the same triangles, the same volume (was 4 open edges in millimetres); the three reported shapes', function () {
      return rfRJwith(['profile'], function () {
        var said = [];
        ['slanted slot + 90 flange', 'two holes + flange'].forEach(function (name) {
          var o = rfRJboth(RJ_SHAPES[name](1));
          assert(o.sourceOpen > 0, name + ': the source solid is closed (the healed corner is gone: this test shows nothing)');
          assert(o['in'].open === 0 && o['in'].open2 === 0, name + ': ' + o['in'].open + ' open edges in inches');
          assert(o.mm.open === 0 && o.mm.open2 === 0, name + ': ' + o.mm.open + ' open edges in millimetres');
          assert(o['in'].tris === o.mm.tris, name + ': ' + o['in'].tris + ' triangles in inches, ' + o.mm.tris + ' in millimetres');
          nearRel(o.mm.vol / Math.pow(25.4, 3), o['in'].vol, 1e-9, name + ': volume');
          said.push(o.mm.tris + ' triangles');
        });
        // the third: its source has cracks no reader closes; what is read is the same in both units
        var o3 = rfRJboth(RJ_SHAPES['two holes + 90 and 65 flanges'](1));
        assert(o3['in'].open === o3.mm.open && o3['in'].tris === o3.mm.tris, 'third shape: ' + o3['in'].open + ' / ' + o3.mm.open + ' open edges, ' + o3['in'].tris + ' / ' + o3.mm.tris + ' triangles');
        nearRel(o3.mm.vol / Math.pow(25.4, 3), o3['in'].vol, 1e-9, 'third shape: volume');
        return said.join(', ') + '; the third alike in both';
      });
    });

    test('rfRJ: five shapes at four sizes (0.1 in to 160 in across), written to STEP in inches by today\'s kernel: closed in both documents, the same triangles, the volume the same within 1e-9 of itself and the sheet parts\' within 1e-8 of the source (was 6.6e-9 apart on the small 16 ga part: positions kept to 1e-9 of the unit)', function () {
      var n = 0, worst = 0;
      Object.keys(RJ_SHAPES).forEach(function (name) {
        [0.015, 0.1, 1, 15].forEach(function (f) {
          if (f < 0.05 && !/tray|block/.test(name)) return;   // (the holed plates do not build that small: the cut misses a 0.0009 in sheet)
          var o = rfRJboth(RJ_SHAPES[name](f)), label = name + ' x ' + f;
          assert(o.sourceOpen === 0, label + ': the source is open');
          assert(o['in'].open === 0 && o.mm.open === 0 && o['in'].open2 === 0 && o.mm.open2 === 0, label + ': open edges ' + o['in'].open + ' in / ' + o.mm.open + ' mm');
          assert(o['in'].tris === o.mm.tris, label + ': ' + o['in'].tris + ' / ' + o.mm.tris + ' triangles');
          var rel = Math.abs(o.mm.vol / Math.pow(25.4, 3) - o['in'].vol) / o['in'].vol;
          assert(rel <= 1e-9, label + ': volume ' + rel.toExponential(2) + ' apart');
          if (!/block/.test(name)) assert(Math.abs(o['in'].vol - o.source) <= 1e-8 * o.source, label + ': ' + (Math.abs(o['in'].vol - o.source) / o.source).toExponential(2) + ' from the source');
          worst = Math.max(worst, rel); n++;
        });
      });
      return n + ' round trips, volumes within ' + worst.toExponential(1);
    });

    test('rfRJ: thickness of a 16 ga part with two bends read from such a STEP (profile off: R .07475 = 1.25 T on the second flange): 0.0598 from the top and from the back, in an inch and in a millimetre document (was 0.05979362 from the back)', function () {
      return rfRJwith(['profile'], function () {
        var T = 0.0598, script = 'p.units("in");p.sheet(' + T + ',' + T + ',0.42);p.sketch("Top").rect(0,-6.224353,10.854564,6.224353).end().baseFlange();' +
          'p.sketch("Top").circle(1.6281846,-1.18262707,0.268162).circle(9.00928812,-4.91723887,0.132805).circle(1.73673024,-4.17031651,0.142441).slot(4.3418256,-2.98768944,6.340915146,-3.494640414,0.375392).end().extrude(1,{cut:true,throughAll:true,both:true});' +
          'p.flange(1.668364,[[5.427282,' + T + ',0]],{angle:120,radius:' + T + ',position:"bendOutside"});p.flange(1.138634,[[5.427282,' + T + ',6.224353]],{angle:90,radius:0.07475,position:"bendOutside"});';
        var o = rfRJboth(script), said = [];
        assert(o.sourceOpen > 0, 'the source solid is closed (the healed corner is gone: this test shows nothing)');
        ['in', 'mm'].forEach(function (u) {
          var k = u === 'mm' ? 25.4 : 1;
          [[8.35, T, 3.42], [8.35, 0, 3.42], [0.3, 0, 0.3], [10.5, 0, 6], [5, 0, 0.1]].forEach(function (P) {
            near(K.sheetThicknessAt(o[u].body, P.map(function (x) { return x * k; }), u) / k, T, 1e-9, 'thickness at ' + P + ' (' + u + ')');
          });
          said.push(u + ' ' + (K.sheetThicknessAt(o[u].body, [8.35 * k, 0, 3.42 * k], u) / k).toFixed(6));
        });
        return said.join(', ');
      });
    });

    // review 2: what takes a bend apart and puts it back on even chords (obround relief in a bend, Corner Relief, Normal
    // Cut). rfRJwhole: closed, two true cylinders a bend (at least) in the STEP, the volume back from it, no flat warning
    function rfRJwhole(label, script, bends, corner) {
      var m = K.newModel('rfRJ'), p = new K.Builder(m); K.runScript(m, script);
      if (corner) p.cornerRelief(K.cornerReliefCandidates(m, K.rebuild(m)).map(function (x) { return x.at; }), corner[1], { reliefType: corner[0] });
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body), open = K.meshQuality(mesh).openEdges, fl = K.flatPattern(m, b, mesh), step = Exchange.exportSTEP(m, b);
      assert(open === 0, label + ': ' + open + ' open edges');
      assert(fl.bends.length === bends && !fl.warnings.length, label + ': ' + fl.bends.length + ' bends, ' + fl.warnings.join(' | '));
      var cyl = (step.match(/=\s*CYLINDRICAL_SURFACE/g) || []).length;
      assert(cyl >= 2 * bends, label + ': ' + cyl + ' cylinders in the STEP for ' + bends + ' bends');
      var back = Exchange.newPartFromImport(Exchange.importFile('rfRJ.step', step, { units: m.units }));
      nearRel(K.massProps(K.meshFromBody(K.rebuild(back).body)).volume, K.massProps(mesh).volume, 5e-6, label + ': volume back from STEP');
      return { model: m, back: back };
    }
    // the units, thickness, radius, angle; o(k, rest): a flange option string; a 5 x 3 in plate
    function rfRJbase(u, T, R) { var k = u === 'mm' ? 25.4 : 1; return 'p.units("' + u + '");p.sheet(' + T + ',' + R + ',0.44);p.sketch("Top").rect(0,' + rfRJn(-3 * k) + ',' + rfRJn(5 * k) + ',' + rfRJn(3 * k) + ').end().baseFlange();'; }
    function rfRJsides(u, T, n, A, opts) {
      var k = u === 'mm' ? 25.4 : 1, s = '';
      [[2.5, 0], [5, 1.5], [2.5, 3], [0, 1.5]].slice(0, n).forEach(function (e) { s += 'p.flange(' + rfRJn(0.9 * k) + ',[[' + rfRJn(e[0] * k) + ',' + T + ',' + rfRJn(e[1] * k) + ']],{angle:' + A + opts + '});'; });
      return s;
    }
    var RJ_TR = [['in', 0.06, 0.075], ['in', 0.0598, 0.07475], ['in', 0.1, 0.125], ['mm', 2, 2.5], ['mm', 1.2, 1.5]];

    test('rfRJ: R = 1.25 T, 90 degree flanges with an Obround bend relief that runs into the neighbour\'s bend (two and four flanges, three positions, inch and mm): closed, two cylinders a bend in the STEP, and Insert Bends finds every bend of the file (was 3 to 104 open edges, 2 cylinders of 4, 1 bend of 2)', function () {
      var n = 0;
      RJ_TR.forEach(function (tr, i) {
        ['inside', 'bendOutside', 'virtualSharp'].forEach(function (pos, j) {
          var N = (i + j) % 3 === 0 ? 4 : 2, label = tr.join(' ') + ' ' + pos + ' ' + N;
          var r = rfRJwhole(label, rfRJbase(tr[0], tr[1], tr[2]) + rfRJsides(tr[0], tr[1], N, 90, ',position:"' + pos + '",relief:"obround"'), N), k = tr[0] === 'mm' ? 25.4 : 1;
          new K.Builder(r.back).insertBends([2.5 * k, tr[1], 1.5 * k], { kFactor: 0.44, thickness: tr[1] });
          var b = K.rebuild(r.back); noErrors({ errors: b.errors });
          var fl = K.flatPattern(r.back, b, K.meshFromBody(b.body));
          assert(fl.bends.length === N && !fl.warnings.length, label + ': Insert Bends ' + fl.bends.length + ' of ' + N + ', ' + fl.warnings.join(' | '));
          n++;
        });
      });
      return n + ' parts';
    });

    test('rfRJ: R = 1.25 T, a Corner Relief (Obround, Constant Width, Circular) and a Normal Cut hole across a bend: closed, true cylinders in the STEP (was 8 open edges, none or one cylinder; the Normal Cut in inches also before this lane)', function () {
      var n = 0;
      RJ_TR.forEach(function (tr) {
        var u = tr[0], T = tr[1], k = u === 'mm' ? 25.4 : 1, base = rfRJbase(u, T, tr[2]);
        ['obround', 'constantWidth', 'circular'].forEach(function (rt) { rfRJwhole(tr.join(' ') + ' ' + rt, base + rfRJsides(u, T, 2, 90, ''), 2, [rt, rfRJn(0.2 * k)]); n++; });
        rfRJwhole(tr.join(' ') + ' normal cut', base + rfRJsides(u, T, 1, 90, '') + 'p.sketch("Top").circle(' + rfRJn(2 * k) + ',' + rfRJn(-0.02 * k) + ',' + rfRJn(0.15 * k) + ').end().extrude(' + rfRJn(3 * k) + ',{cut:true,throughAll:true,both:true,normalCut:true});', 1);
        n++;
      });
      return n + ' parts';
    });

    // review 4: a bend whose last vertex the flange angle puts a hair off the sheet's face plane. RJ_HAIR is units, T,
    // the radius asked, the angle.
    var RJ_HAIR = [['in', 0.06, 0.075, 56.25], ['in', 0.0598, 0.07475, 56.25], ['mm', 2, 2.5, 56.25], ['in', 0.06, 0.09, 53.13], ['in', 0.06, 0.12, 48.19], ['in', 0.06, 0.24, 36.87], ['in', 0.06, 0.03, 70.53]];
    function rfRJflat(script) {
      var m = K.newModel('rfRJ'); K.runScript(m, script);
      var b = K.rebuild(m), mesh = K.meshFromBody(b.body);
      return { model: m, build: b, mesh: mesh, open: K.meshQuality(mesh).openEdges, flat: K.flatPattern(m, b, mesh) };
    }
    function rfRJrecs(r) { var out = []; Object.keys(r.build.flanges).forEach(function (id) { r.build.flanges[id].forEach(function (x) { if (x && x.angle != null && x.R != null) out.push(x); }); }); return out; }
    function rfRJdims(fl) { return [fl.bbox.max[0] - fl.bbox.min[0], fl.bbox.max[1] - fl.bbox.min[1]].sort(function (p, q) { return p - q; }); }
    // every bend of the part is recorded with the radius asked and no other (record.Rn was the asked one beside a drawn R)
    function rfRJasked(r, R, A, label) {
      rfRJrecs(r).forEach(function (rec) {
        if (Math.abs(rec.angle * 180 / Math.PI - A) > 1e-9) return;
        assert(rec.R === R && rec.Rn === undefined, label + ': the ' + A + ' degree bend is recorded with R ' + rec.R + (rec.Rn !== undefined ? ' and Rn ' + rec.Rn : '') + ', asked ' + R);
      });
    }

    test('rfRJ: review 4: the flange angle itself puts the bend\'s last vertex a hair off the sheet\'s face plane (cos A = R / (R + T): 56.25 at 1.25 T, 53.13 at 1.5 T, 59.999 at T), with bend reliefs, a Corner Relief and a Normal Cut across the bend: every bend is recorded and flattened with the radius asked (it was drawn and recorded with R .0750045 for .075), the flat has every bend, and where the solid comes out open the flat says so with the count', function () {
      var n = 0, open = 0;
      [[0.06, 0.075, 56.25], [0.06, 0.075, 56.2511], [0.06, 0.09, 53.13], [0.0598, 0.0598, 59.999]].forEach(function (c) {
        var T = c[0], base = rfRJbase('in', T, c[1]);
        function part(what, script, bends, corner) {
          var label = c.join(' ') + ' ' + what, m = K.newModel('rfRJ'), p = new K.Builder(m); K.runScript(m, script);
          if (corner) p.cornerRelief(K.cornerReliefCandidates(m, K.rebuild(m)).map(function (x) { return x.at; }), corner[1], { reliefType: corner[0] });
          var b = K.rebuild(m); noErrors({ errors: b.errors });
          var mesh = K.meshFromBody(b.body), r = { model: m, build: b, mesh: mesh, flat: K.flatPattern(m, b, mesh) };
          assert(r.flat.bends.length === bends, label + ': ' + r.flat.bends.length + ' bends in the flat, ' + bends + ' in the part');
          r.flat.bends.forEach(function (bd) { assert(bd.R === c[1], label + ': the flat\'s bend radius is ' + bd.R + ', asked ' + c[1]); });
          rfRJasked(r, c[1], c[2], label);
          if (rfRJsaid(r, label)) open++;
          n++;
        }
        ['rect', 'obround'].forEach(function (rel) { part(rel + ' relief', base + rfRJsides('in', T, 2, c[2], ',position:"inside",relief:"' + rel + '"'), 2); });
        ['obround', 'constantWidth'].forEach(function (rt) { part('corner ' + rt, base + rfRJsides('in', T, 2, c[2], ''), 2, [rt, 0.2]); });
        part('normal cut', base + rfRJsides('in', T, 1, c[2], '') + 'p.sketch("Top").circle(2,-0.02,0.15).end().extrude(3,{cut:true,throughAll:true,both:true,normalCut:true});', 1);
      });
      var q = K.rebuild((function () { var m = K.newModel('q'); K.runScript(m, rfRJbase('in', 0.06, 0.075) + rfRJsides('in', 0.06, 1, 90, '')); return m; })()).flanges;
      Object.keys(q).forEach(function (id) { assert(q[id][0].R === 0.075, 'the 90 degree radius is ' + q[id][0].R); });
      return n + ' parts, ' + open + ' of them open and said so';
    });

    test('rfRJ: review 4: the flat of such a bend is the asked radius\'s, and so is its record: at 56.25 (R = 1.25 T), 53.13 (1.5 T), 48.19 (2 T), 36.87 (4 T) and 70.53 degrees (0.5 T), inches and millimetres, an Edge Flange in the four positions, to the outer virtual sharp, with a bend deduction on the sheet, and a Jog: the flat\'s bend has the radius asked, the allowance is that radius\'s, the blank is base - setback + allowance + wall of the asked radius within 1e-10, and the record\'s R is the radius asked (it was .0750045 for .075, with the asked one in record.Rn); an open solid is said', function () {
      var n = 0, open = 0;
      RJ_HAIR.forEach(function (c) {
        var u = c[0], T = c[1], R = c[2], A = c[3], k = u === 'mm' ? 25.4 : 1, Ar = A * Math.PI / 180, sA = Math.sin(Ar), cA = Math.cos(Ar), tH = Math.tan(Ar / 2);
        var base = rfRJbase(u, T, R), L = rfRJn(0.9 * k), W = rfRJn(5 * k), D = rfRJn(3 * k), BA = Ar * (R + 0.44 * T);
        function check(what, script, blank, ba, bends) {
          var r = rfRJflat(script), label = c.join(' ') + ' ' + what;
          noErrors({ errors: r.build.errors });
          assert(r.flat.bends.length === bends, label + ': ' + r.flat.bends.length + ' bends');
          r.flat.bends.forEach(function (bd) {
            assert(bd.R === R, label + ': the flat\'s bend radius is ' + bd.R + ', asked ' + R);
            near(bd.ba, ba, 1e-12 * k, label + ': bend allowance');
          });
          rfRJasked(r, R, A, label);
          assert(rfRJrecs(r).length === bends, label + ': ' + rfRJrecs(r).length + ' bend records');
          var d = rfRJdims(r.flat);
          near(d[0], Math.min(W, blank), 1e-10 * k, label + ': blank');
          near(d[1], Math.max(W, blank), 1e-10 * k, label + ': blank');
          if (rfRJsaid(r, label)) open++;
          n++;
        }
        var shifts = { bendOutside: 0, inside: ((R + T) - R * cA) / sA, outside: R * tH, virtualSharp: (R + T) * tH };
        Object.keys(shifts).forEach(function (pos) { check(pos, base + rfRJsides(u, T, 1, A, ',position:"' + pos + '"'), D - shifts[pos] + BA + L, BA, 1); });
        check('inside to the outer virtual sharp', base + rfRJsides(u, T, 1, A, ',position:"inside",lengthRef:"outer"'), D - shifts.inside + BA + L - (R + T) * tH, BA, 1);
        var bd = rfRJn(0.1 * k), baD = 2 * (R + T) * tH - bd;
        check('inside, bend deduction ' + bd, base.replace('0.44);', '0.44,{bendAllowanceType:"deduction",bendDeduction:' + bd + '});') + rfRJsides(u, T, 1, A, ',position:"inside"'), D - shifts.inside + baD + L, baD, 1);
        var H = rfRJn(0.5 * k), L2 = rfRJn(0.75 * k), wall = (H - 2 * R * (1 - cA) + T * cA) / sA;
        check('jog', base + 'p.jog(' + H + ',' + L2 + ',[[' + rfRJn(2.5 * k) + ',' + T + ',0]],{angle:' + A + '});', D + 2 * BA + wall + L2, BA, 2);
      });
      return n + ' parts, ' + open + ' of them open and said so';
    });

    // review 4, the rule: wherever the code before this lane (main, d9bd41ad) builds a sound solid at such an angle, the
    // flat and the solid's volume are main's. The classes the drawn radius had moved, each with main's numbers (from a
    // copy of main; rfRJsig: outline points, bends, the blank's two sizes, the outlines' area, the bend lines' length,
    // and every outline point and bend line end as one sum each) and main's volume.
    function rfRJsig(fl) {
      var mn = fl.bbox.min, n = 0, area = 0, ps = 0, bl = 0, bs = 0;
      fl.loops.forEach(function (lp) {
        var L = lp.points || lp, a = 0;
        for (var i = 0; i < L.length; i++) { var p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; ps += (p[0] - mn[0]) + 0.7 * (p[1] - mn[1]); n++; }
        area += a / 2;
      });
      fl.bends.forEach(function (b) { bl += rfRJlen(b); bs += (b.a[0] - mn[0]) + 0.7 * (b.a[1] - mn[1]) + (b.b[0] - mn[0]) + 0.7 * (b.b[1] - mn[1]); });
      var sz = rfRJdims(fl);
      return [n, fl.bends.length, sz[0], sz[1], area, bl, ps, bs];
    }
    var RJ_MAIN = [
      ['mm 2 2.5 56.25 | corner relief rect', 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.flange(22.86,[[63.5,2,0],[127,2,38.1]],{"angle":56.25,"position":"inside"});try{p.cornerRelief([[127,2,0]],3.81,{reliefType:"rect"});}catch(e){p.model.features.push({type:"note",name:"cornerRelief failed"});}',
        [16, 2, 98.6366498527371, 149.436649852737, 14426.6040600113, 195.22499246512, 2587.89893314202, 527.160730786056], 28899.3939141907],
      ['in 0.06 0.06 60.005 | corner relief rect', 'p.units("in");p.sheet(0.06,0.06,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(0.9,[[2.5,0.06,0],[5,0.06,1.5]],{"angle":60.005,"position":"inside"});try{p.cornerRelief([[5,0.06,0]],0.15,{reliefType:"rect"});}catch(e){p.model.features.push({type:"note",name:"cornerRelief failed"});}',
        [16, 2, 3.88656235926404, 5.88656235926404, 22.371984813975, 7.73263931028232, 102.178709974563, 20.8732302412199], 1.34405049623888],
      ['mm 2 2.5 56.25 | hole in wall', 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.flange(30.48,[[63.5,2,0]],{"angle":56.25,"position":"inside"});p.sketch("Front").circle(63.5,11.5036976686,3.048).end().cut(null,{through:true,both:true});',
        [36, 1, 106.256649852737, 127, 13459.7175208155, 127, 4358.25564288141, 230.764494725584], 26948.9084813428],
      ['in 0.06 0.12 48.19 | hole in wall', 'p.units("in");p.sheet(0.06,0.12,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(1.2,[[2.5,0.06,0]],{"angle":48.19,"position":"inside"});p.sketch("Front").circle(2.5,0.39541184541,0.12).end().cut(null,{through:true,both:true});',
        [36, 1, 4.18896917932725, 5, 20.8845410360196, 5, 171.695347459368, 9.09836357047153], 1.25395746784276],
      ['mm 2 2.5 56.25 | jog fixLength', 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.sketch("Top",2).line(38.1,-76.2,38.1,0).end().jog(12.7,{angle:56.25,fixLength:true});',
        [4, 2, 76.2, 132.941750003972, 10130.1613503027, 152.4, 372.563500007945, 253.145221182192], 20296.2311046356],
      ['in 0.0598 0.07475 56.25 | jog fixLength', 'p.units("in");p.sheet(0.0598,0.07475,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.sketch("Top",0.0598).line(1.5,-3,1.5,0).end().jog(0.5,{angle:56.25,fixLength:true});',
        [4, 2, 3, 5.24194397943961, 15.7258319383188, 6, 14.6838879588792, 9.99039773242417], 0.94166862677324],
      ['mm 2 2.5 56.25 | miterFlange 2 lines', 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.sketch("Right",0).line(0,2,8.46689035122,14.6715968915).line(8.46689035122,14.6715968915,21.1668903512,14.6715968915).end().miterFlange([[63.5,2,0],[127,2,38.1]],{});',
        [16, 4, 103.026123573449, 153.826123573449, 15547.9719894378, 416.331089096898, 2730.1493629622, 1130.33195541984], 31235.8358473874],
      ['in 0.06 0.03 70.53 | miterFlange 2 lines', 'p.units("in");p.sheet(0.06,0.03,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.sketch("Right",0).line(0,0.06,0.199987948541,0.625689685639).line(0.199987948541,0.625689685639,0.699987948541,0.625689685639).end().miterFlange([[2.5,0.06,0],[5,0.06,1.5]],{});',
        [16, 4, 4.09036076326967, 6.09036076326967, 24.2062397850931, 16.2302713346846, 107.440632990318, 44.5865841842573], 1.45858241879048],
      ['in 0.06 0.06 60.005 | miterFlange 2 lines', 'p.units("in");p.sheet(0.06,0.06,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.sketch("Right",0).line(0,0.06,0.299954653874,0.579641420231).line(0.299954653874,0.579641420231,0.799954653874,0.579641420231).end().miterFlange([[2.5,0.06,0],[5,0.06,1.5]],{});',
        [16, 4, 4.07311424681661, 6.07311424681661, 24.2151876417558, 16.3984312976359, 107.810811356529, 44.6517079990817], 1.45827574557582],
      ['in 0.06 0.24 36.87 | 90 right then hair front inside', 'p.units("in");p.sheet(0.06,0.24,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(0.9,[[5,0.06,1.5]],{position:"inside"});p.flange(0.9,[[2.5,0.06,0]],{"angle":36.87,"position":"inside"});',
        [6, 2, 3.89142917128323, 6.01846014145816, 22.2450975294057, 7.7, 31.0849211227128, 20.6864605613559], 1.33637701192262],
      ['in 0.06 0.24 36.87 | hem front, hair flange right', 'p.units("in");p.sheet(0.06,0.24,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.hem(0.4,[[2.5,0.06,0]],{});p.flange(0.9,[[5,0.06,1.5]],{"angle":36.87,"position":"inside","startOffset":0.6});',
        [6, 2, 3.45506193585862, 5.89142917128323, 19.4147396903728, 7.4, 29.9799450527685, 20.7824725263835], 1.16861089338966],
      ['mm 2 2.5 56.25 | normal cut across the bend', 'p.units("mm");p.sheet(2,2.5,0.44);p.sketch("Top").rect(0,-76.2,127,76.2).end().baseFlange();p.flange(22.86,[[63.5,2,0]],{"angle":56.25,"position":"inside"});p.sketch("Top",2).circle(63.5,-0.508,6.35).end().cut("through",{both:true,normalCut:true});',
        [52, 1, 98.6366498527371, 127, 12322.959627796, 127, 6031.29078896463, 230.764494725584], 24672.4550616381],
      ['in 0.06 0.06 60.005 | through cut across the bend', 'p.units("in");p.sheet(0.06,0.06,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(0.9,[[2.5,0.06,0]],{"angle":60.005,"position":"inside"});p.sketch("Top",0.06).circle(2.5,-0.02,0.25).end().cut(null,{through:true,both:true});',
        [47, 1, 3.88656235926404, 5, 19.1055208372972, 5, 214.732672937906, 9.11784751719762], 1.14876113112924],
      ['in 0.06 0.12 48.19 | miterFlange gap offsets', 'p.units("in");p.sheet(0.06,0.12,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.sketch("Right",0).line(0,0.06,0.399997542122,0.50721579388).end().miterFlange([[2.5,0.06,0],[5,0.06,1.5],[2.5,0.06,3]],{miterGap:0.02,startOffset:0.3,endOffset:0.4});',
        [20, 3, 4.07060630431303, 5.53530315215651, 21.8385463371104, 11.8856614604427, 100.602508649016, 28.8959090699523], 1.31587393499468],
      ['in 0.06 0.24 36.87 | 90 tray three, then hair front', 'p.units("in");p.sheet(0.06,0.24,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(0.8,[[0,0.06,1.5],[5,0.06,1.5],[2.5,0.06,3]],{"position":"inside"});p.flange(0.8,[[2.5,0.06,0]],{"angle":36.87,"position":"inside"});',
        [12, 4, 4.70988931274139, 6.83692028291632, 28.3299444436902, 15.1317157287525, 61.3465425173748, 40.9800357396446], 1.69870550491162]
    ];
    test('rfRJ: review 4: at such angles the flat and the volume are the ones the code before this lane gave, wherever its solid was sound (numbers from main): a Corner Relief on two such flanges, a hole in the wall of one, a Jog from a sketch line with Fix projected length, a Miter Flange with a two-line profile (two bends an edge; it had teeth 0.5 x 0.18 mm on the blank and two open inch solids), such a flange beside a 90 degree one, a hem or a tray made before it, a Normal Cut and a through cut across the bend, a Miter Flange with a gap and offsets: closed, nothing said, the outline, the bend lines and the blank within 1e-9, the volume within 1e-9 of itself', function () {
      var n = 0;
      RJ_MAIN.forEach(function (c) {
        var r = rfRJflat(c[1]), k = /^mm/.test(c[0]) ? 25.4 : 1, g = rfRJsig(r.flat), w = c[2], label = c[0];
        noErrors({ errors: r.build.errors });
        assert(r.open === 0, label + ': ' + r.open + ' open edges (main: closed)');
        assert(!r.flat.warnings.length, label + ': ' + r.flat.warnings.join(' | '));
        assert(g[0] === w[0] && g[1] === w[1], label + ': ' + g[0] + ' outline points and ' + g[1] + ' bends (main: ' + w[0] + ' and ' + w[1] + ')');
        near(g[2], w[2], 1e-9 * k, label + ': blank');
        near(g[3], w[3], 1e-9 * k, label + ': blank');
        near(g[4], w[4], 2e-9 * k * (w[2] + w[3]), label + ': area of the outlines');
        near(g[5], w[5], 1e-9 * k * (1 + w[1]), label + ': length of the bend lines');
        near(g[6], w[6], 2e-9 * k * w[0], label + ': outline points');
        near(g[7], w[7], 4e-9 * k * (1 + w[1]), label + ': bend line ends');
        nearRel(K.massProps(r.mesh).volume, c[3], 1e-9, label + ': volume');
        rfRJrecs(r).forEach(function (rec) { assert(rec.Rn === undefined, label + ': a record with Rn ' + rec.Rn); });
        n++;
      });
      return n + ' parts as on main';
    });

    test('rfRJ: review 4: such a flange made after a 90 degree side flange (Material Inside on the right edge, then the 36.87, 53.13 or 48.19 degree one on the front edge) is built once, placed by the radius asked: its bend line is where the asked radius puts it within 1e-10 (a second try moved it up to 1.5e-5 in on 34 of 705 parts), the blank base - setback + allowance + wall, the allowance and radius the asked ones; an open solid is said', function () {
      var said = [];
      assert(K.smWhole.retry === undefined, 'K.smWhole.retry is back');
      [['in', 0.06, 0.24, 36.87], ['in', 0.06, 0.09, 53.13], ['in', 0.06, 0.12, 48.19]].forEach(function (c) {
        var T = c[1], R = c[2], A = c[3], Ar = A * Math.PI / 180, sA = Math.sin(Ar), cA = Math.cos(Ar), label = c.join(' ');
        var r = rfRJflat(rfRJbase('in', T, R) + 'p.flange(0.9,[[5,' + T + ',1.5]],{position:"inside"});p.flange(0.9,[[2.5,' + T + ',0]],{angle:' + A + ',position:"inside"});');
        noErrors({ errors: r.build.errors });
        assert(r.flat.bends.length === 2, label + ': ' + r.flat.bends.length + ' bends');
        var open = rfRJsaid(r, label);
        rfRJasked(r, R, A, label);
        var BA = Ar * (R + 0.44 * T), BA90 = Math.PI / 2 * (R + 0.44 * T), shift = ((R + T) - R * cA) / sA, d = rfRJdims(r.flat);
        near(d[0], 3 - shift + BA + 0.9, 1e-10, label + ': blank across the ' + A + ' degree flange');
        near(d[1], 5 - (R + T) + BA90 + 0.9, 1e-10, label + ': blank across the 90 degree flange');
        var bd = r.flat.bends.filter(function (x) { return Math.abs(x.angle - A) < 1e-9; })[0];
        assert(bd && bd.R === R, label + ': the flat\'s bend radius is ' + (bd && bd.R));
        near(bd.ba, BA, 1e-12, label + ': bend allowance');
        // the bend line: BA / 2 past the base's edge, which the asked radius trims `shift` back
        var y = Math.min(Math.abs(bd.a[1] - r.flat.bbox.min[1]), Math.abs(bd.a[1] - r.flat.bbox.max[1])), off = Math.abs(y - (0.9 + BA / 2));
        assert(off < 1e-10, label + ': the bend line is ' + off.toExponential(2) + ' from its place');
        said.push(label + ': ' + (open ? open + ' open edges, said' : 'closed'));
      });
      return said.join('; ');
    });

    // two flats are alike: as many bends, each UP or DOWN as the other's, the bend lines as long and the blank as large
    // within tol, the outlines' area within half a percent
    function rfRJalike(a, b, tol, label) {
      assert(a.bends.length === b.bends.length, label + ': ' + a.bends.length + ' bends, ' + b.bends.length + ' beside the angle');
      a.bends.forEach(function (x, i) {
        assert(x.up === b.bends[i].up, label + ': bend ' + (i + 1) + ' is ' + (x.up ? 'UP' : 'DOWN') + ', ' + (b.bends[i].up ? 'UP' : 'DOWN') + ' beside the angle');
        near(rfRJlen(x), rfRJlen(b.bends[i]), tol, label + ': bend line ' + (i + 1));
      });
      var da = rfRJdims(a), db = rfRJdims(b), sa = rfRJsig(a), sb = rfRJsig(b);
      near(da[0], db[0], tol, label + ': blank'); near(da[1], db[1], tol, label + ': blank');
      assert(a.loops.length === b.loops.length, label + ': ' + a.loops.length + ' outlines, ' + b.loops.length + ' beside the angle');
      nearRel(sa[4], sb[4], 5e-3, label + ': area of the outlines');
    }
    test('rfRJ: review 4: no part with such a bend has a wrong flat and nothing said: 8 radius / thickness / angle sets, inches and millimetres, 15 kinds of part (mitred pairs, a tray, the flange after and before a 90 degree one, beside a hem, an edge Jog, a Sketched Bend, a Jog from a line, two Sketched Bends, Miter Flanges of one and two lines, holes beside the bends, a flange on part of its edge with reliefs): no rebuild error, every bend recorded with the radius asked, the flat with as many bends as the part, every full-edge bend line as long as its bend, and the whole flat like the flat of the same part 0.31 degrees further (bends, UP / DOWN, bend lines, blank, area); the solid may be open, and then the flat says so with K.meshQuality\'s count', function () {
      var n = 0, open = 0, noRef = 0;
      RJ_HAIR.concat([['in', 0.06, 0.06, 60.005]]).forEach(function (c) {
        var u = c[0], T = c[1], R = c[2], k = u === 'mm' ? 25.4 : 1, base = rfRJbase(u, T, R);
        function h(x) { return rfRJn(x * k); }
        var fr = '[' + h(2.5) + ',' + T + ',0]', ri = '[' + h(5) + ',' + T + ',' + h(1.5) + ']', bk = '[' + h(2.5) + ',' + T + ',' + h(3) + ']', le = '[0,' + T + ',' + h(1.5) + ']';
        var line = 'p.sketch("Top",' + T + ').line(' + h(1.5) + ',' + h(-3) + ',' + h(1.5) + ',0).end()', line2 = 'p.sketch("Top",' + T + ').line(' + h(1.5) + ',' + h(-3) + ',' + h(1.5) + ',0).line(' + h(3.5) + ',' + h(-3) + ',' + h(3.5) + ',0).end()';
        // [what, bends, full-edge bend lines?, script of the angle]
        function kinds(A) {
          var Ar = A * Math.PI / 180, ca = Math.cos(Ar), sa = Math.sin(Ar), y1 = rfRJn(T + 0.6 * k * sa);
          function fl(L, edges, o) { return 'p.flange(' + h(L) + ',[' + edges.join(',') + '],{angle:' + A + (o || '') + '});'; }
          return [
            ['pair inside', 2, false, fl(0.9, [fr, ri], ',position:"inside"')],
            ['pair bend outside, mitred with a gap', 2, false, fl(0.9, [fr, ri], ',position:"bendOutside",miter:true,miterGap:' + h(0.02))],
            ['tray inside', 4, false, fl(0.7, [fr, ri, bk, le], ',position:"inside"')],
            ['after a 90 on the right, inside', 2, false, 'p.flange(' + h(0.9) + ',[' + ri + '],{position:"inside"});' + fl(0.9, [fr], ',position:"inside"')],
            ['after a 90 on the right, bend outside', 2, true, 'p.flange(' + h(0.9) + ',[' + ri + '],{position:"bendOutside"});' + fl(0.9, [fr], ',position:"bendOutside"')],
            ['before a 90 on the right, outside', 2, false, fl(0.9, [fr], ',position:"outside"') + 'p.flange(' + h(0.9) + ',[' + ri + '],{position:"outside"});'],
            ['beside a hem on the back', 2, true, 'p.hem(' + h(0.4) + ',[' + bk + '],{});' + fl(0.9, [fr], ',position:"bendOutside"')],
            ['edge Jog', 2, true, 'p.jog(' + h(0.5) + ',' + h(0.75) + ',[' + fr + '],{angle:' + A + '});'],
            ['Sketched Bend', 1, true, line + '.sketchedBend(' + A + ',{});'],
            ['Jog from a line', 2, true, line + '.jog(' + h(0.5) + ',{angle:' + A + '});'],
            ['two Sketched Bends', 2, true, line2 + '.sketchedBend(' + A + ',{});'],
            ['Miter Flange round four edges', 4, false, 'p.sketch("Right",0).line(0,' + T + ',' + h(0.6 * ca) + ',' + y1 + ').end().miterFlange([' + fr + ',' + ri + ',' + bk + ',' + le + '],{gap:' + h(0.02) + '});'],
            ['Miter Flange of two lines on two edges', 4, false, 'p.sketch("Right",0).line(0,' + T + ',' + h(0.6 * ca) + ',' + y1 + ').line(' + h(0.6 * ca) + ',' + y1 + ',' + h(0.6 * ca + 0.5) + ',' + y1 + ').end().miterFlange([' + fr + ',' + ri + '],{});'],
            ['holes beside the bends, three flanges', 3, true, 'p.sketch("Top").circle(' + h(0.6) + ',' + h(-0.5) + ',' + h(0.15) + ').circle(' + h(4.4) + ',' + h(-2.4) + ',' + h(0.2) + ').circle(' + h(2.5) + ',' + h(-1.5) + ',' + h(0.25) + ').end().extrude(' + h(1) + ',{cut:true,throughAll:true,both:true});' + [fr, bk, le].map(function (e) { return fl(0.6, [e], ',position:"bendOutside"'); }).join('')],
            ['part of the edge, Obround relief', 1, false, fl(0.9, [fr], ',position:"inside",startOffset:' + h(0.8) + ',endOffset:' + h(1.1) + ',relief:"obround"')]
          ];
        }
        var at = kinds(c[3]), beside = kinds(rfRJn(c[3] + 0.31));
        at.forEach(function (kd, i) {
          var label = c.join(' ') + ' ' + kd[0], q = rfRJflat(base + beside[i][3]);
          // the part 0.31 degrees further is the reference: it must be a sound one
          if (q.open || q.flat.warnings.length || Object.keys(q.build.errors).length || q.flat.bends.length !== kd[1]) { noRef++; return; }
          var r = rfRJflat(base + kd[3]);
          noErrors({ errors: r.build.errors });
          rfRJasked(r, R, c[3], label);
          assert(r.flat.bends.length === kd[1], label + ': ' + r.flat.bends.length + ' bends in the flat, ' + kd[1] + ' in the part');
          if (kd[2]) r.flat.bends.forEach(function (bd) {
            var id = String(bd.id || '').split(':'), rec = id.length === 2 && r.build.flanges[id[0]] ? r.build.flanges[id[0]][+id[1]] : null;
            assert(rec && rec.len > 0, label + ': a bend line without its record (' + bd.id + ')');
            near(rfRJlen(bd), rec.len, 1e-9 * k, label + ': bend line against its bend');
          });
          rfRJalike(r.flat, q.flat, 0.02 * k, label);
          if (rfRJsaid(r, label)) open++;
          n++;
        });
      });
      assert(n >= 100, 'only ' + n + ' parts had a sound part beside them (' + noRef + ' had none)');
      assert(open >= 5, 'only ' + open + ' open solids: the sweep no longer meets what it is for');
      return n + ' parts right, ' + open + ' of them open and said so; ' + noRef + ' without a sound part beside them';
    });

    test('rfRJ: review 4: a perforated panel (120 holes, T .06, R .075, four separate flanges) at 56.25 degrees against 56: the rebuild asks K.meshQuality nothing (a second try asked it once a flange: 25 of 27 s) and takes no more than twice as long and a quarter of a second (the whole-face reader took 5 s a rebuild on a top face in pieces: it now holds a group by its box); the flat has the four bend lines as long as their edges and says how many edges are open', function () {
      function panel(A) {
        var s = 'p.units("in");p.sheet(0.06,0.075,0.44);p.sketch("Top").rect(0,-3.6,4.2,3.6).end().baseFlange();var sk=p.sketch("Top",0.06);for(var i=0;i<12;i++)for(var j=0;j<10;j++)sk.circle(0.45+i*0.3,-(0.45+j*0.3),0.08);sk.end().cut(null,{through:true});';
        [[2.1, 0.06, 0], [4.2, 0.06, 1.8], [2.1, 0.06, 3.6], [0, 0.06, 1.8]].forEach(function (e) { s += 'p.flange(0.5,[' + JSON.stringify(e) + '],{angle:' + A + ',position:"bendOutside"});'; });
        return s;
      }
      var calls = 0, mq = K.meshQuality;
      function timed(A) {
        var m = K.newModel('rfRJ'); K.runScript(m, panel(A));
        K.meshQuality = function () { calls++; return mq.apply(K, arguments); };
        var t = performance.now(), b;
        try { b = K.rebuild(m); } finally { K.meshQuality = mq; }
        return { model: m, build: b, ms: performance.now() - t };
      }
      var ref = timed(56), hair = timed(56.25);
      noErrors({ errors: ref.build.errors }); noErrors({ errors: hair.build.errors });
      assert(calls === 0, 'the rebuilds asked K.meshQuality ' + calls + ' times');
      assert(hair.ms < 2 * ref.ms + 250, 'rebuild at 56.25 degrees ' + Math.round(hair.ms) + ' ms, at 56 degrees ' + Math.round(ref.ms) + ' ms');
      assert(K.smHair.off(56.25 * Math.PI / 180, 0.075, 0.06) > 0 && K.smHair.off(56 * Math.PI / 180, 0.075, 0.06) === 0 && K.smHair.off(Math.PI / 2, 0.075, 0.06) === 0, 'K.smHair.off');
      var out = [];
      [ref, hair].forEach(function (x, i) {
        var mesh = K.meshFromBody(x.build.body), fl = K.flatPattern(x.model, x.build, mesh), open = K.smHair.openEdges(mesh), label = i ? '56.25 degrees' : '56 degrees';
        assert(fl.bends.length === 4, label + ': ' + fl.bends.length + ' bends');
        fl.bends.map(rfRJlen).sort().forEach(function (L, j) { near(L, [3.6, 3.6, 4.2, 4.2][j], 1e-9, label + ': bend line'); });
        var w = fl.warnings.filter(function (s) { return /solid is not closed/.test(s); });
        assert(fl.warnings.length === w.length && w.length === (open ? 1 : 0), label + ': ' + open + ' open edges, the flat says: ' + (fl.warnings.join(' | ') || 'nothing'));
        if (open) assert(w[0].indexOf('(' + open + ' open edge') > 0 && /Edge-Flange/.test(w[0]), label + ': ' + w[0]);
        if (!i) assert(open === 0, label + ': ' + open + ' open edges');
        out.push(label + ': rebuild ' + Math.round(x.ms) + ' ms, ' + open + ' open edges');
      });
      return out.join('; ');
    });

    test('rfRJ: review 3: the bend check of the flat asks the solid a few points a bend; each was a pass through every triangle of the part (8 to 12 % of the flat\'s time on a perforated panel with four flanges). K.smProbes.box answers as the plain ray test does (3 000 points in and around a panel of 150 holes with four flanges) and a flat of that panel tests under 2 % of the panel\'s triangles a probe', function () {
      var s = 'p.units("in");p.sheet(0.0598,0.0598,0.44);p.sketch("Top").rect(0,-8,12,8).end().baseFlange();var sk=p.sketch("Top");for(var i=0;i<15;i++)for(var j=0;j<10;j++)sk.circle(0.9+0.72*i,-(0.9+0.68*j),0.2);sk.end().extrude(1,{cut:true,throughAll:true,both:true});' +
        '[[6,0.0598,0],[12,0.0598,4],[6,0.0598,8],[0,0.0598,4]].forEach(function(e){p.flange(0.8,[e],{position:"inside"});});';
      var r = rfRJflat(s), body = r.build.body, box = K.smProbes.box(body), few = K.smProbes.few(body), tris = 0, bad = 0, inside = 0, seed = 7;
      noErrors({ errors: r.build.errors });
      assert(r.flat.bends.length === 4 && !r.flat.warnings.length, r.flat.bends.length + ' bends, ' + r.flat.warnings.join(' | '));
      body.polygons.forEach(function (pg) { tris += pg.vertices.length - 2; });
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (var i = 0; i < 3000; i++) {
        var P = [-1 + 14 * rnd(), i % 3 ? 0.0598 * rnd() : -0.3 + 1.4 * rnd(), -1 + 10 * rnd()], a = box(P);
        if (a !== few(P)) bad++;
        if (a) inside++;
      }
      assert(bad === 0, bad + ' of 3000 points answered differently');
      assert(inside > 300 && inside < 2700, inside + ' of 3000 points inside: the points do not try the part');
      var st = K.smProbes.stats, p0 = st.probes, t0 = st.tris;
      K.flatPattern(r.model, r.build, r.mesh);
      var probes = st.probes - p0, share = probes ? (st.tris - t0) / probes / tris : 1;
      assert(probes >= 8, 'the flat asked ' + probes + ' points');
      assert(share < 0.02, 'a probe tested ' + (100 * share).toFixed(2) + ' % of the ' + tris + ' triangles');
      return probes + ' probes, ' + (100 * share).toFixed(3) + ' % of ' + tris + ' triangles each; ' + inside + ' of 3000 points inside';
    });
    // Review 5: a cut made after the bend, across it. bendSurfaceNotches unrolls the bend's facets by angle, and the
    // angle is not linear along a facet's chord: a rim vertex in the middle of the next polygon's edge (a T-junction)
    // was unrolled up to 6e-4 of the facet's width off that edge. Under the merge's weld (1e-4) the two were one; on a
    // facet over about 0.15 wide (any millimetre part, an inch bend of R .5 and more) a sliver stayed, the hole's loop
    // crossed itself, and whether the hole was kept hung on where one "interior" point of that loop fell: a through
    // hole across the bend missing from the flat, nothing said (at R = 1.25 T on this lane's nine chords, at other
    // radii on main: T 6 R 6 at 135 degrees, T 5 R 15, T 4 R 8), or in the flat with a hairline slit running from it along
    // the bend (main, T 4 R 5: 4.4 mm long). The same part typed in inches is the oracle.
    function rfRJarea(L) { var a = 0; for (var i = 0; i < L.length; i++) { var p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); }
    // a loop that does not cross itself (edges that do not share a vertex)
    function rfRJsimple(L) {
      function side(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
      for (var i = 0; i < L.length; i++) for (var j = i + 2; j < L.length; j++) {
        if (!i && j === L.length - 1) continue;
        var a = L[i], b = L[(i + 1) % L.length], c = L[j], d = L[(j + 1) % L.length];
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return false;
      }
      return true;
    }
    // c = [T, R, angle, position, hole centre inside the edge, hole radius, size factor], all in mm; u: the document's unit
    function rfRJacross(c, u) {
      var k = (u === 'in' ? 1 / 25.4 : 1) * (c[6] || 1);
      function h(x) { return +(x * k).toPrecision(12); }
      var s = 'p.units("' + u + '");p.sheet(' + h(c[0]) + ',' + h(c[1]) + ',0.44);p.sketch("Top").rect(0,' + h(-80) + ',' + h(120) + ',' + h(80) + ').end().baseFlange();' +
        'p.flange(' + h(25) + ',[[' + h(60) + ',' + h(c[0]) + ',0]],{"angle":' + c[2] + ',"position":"' + c[3] + '"});p.sketch("Top",' + h(c[0]) + ').circle(' + h(60) + ',' + h(-c[4]) + ',' + h(c[5]) + ').end().cut(null,{through:true,both:true});';
      var r = rfRJbuild(s), fl = K.flatPattern(r.model, r.build, r.mesh), Ls = fl.loops.map(function (L) { return L.points || L; }), blank = rfRJarea(Ls[0]);
      Ls.slice(1).forEach(function (L) { blank -= rfRJarea(L); });
      // (the bend runs along the flat's x: how far each hole reaches along it, in mm at size 1)
      var wide = Ls.slice(1).map(function (L) { var x0 = Infinity, x1 = -Infinity; L.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }); return (x1 - x0) / k; });
      return { r: r, flat: fl, loops: Ls, outline: rfRJarea(Ls[0]) / (k * k), blank: blank / (k * k), holes: Ls.slice(1).map(function (L) { return rfRJarea(L) / (k * k); }), wide: wide };
    }
    // Review 6 (the head's decision): the hole the flat draws for a cut across a bend is one surface's outline, chosen as
    // on main; the true outline (at mid-thickness) is not built. So the flat SAYS when the cut's openings on the two
    // surfaces of the bend and the hole drawn disagree (K.flatCutAcross: by more than 20 % of the largest and 0.05 T2).
    // rfRJcut(flat) -> { cut: the warnings of that kind, rest: every other warning, mm2: the areas they name, in mm2,
    // outside / inside: the two openings the first one names (0 for "none") }
    function rfRJcut(flat) {
      var o = { cut: [], rest: [], mm2: [], outside: null, inside: null };
      function mm2(n, u) { return +n * (u === 'in' ? 645.16 : 1); }
      flat.warnings.forEach(function (w) { (/cuts? cross(es)? .*at an angle to the sheet or only part of the way through it/.test(w) ? o.cut : o.rest).push(w); });
      o.cut.forEach(function (w) { w.replace(/([\d.]+) (mm|in)²/g, function (all, n, u) { o.mm2.push(mm2(n, u)); return all; }); });
      if (o.cut.length) {
        var a = /(none|([\d.]+) (mm|in)²) on the outside of the bend and (none|([\d.]+) (mm|in)²) on the inside[.,] /.exec(o.cut[0]);
        if (a) { o.outside = a[2] ? mm2(a[2], a[3]) : 0; o.inside = a[5] ? mm2(a[5], a[6]) : 0; }
      }
      return o;
    }
    // the two documents of one part say the same: as many warnings, the same areas (three digits each)
    function rfRJsameSaid(a, b, label) {
      var x = rfRJcut(a), y = rfRJcut(b);
      assert(x.cut.length === y.cut.length && x.mm2.length === y.mm2.length, label + ': ' + x.cut.length + ' cut warnings in mm, ' + y.cut.length + ' in inches: ' + x.cut.concat(y.cut).join(' | '));
      x.mm2.forEach(function (v, i) { assert(Math.abs(v - y.mm2[i]) <= 0.012 * Math.max(v, y.mm2[i]), label + ': the warning names ' + v + ' mm2 in the millimetre document and ' + y.mm2[i].toFixed(4) + ' in the inch one'); });
      return x;
    }
    test('rfRJ: review 5: a through hole cut across a bend is in the flat, and the same part gives the same flat in a millimetre and an inch document (T 4 R 5, 90 degrees: no hole in mm; T 3 R 3.75, 135 degrees: no hole; T 6 R 6, T 5 R 15, T 4 R 8 the same on the code before this lane; 133 mm2 of blank too many)', function () {
      var cases = [[4, 5, 90, 'inside', -1, 4.5], [3, 3.75, 135, 'inside', 6, 3], [6, 6, 135, 'inside', 9, 6], [5, 15, 90, 'inside', -2.5, 6], [4, 8, 90, 'outside', -4, 3],
        [4, 12, 45, 'inside', 6, 3], [4, 12, 135, 'bendOutside', -4, 6, 4], [6, 12, 90, 'outside', -4, 4.5, 4]], out = [];
      cases.forEach(function (c) {
        var label = 'T ' + c[0] + ' R ' + c[1] + ' ' + c[2] + ' deg ' + c[3] + ', hole r ' + c[5] + ' at ' + c[4] + (c[6] ? ', x ' + c[6] : ''), mm = rfRJacross(c, 'mm'), inch = rfRJacross(c, 'in');
        [mm, inch].forEach(function (x, i) {
          var u = i ? ' (in)' : ' (mm)';
          noErrors({ errors: x.r.build.errors });
          assert(K.meshQuality(x.r.mesh).openEdges === 0, label + u + ': the solid is open');
          // (review 6) each of these holes goes straight down across the bend: the flat says so, once, and nothing else
          var said = rfRJcut(x.flat);
          assert(said.cut.length === 1 && !said.rest.length, label + u + ': ' + (x.flat.warnings.join(' | ') || 'no warning'));
          x.loops.forEach(function (L, j) { assert(rfRJsimple(L), label + u + ': loop ' + j + ' of the flat crosses itself'); });
          // no hairline slit running from the hole along the bend (T 4 R 5 on the code before this lane: a hole 13.1 mm wide for a 9 mm cut)
          x.wide.forEach(function (w) { assert(w <= 2 * c[5] + 0.02, label + u + ': a hole of the flat is ' + w.toFixed(3) + ' mm wide along the bend for a cut ' + 2 * c[5] + ' wide'); });
          // the cut is in the flat: a hole, or a notch in the outline
          assert(x.holes.length || x.loops[0].length > 4, label + u + ': the flat has no hole and a plain outline (blank ' + x.blank.toFixed(3) + ' mm2)');
        });
        assert(mm.loops.length === inch.loops.length, label + ': ' + mm.loops.length + ' loops in mm, ' + inch.loops.length + ' in inches');
        near(mm.blank, inch.blank, 0.05, label + ': blank area in mm2, the millimetre document against the inch one');
        rfRJsameSaid(mm.flat, inch.flat, label);
        out.push(label + ': ' + mm.blank.toFixed(3));
      });
      // the reviewer's part: a hole of about the size OpenCascade's true cylinder gives (45.34), not none
      var a = rfRJacross(cases[0], 'mm');
      assert(a.holes.length === 1 && a.holes[0] > 44.4 && a.holes[0] < 45.6, 'T 4 R 5: holes ' + JSON.stringify(a.holes));
      return out.join('; ');
    });
    test('rfRJ: review 6: a hole straight down across a 135 degree bend takes 1.7 mm2 of the bend\'s inside surface and 62 mm2 of its outside one. Which outline the flat draws is chosen as on main (the tracked surface\'s where the other one\'s middle point lies in it: 1.74 mm2 at R = 1.24 T, the small mark at 1.25 T, 61.08 at 1.26 T: the numbers main gives for the part typed in inches), in millimetres as in inches, and every one of the three flats says that the cut crosses the bend at an angle with the two openings (a rule that drew the larger one instead cut a counterbore through at the counterbore\'s size); a Normal Cut says nothing', function () {
      var want = [[1.736, 0.02], [1.2, 0.9], [61.078, 0.05]], got = [];
      [3.1, 3.125, 3.15].forEach(function (R, i) {
        var c = [2.5, R, 135, 'inside', 2, 6], x = rfRJacross(c, 'mm'), y = rfRJacross(c, 'in');
        [x, y].forEach(function (z, j) {
          var u = 'R ' + R + (j ? ' (in)' : ' (mm)'), said = rfRJcut(z.flat);
          noErrors({ errors: z.r.build.errors });
          assert(z.holes.length === 1, u + ': ' + z.holes.length + ' holes');
          near(z.holes[0], want[i][0], want[i][1], u + ': the hole of the flat in mm2 (main\'s, the part typed in inches)');
          assert(rfRJsimple(z.loops[1]), u + ': the hole\'s loop crosses itself');
          assert(z.wide[0] <= 12.02, u + ': the hole is ' + z.wide[0].toFixed(3) + ' mm wide along the bend for a cut 12 wide');
          assert(said.cut.length === 1 && !said.rest.length, u + ': ' + (z.flat.warnings.join(' | ') || 'no warning'));
          // it names the flange and the two openings: about 61 to 62 mm2 outside, under 2 inside
          assert(said.cut[0].indexOf('Edge-Flange1') > 0 && said.outside > 60 && said.outside < 63.5 && said.inside != null && said.inside < 2, u + ': ' + said.cut[0]);
        });
        near(x.holes[0], y.holes[0], 0.01, 'R ' + R + ': the hole in the millimetre document against the inch one');
        rfRJsameSaid(x.flat, y.flat, 'R ' + R);
        got.push(x.holes[0].toFixed(3));
      });
      // a Normal Cut: both openings are the same hole, the tracked one is drawn (no stair of the far surface's facets), nothing said
      var nc = 'p.units("mm");p.sheet(2,2,0.44);p.sketch("Top").rect(0,-80,120,80).end().baseFlange();p.flange(25,[[60,2,0]],{"angle":90,"position":"inside"});p.sketch("Top",2).circle(60,-1,5).end().cut("through",{both:true,normalCut:true});';
      var r = rfRJbuild(nc), fl = K.flatPattern(r.model, r.build, r.mesh), pts = 0;
      noErrors({ errors: r.build.errors });
      fl.loops.forEach(function (L) { L = L.points || L; pts += L.length; assert(rfRJsimple(L), 'Normal Cut: a loop of the flat crosses itself'); });
      assert(pts < 120, 'Normal Cut: ' + pts + ' points in the flat (a stair along the strip)');
      assert(!fl.warnings.length, 'Normal Cut: ' + fl.warnings.join(' | '));
      return got.join(', ') + ' mm2, each warned; Normal Cut flat ' + pts + ' points, nothing said';
    });
    test('rfRJ: review 5: a flange the flat does not hold is named, also on a solid that is not closed (a strip with a slot and four 56.25 degree flanges, T .048, R .06: the fourth flange is in the solid and was missing from the flat with only the general "not closed" warning; the point test answers "air" at a quarter of the angle along a bend whose start is cracked)', function () {
      var Wd = 10.855, Hd = 1.3, T = 0.048, s = 'p.units("in");p.sheet(' + T + ',0.06,0.5);p.sketch("Top").rect(0,' + (-Hd) + ',' + Wd + ',' + Hd + ').end().baseFlange();' +
        'p.sketch("Top",' + T + ').slot(' + (Wd * 0.25) + ',' + (-Hd * 0.3) + ',' + (Wd * 0.6) + ',' + (-Hd * 0.7) + ',0.1).end().cut(null,{through:true});';
      [[Wd / 2, T, Hd], [Wd, T, Hd / 2], [0, T, Hd / 2], [Wd / 2, T, 0]].forEach(function (e) { s += 'p.flange(0.3,[' + JSON.stringify(e) + '],{angle:56.25,position:"bendOutside"});'; });
      var r = rfRJflat(s), n = 0, named = 0;
      noErrors({ errors: r.build.errors });
      Object.keys(r.build.flanges).forEach(function (id) {
        r.build.flanges[id].forEach(function (rec, j) {
          n++;
          if (r.flat.bends.some(function (x) { return x.id === id + ':' + j; })) return;
          var f = r.model.features.filter(function (g) { return String(g.id) === String(id); })[0], nm = f && f.name;
          assert(r.flat.warnings.some(function (w) { return /is not in the flat pattern/.test(w) && (!nm || w.indexOf(nm) >= 0); }), (nm || 'flange ' + id) + ' has no bend line in the flat and the flat does not name it: ' + r.flat.warnings.join(' | '));
          named++;
        });
      });
      assert(n === 4, n + ' flange records');
      // every bend the flat does hold is as long as its edge
      r.flat.bends.forEach(function (bd) { var L = rfRJlen(bd); assert(Math.abs(L - Wd) < 1e-6 || Math.abs(L - Hd) < 1e-6, 'a bend line ' + L + ' long'); });
      return r.flat.bends.length + ' of 4 bends in the flat, ' + named + ' named as missing; ' + K.meshQuality(r.mesh).openEdges + ' open edges';
    });
    // c = a part script; -> { r, flat, holes: [area, width along x, width along y] of each hole of the flat, said }
    function rfRJholes(script) {
      var r = rfRJbuild(script), fl = K.flatPattern(r.model, r.build, r.mesh), Ls = fl.loops.map(function (L) { return L.points || L; });
      noErrors({ errors: r.build.errors });
      return { r: r, flat: fl, loops: Ls, said: rfRJcut(fl), holes: Ls.slice(1).map(function (L) {
        var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        L.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
        return [rfRJarea(L), x1 - x0, y1 - y0];
      }) };
    }
    test('rfRJ: review 6: a counterbored through hole on a bend (T .125, R .25, a 90 degree flange; a .125 through hole, a .300 counterbore from the outside .6 T deep) leaves the laser the through hole, as on main: .01803 in2, .1250 x .1869 (was cut at the counterbore\'s size, .06137 in2, .3000 x .2722, nothing said), and the flat says that the cut is not the same on both sides of the bend, with both openings; the same part typed in millimetres gives the same hole and the same warning', function () {
      function part(u) {
        var k = u === 'mm' ? 25.4 : 1;
        function h(x) { return +(x * k).toPrecision(12); }
        return 'p.units("' + u + '");p.sheet(' + h(0.125) + ',' + h(0.25) + ',0.44);p.sketch("Top").rect(0,' + h(-3) + ',' + h(3) + ',' + h(3) + ').end().baseFlange();p.flange(' + h(1.5) + ',[[' + h(1.5) + ',' + h(0.125) + ',0]],{angle:90,position:"bendOutside"});' +
          'p.sketch("Top",' + h(0.1) + ').circle(' + h(1.5) + ',' + h(0.13125) + ',' + h(0.15) + ').end().cut(' + h(0.4) + ',{reverse:true});p.sketch("Top",' + h(0.125) + ').circle(' + h(1.5) + ',' + h(0.13125) + ',' + h(0.0625) + ').end().cut(null,{through:true,both:true});';
      }
      var out = [], flats = {};
      ['in', 'mm'].forEach(function (u) {
        var k = u === 'mm' ? 25.4 : 1, x = rfRJholes(part(u));
        flats[u] = x.flat;
        assert(K.meshQuality(x.r.mesh).openEdges === 0, u + ': the solid is open');
        assert(x.holes.length === 1, u + ': ' + x.holes.length + ' holes in the flat');
        near(x.holes[0][0] / (k * k), 0.01803, 2e-5, u + ': the hole\'s area in in2 (main: .01803; the counterbore\'s outline is .06137)');
        near(Math.min(x.holes[0][1], x.holes[0][2]) / k, 0.125, 2e-4, u + ': the hole\'s width along the bend, in');
        near(Math.max(x.holes[0][1], x.holes[0][2]) / k, 0.1869, 5e-4, u + ': the hole\'s length across the bend, in');
        assert(x.said.cut.length === 1 && !x.said.rest.length, u + ': ' + (x.flat.warnings.join(' | ') || 'no warning'));
        assert(x.said.cut[0].indexOf('the bend of Edge-Flange1') > 0, u + ': ' + x.said.cut[0]);
        // the counterbore's opening on the outside of the bend (.0583 in2 of the bend's surface), the through hole's on the inside
        near(x.said.outside / 645.16, 0.0583, 0.001, u + ': the opening on the outside the warning names, in2');
        near(x.said.inside / 645.16, 0.018, 0.0004, u + ': the opening on the inside the warning names, in2');
        assert(/On the bend, the flat pattern shows the [\d.]+ (mm|in)² opening; check the flat before cutting, or make the cut a Normal Cut\.$/.test(x.said.cut[0]), u + ': ' + x.said.cut[0]);
        out.push(u + ' ' + (x.holes[0][0] / (k * k)).toFixed(5) + ' in2');
      });
      rfRJsameSaid(flats.mm, flats.in, 'the counterbore');
      // a counterbore whose opening on the outside of the bend happens to be as large as the through hole's on the
      // inside (63.9 and 60.8 mm2: T 4, R 6, a 6.4 hole with an 11.2 counterbore) is told by where the openings lie
      var co = rfRJholes('p.units("mm");p.sheet(4,6,0.44);p.sketch("Top").rect(0,-96,96,96).end().baseFlange();p.flange(48,[[48,4,0]],{"angle":90,"position":"bendOutside"});p.sketch("Top",3.0325030024).circle(48,3.5,5.6).end().cut(12.6325030024,{reverse:true});p.sketch("Top",4).circle(48,3.5,3.2).end().cut(null,{through:true,both:true});');
      assert(co.said.cut.length === 1 && !co.said.rest.length, 'areas alike: ' + (co.flat.warnings.join(' | ') || 'no warning'));
      assert(Math.abs(co.said.outside - co.said.inside) < 0.2 * co.said.outside && /on the inside, their edges up to [\d.]+ mm apart\. On the bend, the flat pattern shows/.test(co.said.cut[0]), 'areas alike: ' + co.said.cut[0]);
      return out.join(', ') + '; ' + rfRJcut(flats.in).cut[0];
    });
    test('rfRJ: review 6: the flat says when the hole it draws for a cut across a bend cannot be trusted (nothing was said): a round hole across a 60 degree bend in millimetres drawn as the part typed in inches draws it, 76 % over the metal the cut took (T 6, R 12); a big hole across a 120 degree bend drawn with a third of its area (T 6, R 9); a bite into the outside of a bend that the flat does not draw at all (T 6, R 6, 120 degrees); three holes on one bend are one warning, two bends with a hole each are one warning each, naming its flange', function () {
      var said = [];
      // [T, R, angle, position, hole centre inside the edge, radius], mm; the hole of the flat in mm2; the openings named, outside and inside
      [[[6, 12, 60, 'inside', 2, 3], 82.618, 31.3, 11.7], [[6, 9, 120, 'inside', 6, 9], 102.102, 286, 101], [[6, 6, 120, 'inside', -1, 9], 0, 110, 0]].forEach(function (c) {
        var label = 'T ' + c[0][0] + ' R ' + c[0][1] + ' ' + c[0][2] + ' degrees', mm = rfRJacross(c[0], 'mm'), inch = rfRJacross(c[0], 'in');
        [mm, inch].forEach(function (x, j) {
          var u = label + (j ? ' (in)' : ' (mm)'), w = rfRJcut(x.flat);
          assert(K.meshQuality(x.r.mesh).openEdges === 0, u + ': the solid is open');
          if (c[1]) { assert(x.holes.length === 1, u + ': ' + x.holes.length + ' holes'); near(x.holes[0], c[1], 0.05, u + ': the hole of the flat, mm2 (as main draws the part typed in inches)'); }
          else assert(!x.holes.length && x.loops[0].length === 4, u + ': the flat has ' + x.holes.length + ' holes and ' + x.loops[0].length + ' outline points (main: a plain blank)');
          assert(w.cut.length === 1 && !w.rest.length, u + ': ' + (x.flat.warnings.join(' | ') || 'no warning'));
          near(w.outside, c[2], 0.012 * c[2], u + ': the opening on the outside the warning names, mm2');
          near(w.inside, c[3], 0.012 * c[3] + 1e-9, u + ': the opening on the inside the warning names, mm2');
          if (!c[1]) assert(/none on the inside\. On the bend, the flat pattern shows no opening there;/.test(w.cut[0]), u + ': ' + w.cut[0]);
        });
        rfRJsameSaid(mm.flat, inch.flat, label);
        said.push(label + ': ' + rfRJcut(mm.flat).cut[0].replace(/^.*through it: /, '').replace(/; check.*$/, ''));
      });
      var pre = 'p.units("in");p.sheet(0.125,0.25,0.44);p.sketch("Top").rect(0,-3,6,3).end().baseFlange();p.flange(1.5,[[3,0.125,0]],{angle:90,position:"bendOutside"});';
      var three = rfRJcut(rfRJholes(pre + 'p.sketch("Top",0.125).circle(1.5,0.13,0.15).circle(3,0.13,0.2).circle(4.5,0.13,0.1).end().cut(null,{through:true,both:true});').flat);
      assert(three.cut.length === 1 && !three.rest.length && /^Flat pattern: 3 cuts cross the bend of Edge-Flange1 /.test(three.cut[0]), 'three holes on one bend: ' + three.cut.concat(three.rest).join(' | '));
      var two = rfRJcut(rfRJholes(pre + 'p.flange(1.5,[[3,0.125,3]],{angle:90,position:"bendOutside"});p.sketch("Top",0.125).circle(1.5,0.13,0.15).circle(4,-3.13,0.2).end().cut(null,{through:true,both:true});').flat);
      assert(two.cut.length === 2 && !two.rest.length && two.cut.some(function (w) { return /a cut crosses the bend of Edge-Flange1 /.test(w); }) && two.cut.some(function (w) { return /a cut crosses the bend of Edge-Flange2 /.test(w); }), 'a hole on each of two bends: ' + two.cut.concat(two.rest).join(' | '));
      return said.join(' | ');
    });
    test('rfRJ: review 6: the warning tells a cut at an angle from a cut square to the sheet: the same hole across the same bend warns as a plain through cut and says nothing as a Normal Cut (90 degrees Bend Outside in inches, 60, 120 and 135 degrees Material Inside in millimetres); the Normal Cut part read from STEP and bent with Insert Bends says nothing in an inch and in a millimetre document; a hole far larger than the bend (both openings alike) and a counterbore on a flat face say nothing. The threshold is K.flatCutAcross: 20 % of the largest of the three areas and 0.05 T2, or an edge of the two openings\' boxes 20 % of the box and 0.25 T apart', function () {
      assert(K.flatCutAcross && K.flatCutAcross.rel === 0.2 && K.flatCutAcross.abs === 0.05 && K.flatCutAcross.len === 0.25, 'K.flatCutAcross is ' + JSON.stringify(K.flatCutAcross));
      var n = 0;
      function pair(label, pre, sketch) {
        var th = rfRJholes(pre + sketch + '.end().cut(null,{through:true,both:true});'), nc = rfRJholes(pre + sketch + '.end().cut("through",{both:true,normalCut:true});');
        assert(th.said.cut.length === 1, label + ', through cut: ' + (th.flat.warnings.join(' | ') || 'no warning'));
        assert(!nc.flat.warnings.length, label + ', Normal Cut: ' + nc.flat.warnings.join(' | '));
        assert(K.meshQuality(nc.r.mesh).openEdges === 0, label + ', Normal Cut: the solid is open');
        n++;
        return nc;
      }
      var pre = 'p.units("in");p.sheet(0.125,0.25,0.44);p.sketch("Top").rect(0,-3,6,3).end().baseFlange();p.flange(1.5,[[3,0.125,0]],{angle:90,position:"bendOutside"});';
      var nc90 = pair('90 degrees, in', pre, 'p.sketch("Top",0.125).circle(3,0.13,0.2)');
      [[60, 6, 12, 2, 3], [120, 3, 4.5, 4, 5], [135, 2.5, 3.2, 2, 6]].forEach(function (c) {
        pair(c[0] + ' degrees, mm', 'p.units("mm");p.sheet(' + c[1] + ',' + c[2] + ',0.44);p.sketch("Top").rect(0,-80,120,80).end().baseFlange();p.flange(25,[[60,' + c[1] + ',0]],{"angle":' + c[0] + ',"position":"inside"});', 'p.sketch("Top",' + c[1] + ').circle(60,' + (-c[3]) + ',' + c[4] + ')');
      });
      // the Normal Cut part as a file: read into both units, bent with Insert Bends
      var step = Exchange.exportSTEP(nc90.r.model, nc90.r.build);
      ['in', 'mm'].forEach(function (u) {
        var k = u === 'mm' ? 25.4 : 1, imp = Exchange.importFile('rfRJ.step', step, { units: u }), m2 = Exchange.newPartFromImport(imp);
        new K.Builder(m2).insertBends([1 * k, 0.125 * k, 1.5 * k], { kFactor: 0.44, thickness: 0.125 * k });
        var b2 = K.rebuild(m2); noErrors({ errors: b2.errors });
        var ib = K.flatPattern(m2, b2, K.meshFromBody(b2.body));
        assert(ib.bends.length === 1, 'Insert Bends, ' + u + ': ' + ib.bends.length + ' bends');
        assert(!ib.warnings.length, 'Insert Bends, ' + u + ': ' + ib.warnings.join(' | '));
        near(K.flatPattern(nc90.r.model, nc90.r.build, nc90.r.mesh).size.slice().sort()[0], ib.size.slice().sort()[0] / k, 2e-3, 'Insert Bends, ' + u + ': the blank against the source part\'s');
      });
      // a hole that swallows the bend's width: its openings on the two surfaces are alike (.0481 and .0488 in2), the flat is right
      var big = rfRJholes('p.units("in");p.sheet(0.06,0.06,0.44);p.sketch("Top").rect(0,-3,5,3).end().baseFlange();p.flange(0.9,[[2.5,0.06,0]],{"angle":90,"position":"inside"});p.sketch("Top",0.06).circle(2.5,-0.02,0.25).end().cut(null,{through:true,both:true});');
      assert(!big.flat.warnings.length, 'a hole far larger than the bend: ' + big.flat.warnings.join(' | '));
      // a counterbore on a flat face is the through hole, as ever, and nothing is said
      var cb = rfRJholes(pre + 'p.sketch("Top",0.1).circle(3,-1.5,0.15).end().cut(0.4,{reverse:true});p.sketch("Top",0.125).circle(3,-1.5,0.0625).end().cut(null,{through:true,both:true});');
      assert(cb.holes.length === 1 && Math.abs(cb.holes[0][0] - Math.PI * 0.0625 * 0.0625) < 2e-4 && !cb.flat.warnings.length, 'a counterbore on the base: holes ' + JSON.stringify(cb.holes) + ' ' + cb.flat.warnings.join(' | '));
      return n + ' pairs: the through cut warned, the Normal Cut quiet; Insert Bends on the Normal Cut part quiet in in and mm';
    });
  })();
