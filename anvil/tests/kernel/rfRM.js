  // --- rfRM (2026-12-23, lane bendcut; reported by the GPT agent's review of f1168331, and by this project's own) ---
  // A hole cut across the bend of a Sketched Bend was not in the flat, and nothing was said: the code that reads a cut off
  // the bend's surface (flatPattern's bendSurfaceNotches) was asked for edge flanges with two unmitred ends only. The
  // same for a sketched Jog (a hole of 34.8 mm2 came out as the 7.8 mm2 of it that lay on the flat face) and for a flange
  // or Miter Flange with a mitred end, wherever along the bend the cut was. Now all of them are read, a mitred bend up to
  // where its own surface ends. Also: a Normal Cut across a Sketched Bend goes by the bend's developed metal as one across
  // an Edge Flange does (normalCutBends; 86 of 360 such solids were open, now none), and a cut that overlaps a hole made
  // before the bend is no longer dropped as the old hole's.
  (function () {
    group('rfRM: a cut across the bend of a Sketched Bend, a Jog or a mitred flange is in the flat');
    function rmBuild(code) {
      var m = K.newModel('rfRM'); K.runScript(m, code);
      var b = K.rebuild(m); noErrors({ errors: b.errors });
      var mesh = K.meshFromBody(b.body), f = K.flatPattern(m, b, mesh), net = 0;
      f.loops.forEach(function (l) { net += K.signedArea(l); });
      return { flat: f, net: net, vol: K.massProps(mesh).volume, open: K.meshQuality(mesh).openEdges, holes: f.loops.slice(1).map(rmHole),
        said: f.warnings.filter(function (w) { return !/is applied unchanged/.test(w); }) };
    }
    function rmHole(l) {
      var x = l.map(function (p) { return p[0]; }), y = l.map(function (p) { return p[1]; });
      return { a: Math.abs(K.signedArea(l)), x0: Math.min.apply(null, x), x1: Math.max.apply(null, x), y0: Math.min.apply(null, y), y1: Math.max.apply(null, y) };
    }
    function rmSame(a, b, tol, what) {
      assert(a.length === b.length, what + ': ' + a.length + ' holes, want ' + b.length);
      a.forEach(function (h, i) { ['x0', 'x1', 'y0', 'y1'].forEach(function (k) { near(h[k], b[i][k], tol, what + ': hole ' + i + ' ' + k); }); near(h.a, b[i].a, tol * (h.x1 - h.x0 + h.y1 - h.y0), what + ': hole ' + i + ' area'); });
    }
    var RM_NC = ',normalCut:true';
    function rmCut(T, x, z, r, nc) { return 'p.sketch("Top",' + T + ').circle(' + x + ',' + -z + ',' + r + ').end().cut("through",{both:true' + (nc ? RM_NC : '') + '});'; }
    // a plate 2 W long bent at W by a Sketched Bend, and the same part as a plate W long with an Edge Flange
    function rmTwins(u, T, R, A) {
      var W = 40 * T, D = 30 * T, L = W - (R + 0.44 * T) * A * Math.PI / 180, h = 'p.units("' + u + '");p.sheet(' + T + ',' + R + ',0.44);p.sketch("Top").rect(0,' + -D + ',';
      return { W: W, D: D, sketched: h + 2 * W + ',' + D + ').end().baseFlange();p.sketch("Top",' + T + ').line(' + W + ',0,' + W + ',' + -D + ').sketchedBend(' + A + ',{fixed:[' + W / 4 + ',' + T + ',' + D / 2 + '],position:"bendOutside"});',
        edge: h + W + ',' + D + ').end().baseFlange();p.flange(' + L + ',[[' + W + ',' + T + ',' + D / 2 + ']],{angle:' + A + ',position:"bendOutside"});' };
    }

    test('rfRM: the reported part (T 2, R 5, a 60 degree Sketched Bend at x = 60, a 2 mm hole straight down through it): the hole is in the flat, and the flat says the cut is at an angle, naming the bend; in inches the same', function () {
      return ['mm', 'in'].map(function (u) {
        var k = u === 'in' ? 1 / 25.4 : 1, n = function (x) { return +(x * k).toPrecision(12); };
        var base = 'p.units("' + u + '");p.sheet(' + n(2) + ',' + n(5) + ',0.44);p.sketch("Top").rect(0,' + n(-80) + ',' + n(120) + ',' + n(80) + ').end().baseFlange();p.sketch("Top",' + n(2) + ').line(' + n(60) + ',0,' + n(60) + ',' + n(-80) + ').sketchedBend(60,{fixed:[' + n(20) + ',0,' + n(40) + ']});';
        var r = rmBuild(base + rmCut(n(2), n(60), n(40), n(1)));
        assert(r.holes.length === 1 && r.holes[0].a > 2.5 * k * k && r.holes[0].x0 < 60 * k && r.holes[0].x1 > 60 * k, u + ': ' + JSON.stringify(r.holes));
        assert(r.said.length === 1 && /a cut crosses the bend of SketchBend1 at an angle to the sheet/.test(r.said[0]), u + ': ' + r.said.join(' | '));
        return u + ' ' + r.holes[0].a.toFixed(5);
      }).join(', ');
    });

    test('rfRM: a hole across a Sketched Bend gives the flat the same hole across the same bend made with an Edge Flange gives, Normal Cut and straight down, 30 to 120 degrees, and as closed a solid', function () {
      var n = 0;
      [['mm', 2, 5], ['in', 0.0598, 0.0598]].forEach(function (s) {
        [30, 60, 120].forEach(function (A) {
          var t = rmTwins(s[0], s[1], s[2], A), T = s[1];
          [[0.3, 0.5, true], [0.6, 1.5, true], [0.3, 4, true], [0.3, 1.5, false], [0.6, 4, false]].forEach(function (c) {
            var x = +(t.W + c[0] * (s[2] + T) * Math.sin(Math.min(A, 90) * Math.PI / 180)).toPrecision(12), cut = rmCut(T, x, t.D / 2, c[1] * T, c[2]), what = [s[0], T, A, c.join(' ')].join(' ');
            var a = rmBuild(t.sketched + cut), b = rmBuild(t.edge + cut);
            // (the flange's own flat has a speck of 6e-4 T2 beside the hole at 120 degrees, r 4 T: left out here)
            var real = function (h) { return h.a > 5e-3 * T * T; };
            rmSame(a.holes.filter(real), b.holes.filter(real), 2e-3 * T, what);
            assert(a.said.length === b.said.length, what + ': says ' + a.said.length + ', the flange ' + b.said.length);
            assert(a.open === 0 && b.open === 0, what + ': ' + a.open + ' open edges, the flange ' + b.open);
            n++;
          });
        });
      });
      return n + ' pairs';
    });

    test('rfRM: a Normal Cut across the bends of a sketched Jog: the flat loses what the part does (the hole was cut off at the bend)', function () {
      var base = 'p.units("mm");p.sheet(2,5,0.44);p.sketch("Top").rect(0,-80,160,80).end().baseFlange();p.sketch("Top",2).line(70,0,70,-80).jog(18,{angle:60,fixed:[10,2,40]});', z = rmBuild(base);
      assert(!z.said.length && !z.holes.length, 'uncut: ' + z.said.join(' | '));
      return [68, 71, 75, 79, 82, 86].map(function (x) {
        var r = rmBuild(base + rmCut(2, x, 40, 3, true)), lost = (z.vol - r.vol) / 2, gone = z.net - r.net;
        assert(r.holes.length === 1 && !r.said.length && r.open === 0, 'x ' + x + ': ' + r.holes.length + ' holes, ' + r.open + ' open, ' + r.said.join(' | '));
        assert(gone > 28 && Math.abs(gone - lost) < 0.02 * lost, 'x ' + x + ': the part loses ' + lost + ', the flat ' + gone);
        return gone.toFixed(2);
      }).join(', ');
    });

    // two flanges mitred at the corner (80, 0), or the first of them alone
    var RM_E = [[40, 2, 0], [80, 2, 40]], RM_P = 'p.units("mm");p.sheet(2,3,0.44);p.sketch("Top").rect(0,-80,80,80).end().baseFlange();';
    var RM_MITRED = {
      '45 inside': function (e) { return 'p.flange(18,' + e + ',{angle:45,position:"inside",miter:true});'; },
      '75 bend outside': function (e) { return 'p.flange(18,' + e + ',{angle:75,position:"bendOutside",miter:true});'; },
      '120 bend outside': function (e) { return 'p.flange(18,' + e + ',{angle:120,position:"bendOutside",miter:true});'; },
      'Miter Flange, one line': function (e) { return 'p.sketch("Right",0).line(0,2,0,18).end().miterFlange(' + e + ',{position:"inside"});'; },
      'Miter Flange, two lines': function (e) { return 'p.sketch("Right",0).line(0,2,0,18).line(0,18,-14,18).end().miterFlange(' + e + ',{position:"inside"});'; }
    };
    test('rfRM: a hole across a bend whose end is mitred, away from the mitre: the hole the unmitred flange has, and the part uncut says nothing', function () {
      return Object.keys(RM_MITRED).map(function (k) {
        var two = RM_P + RM_MITRED[k](JSON.stringify(RM_E)), one = RM_P + RM_MITRED[k](JSON.stringify(RM_E.slice(0, 1))), z = /outside/.test(k) ? -1.5 : 2.5;
        var u = rmBuild(two);
        assert(!u.said.length && !u.holes.length, k + ' uncut: ' + u.holes.length + ' holes, ' + u.said.join(' | '));
        [true, false].forEach(function (nc) {
          var cut = rmCut(2, 40, z, 1.5, nc), a = rmBuild(two + cut), b = rmBuild(one + cut);
          rmSame(a.holes, b.holes, 1e-3, k + (nc ? ' Normal Cut' : ''));
          var ga = u.net - a.net, gb = rmBuild(one).net - b.net;   // (at 90 degrees the cut runs up the wall and out: no hole)
          assert(gb > 5 && Math.abs(ga - gb) < 1e-3 * gb, k + ': the flat loses ' + ga + ', the unmitred one ' + gb);
          assert(a.said.length === b.said.length, k + ': says ' + a.said.join(' | '));
        });
        return k;
      }).join('; ');
    });

    test('rfRM: a Normal Cut through the mitred end of a bend opens the blank\'s corner: no loose speck of the strip is left past the cut, and the flat says the outline there is approximate', function () {
      return ['45 inside', '75 bend outside', '120 bend outside', 'Miter Flange, one line'].map(function (k) {
        var base = RM_P + RM_MITRED[k](JSON.stringify(RM_E)), out = /outside/.test(k), u = rmBuild(base), r = rmBuild(base + rmCut(2, 80, out ? -1.5 : 2.5, 3, true));
        var lost = (u.vol - r.vol) / 2, gone = u.net - r.net;
        assert(r.flat.loops.filter(function (l) { return K.signedArea(l) > 0; }).length === 1, k + ': an island is left');
        assert(r.said.some(function (w) { return /a cut goes through the mitred end of the bend of (Edge-Flange1|Miter Flange1)/.test(w); }), k + ': says ' + r.said.join(' | '));
        assert(lost > 1 && gone > 0.95 * lost, k + ': the part loses ' + lost + ', the flat ' + gone);
        return k + ' ' + lost.toFixed(1) + ' / ' + gone.toFixed(1);
      }).join('; ');
    });

    test('rfRM: a cut across a bend that overlaps a hole made before the bend: the flat has both (the later cut was dropped as the old hole\'s)', function () {
      var P = 'p.units("mm");p.sheet(2,5,0.44);p.sketch("Top").rect(0,-80,160,80).end().baseFlange();p.sketch("Top",2).circle(80,-40,4).end().cut(null,{through:true,both:true});p.sketch("Top",2).line(80,0,80,-80).sketchedBend(60,{fixed:[20,2,40]});', z = rmBuild(P);
      near(z.holes[0].a, 49.94, 0.02, 'the old hole alone');
      return [2, 4, 6, 8].map(function (d) {
        var r = rmBuild(P + rmCut(2, 80, 40 + d, 3, true)), lost = (z.vol - r.vol) / 2, gone = z.net - r.net;
        assert(r.open === 0 && r.holes.length === (d < 8 ? 1 : 2), d + ' along: ' + r.holes.length + ' holes, ' + r.open + ' open');
        assert(Math.abs(gone - lost) < 0.03 * lost, d + ' along: the part loses ' + lost + ', the flat ' + gone);
        return gone.toFixed(2);
      }).join(', ');
    });

    test('rfRM: a bend that is cut and then moved by a later Sketched Bend keeps its hole, and one moved first is cut clean', function () {
      var P = 'p.units("mm");p.sheet(2,5,0.44);p.sketch("Top").rect(0,-80,160,80).end().baseFlange();', fl = 'p.flange(20,[[160,2,40]],{angle:60,position:"bendOutside"});';
      var s1 = 'p.sketch("Top",2).line(110,0,110,-80).sketchedBend(60,{fixed:[20,2,40]});', s2 = function (a) { return 'p.sketch("Top",2).line(50,0,50,-80).sketchedBend(' + a + ',{fixed:[10,2,40]});'; };
      [[fl, 163], [s1, 113]].forEach(function (c) {
        var a = rmBuild(P + c[0] + rmCut(2, c[1], 40, 4, true)), b = rmBuild(P + c[0] + rmCut(2, c[1], 40, 4, true) + s2(45));
        assert(a.holes.length === 1, a.holes.length + ' holes');
        rmSame(b.holes, a.holes, 1e-6, 'moved after the cut');
      });
      var m = rmBuild(P + fl + s2(20)), r = rmBuild(P + fl + s2(20) + rmCut(2, 155, 40, 3, true)), h = r.holes[0];
      assert(r.open === 0 && r.holes.length === 1 && !r.said.length, 'moved first: ' + r.open + ' open, ' + r.holes.length + ' holes');
      near((h.y0 + h.y1) / 2, -40, 1e-6, 'moved first: the hole is symmetric about the cut');
      assert(Math.abs((m.net - r.net) - (m.vol - r.vol) / 2) < 0.02 * h.a, 'moved first: the flat loses ' + (m.net - r.net));
    });

    test('rfRM: a pattern or mirror of a Normal Cut across a Sketched Bend is a closed solid (hairline cracks at 100 and 120 degrees), and the flat has every copy', function () {
      return [[1, 100], [3, 120], [6, 120], [6, 30]].map(function (c) {
        var P = 'p.units("mm");p.sheet(2,' + c[0] + ',0.44);p.sketch("Top").rect(0,-80,160,80).end().baseFlange();p.sketch("Top",2).line(80,0,80,-80).sketchedBend(' + c[1] + ',{fixed:[20,2,40]});', x = +(80 - 0.2 * c[0]).toFixed(4);
        var one = rmBuild(P + rmCut(2, x, 20, 2, true)), pat = rmBuild(P + rmCut(2, x, 20, 2, true) + 'p.linearPattern({dir:"z",spacing:15,count:3});');
        assert(one.open === 0 && pat.open === 0 && pat.holes.length === 3 && !pat.said.length, c + ': ' + pat.open + ' open edges, ' + pat.holes.length + ' holes, ' + pat.said.join(' | '));
        pat.holes.forEach(function (h) { near(h.a, one.holes[0].a, 0.02 * h.a, c + ': a copy\'s hole'); });
        return c.join(' / ');
      }).join(', ');
    });

    test('rfRM: copies of a Normal Cut on a Jog, a Sketched Bend and an Edge Flange (linear, circular half a turn, mirror) are what one sketch with all the holes cuts: closed, the same metal, the same flat', function () {
      var J = 'p.units("mm");p.sheet(2,3,0.44);p.sketch("Top").rect(-80,-40,160,80).end().baseFlange();', n = 0;
      function two(x, z) { return 'p.sketch("Top",2).circle(' + x + ',20,2).circle(' + x + ',' + z + ',2).end().cut("through",{both:true,normalCut:true});'; }
      [['p.sketch("Top",2).line(40,40,40,-40).jog(20,{angle:60,fixed:[0,2,0]});', 39.4], ['p.sketch("Top",2).line(40,40,40,-40).sketchedBend(30,{fixed:[0,2,0]});', 39.1], ['p.flange(20,[[80,2,0]],{angle:60,position:"bendOutside"});', 82.4]].forEach(function (c) {
        var one = 'p.sketch("Top",2).circle(' + c[1] + ',20,2).end().cut("through",{both:true,normalCut:true});', want = rmBuild(J + c[0] + two(c[1], -20));
        assert(want.open === 0, 'both holes in one sketch: ' + want.open + ' open');
        ['p.linearPattern({dir:"z",spacing:40,count:2});', 'p.circularPattern({axis:"y",count:2,center:[' + c[1] + ',0,0]});', 'p.mirror("Front");'].forEach(function (k) {
          var r = rmBuild(J + c[0] + one + k);
          assert(r.open === 0, c[0] + k + ': ' + r.open + ' open edges');
          near(r.vol, want.vol, 0.2, c[0] + k + ': volume'); near(r.net, want.net, 0.2, c[0] + k + ': flat area'); n++;
        });
      });
      var three = rmBuild(J + 'p.sketch("Top",2).line(40,40,40,-40).jog(20,{angle:60,fixed:[0,2,0]});p.sketch("Top",2).circle(39.4,20,2).end().cut("through",{both:true,normalCut:true});p.linearPattern({dir:"z",spacing:16,count:3});');
      assert(three.open === 0, 'the GPT agent\'s Jog, three holes: ' + three.open + ' open edges');
      // copies close together along the bend (0.1.43 on the Edge Flange: 402 mm3 removed for 265, 17 open edges)
      [['p.sketch("Top",2).line(40,140,40,-140).sketchedBend(45,{fixed:[0,2,0]});', 39.4], ['p.flange(20,[[80,2,0]],{angle:60,position:"bendOutside"});', 81.8]].forEach(function (c) {
        var B = J.replace('rect(-80,-40,160,80)', 'rect(-80,-140,160,280)') + c[0], cut = 'p.sketch("Top",2).circle(' + c[1] + ',130,2).end().cut("through",{both:true,normalCut:true});';
        var u = rmBuild(B), o = rmBuild(B + cut), r = rmBuild(B + cut + 'p.linearPattern({dir:"z",spacing:13,count:6});');
        assert(r.open === 0, c[0] + ' six close holes: ' + r.open + ' open');
        near(u.vol - r.vol, 6 * (u.vol - o.vol), 0.05, c[0] + ' six close holes: metal removed'); near(u.net - r.net, 6 * (u.net - o.net), 0.05, c[0] + ' six close holes: flat');
      });
      return n + ' patterns';
    });

    test('rfRM: a cut through a mitred corner leaves a loose piece elsewhere in the flat alone, and a cut made while ANOTHER bend is unfolded is in the flat', function () {
      var ring = 'p.sketch("Top",2).circle(35,-35,12).circle(35,-35,4).end().cut(null,{through:true,both:true});';
      var r = rmBuild('p.units("mm");p.sheet(2,6,0.44);p.sketch("Top").rect(0,-80,80,80).end().baseFlange();p.flange(20,[[40,2,0],[80,2,40]],{angle:120,position:"bendOutside",miter:true});' + ring + rmCut(2, 80, 1.5, 3, true));
      var own = r.flat.loops.slice(1).filter(function (l) { return K.signedArea(l) > 0; });
      assert(own.length === 1 && Math.abs(K.signedArea(own[0]) - 16 * Math.PI) < 0.02 * 16 * Math.PI, own.length + ' separate pieces, want the disc');
      var P = 'p.units("mm");p.sheet(2,3,0.44);p.sketch("Top").rect(0,-80,160,80).end().baseFlange();p.sketch("Top",2).circle(80,-40,4).end().cut(null,{through:true,both:true});p.sketch("Top",2).line(80,0,80,-80).sketchedBend(60,{fixed:[20,2,40]});p.flange(20,[[0,2,40]],{angle:90});', cut = 'p.sketch("Top",2).circle(80,-46,3).end().cut(null,{through:true,both:true});';
      // (the same cut made with only the flange's bend unfolded: the Sketched Bend it crosses is folded all the while)
      var after = rmBuild(P + cut), dur = rmBuild(P + 'p.unfold([10,2,40],[[-2.82842712474619,2.1715728752538097,40]]);' + cut + 'p.fold(null);');
      assert(after.holes.length === 1 && after.holes[0].a > 90, 'after the Fold: ' + JSON.stringify(after.holes));
      rmSame(dur.holes, after.holes, 1e-3, 'made while the flange is unfolded');
      return 'the disc stays; ' + dur.holes[0].a.toFixed(2);
    });

    test('rfRM: parts with nothing cut across a finished bend say nothing and keep their blanks: holes and a slanted edge under a Sketched Bend, hems, a Jog, four mitred flanges, a two-line Miter Flange at R = T / 2 to 1.25 T', function () {
      var P = function (R, sk) { return 'p.units("mm");p.sheet(2,' + R + ',0.44);p.sketch("Top")' + (sk || '.rect(0,-80,80,80)') + '.end().baseFlange();'; }, E4 = JSON.stringify([[40, 2, 0], [80, 2, 40], [40, 2, 80], [0, 2, 40]]);
      var bend = 'p.sketch("Top",2).line(0,-40,80,-40).sketchedBend(60,{fixed:[6,2,70]});', out = [];
      [['holes under the bend', P(3) + 'p.sketch("Top",2).circle(20,-40,3).rect(40,-52,6,24).circle(62,-38,8).end().cut(null,{through:true,both:true});' + bend, 3],
        ['a slanted edge', P(3, '.polyline([[0,0],[80,-12],[66,-80],[10,-80]],true)') + bend, 0],
        ['a hem', P(3) + 'p.hem(8,[[40,2,0]],{gap:1});', 0],
        ['a jog', P(3) + 'p.sketch("Top",2).line(0,-40,80,-40).jog(18,{fixed:[6,2,70]});', 0]].concat(
        [30, 60, 120].map(function (A) { return ['four mitred at ' + A, P(3) + 'p.flange(12,' + E4 + ',{angle:' + A + ',position:"bendOutside",miter:true});', 0]; }),
        [1, 2, 2.5].map(function (R) { return ['two-line Miter Flange, R ' + R, P(R) + 'p.sketch("Right",0).line(0,2,0,18).line(0,18,-12,18).end().miterFlange(' + JSON.stringify([[40, 2, 0], [80, 2, 40], [40, 2, 80]]) + ');', 0]; })
      ).forEach(function (c) {
        var r = rmBuild(c[1]);
        assert(!r.said.length && r.holes.length === c[2], c[0] + ': ' + r.holes.length + ' holes, says ' + r.said.join(' | '));
        out.push(c[0] + ' ' + r.flat.loops[0].length);
      });
      return out.join('; ');
    });
  })();
