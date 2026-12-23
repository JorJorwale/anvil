  // --- rfRL (2026-12-22, lane drawing: what the drawing flows driven by mouse on 2026-11-19 could not reach): the box
  // of a turned text whatever its anchor, the engine side of what is dragged on the sheet (a break line, a detail
  // circle's size, one piece of a half / offset / aligned cutting line), Alignment by Origin / Center, Lock View Focus,
  // Predefined View, Update View, and ordinate dimensions to any edge, vertex or silhouette ---
  (function () {
    if (typeof Drawing === 'undefined') { group('rfRL: drawings by mouse, the engine side'); return; }
    var DW = Drawing;
    // a 6 x 3 x 1 inch block off the origin (its corner at 1, 0.5), a Ø.5 hole at (3, 2), a chamfered corner (a slanted
    // edge from (6, 3) to (7, 2.5)) and a round end is not needed: plain, so every number below is exact
    var RFRL_BLOCK = 'p.units("in"); p.sketch("Front").polyline([[1, 0.5], [7, 0.5], [7, 2.5], [6, 3.5], [1, 3.5]], true).extrude(1); p.sketch("Front", 1).circle(3, 2, 0.25).cut("through", { reverse: true });';
    var rfRLPartMemo = null;
    function rfRLPart() { if (!rfRLPartMemo) { rfRLPartMemo = build(RFRL_BLOCK); noErrors(rfRLPartMemo); } return rfRLPartMemo; }
    function rfRLDoc() { var r = rfRLPart(), doc = DW.newDrawing(r.model, { date: '2026-12-22', scale: [1, 1], autoDims: false }); doc.autoDims = false; return { r: r, doc: doc }; }
    function rfRLSheet(q) { return DW.compute(q.doc, q.r.mesh, q.r.model, { build: q.r.build }); }
    function rfRLW(sheet, id) { return sheet.views.filter(function (w) { return w.view.id === id; })[0]; }
    function rfRLNear(a, b, tol) { return Math.abs(a - b) <= (tol == null ? 1e-9 : tol); }
    function rfRLThrows(fn, re) { try { fn(); } catch (e) { return !re || re.test(e.message) ? e.message : null; } return null; }
    // the box of a text as the writers draw it, worked out the long way: the four corners of the run turned about p
    function rfRLTrueBox(x) {
      var w = String(x.text).length * x.h * 0.78, s = x.anchor === 'middle' ? -w / 2 : x.anchor === 'end' ? -w : 0, a = (x.rot || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
      var r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      [[s, 0], [s + w, 0], [s + w, x.h], [s, x.h]].forEach(function (q) {
        var X = x.p[0] + c * q[0] - sn * q[1], Y = x.p[1] + sn * q[0] + c * q[1];
        r.x0 = Math.min(r.x0, X); r.x1 = Math.max(r.x1, X); r.y0 = Math.min(r.y0, Y); r.y1 = Math.max(r.y1, Y);
      });
      return r;
    }
    function rfRLSameBox(a, b, tol) { return rfRLNear(a.x0, b.x0, tol) && rfRLNear(a.y0, b.y0, tol) && rfRLNear(a.x1, b.x1, tol) && rfRLNear(a.y1, b.y1, tol); }

    group('rfRL: the box of a turned text, whatever its anchor');
    test('Drawing.textRect is the box round the text as SVG / DXF / PDF draw it: every anchor at 0, 30, 45, 60, 90, 135, 180, -90 and 270 degrees', function () {
      var bad = [];
      ['start', 'middle', 'end'].forEach(function (anchor) {
        [0, 30, 45, 60, 90, 135, 180, -90, 270].forEach(function (rot) {
          var x = { k: 'text', p: [10, 20], h: 0.125, text: '12.345', anchor: anchor, rot: rot }, got = DW.textRect(x), want = rfRLTrueBox(x);
          if (!rfRLSameBox(got, want, 1e-9)) bad.push(anchor + ' ' + rot + ': ' + JSON.stringify(got) + ' not ' + JSON.stringify(want));
        });
      });
      assert(!bad.length, bad.length + ' wrong: ' + bad.slice(0, 3).join(' ; '));
      // the reported case in numbers: a value written up the sheet from its start point reaches a text length above it
      var v = DW.textRect({ k: 'text', p: [0, 0], h: 1, text: 'ABCD', anchor: 'start', rot: 90 });
      assert(rfRLNear(v.y0, 0) && rfRLNear(v.y1, 4 * 0.78) && rfRLNear(v.x0, -1) && rfRLNear(v.x1, 0), 'start, 90: ' + JSON.stringify(v));
      var e = DW.textRect({ k: 'text', p: [0, 0], h: 1, text: 'ABCD', anchor: 'end', rot: 90 });
      assert(rfRLNear(e.y1, 0) && rfRLNear(e.y0, -4 * 0.78), 'end, 90: ' + JSON.stringify(e));
      var dn = DW.textRect({ k: 'text', p: [0, 0], h: 1, text: 'ABCD', anchor: 'middle', rot: -90 });
      assert(rfRLNear(dn.x0, 0) && rfRLNear(dn.x1, 1), 'a text turned the other way stands right of its point: ' + JSON.stringify(dn));
    });
    test('on the sheet: an ordinate set\'s values written up the sheet and a set left of the view have their text box (tbox) and whole box round the texts drawn, so a click, a collision test and a break gap find them', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 });
      var sh = rfRLSheet(q), w = rfRLW(sh, f.id), hole = w.proj.circles.visible[0];
      DW.addOrdinate(q.doc, f.id, { dir: 'h', base: { a: [1, 0.5], b: [1, 3.5] }, refs: [{ c: hole.c, r: hole.r }, { a: [7, 0.5], b: [7, 2.5] }] });
      DW.addOrdinate(q.doc, f.id, { dir: 'v', side: -1, base: { a: [1, 0.5], b: [7, 0.5] }, refs: [{ c: hole.c, r: hole.r }, { a: [1, 3.5], b: [6, 3.5] }] });
      sh = rfRLSheet(q);
      var dims = sh.dims.filter(function (d) { return d.view === f.id && d.kind === 'ordinate'; });
      assert(dims.length === 2, 'two ordinate sets: ' + dims.length);
      dims.forEach(function (d) {
        var ix = sh.dims.indexOf(d), texts = sh.prims.filter(function (p) { return p.k === 'text' && p.dimIx === ix; }), lines = sh.prims.filter(function (p) { return p.k === 'line' && p.dimIx === ix; });
        assert(texts.length === 3, d.dir + ': three values: ' + texts.map(function (t) { return t.text; }).join());
        var tb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, all = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        function grow(b, x, y) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); }
        texts.forEach(function (t) { var r = rfRLTrueBox(t); grow(tb, r.x0, r.y0); grow(tb, r.x1, r.y1); grow(all, r.x0, r.y0); grow(all, r.x1, r.y1); });
        lines.forEach(function (l) { grow(all, l.a[0], l.a[1]); grow(all, l.b[0], l.b[1]); });
        assert(rfRLSameBox(d.tbox, tb, 1e-9), d.dir + ': tbox ' + JSON.stringify(d.tbox) + ' is the texts\' box ' + JSON.stringify(tb));
        assert(rfRLSameBox(d.box, all, 1e-9), d.dir + ': box ' + JSON.stringify(d.box) + ' is the lines and texts ' + JSON.stringify(all));
        if (d.dir === 'h') assert(texts.every(function (t) { return t.rot === 90 && t.anchor === 'start'; }) && d.tbox.y0 >= w.box.y1, 'the horizontal set\'s values stand above the view, written upward');
        else assert(texts.every(function (t) { return !t.rot && t.anchor === 'end'; }) && d.tbox.x1 <= w.box.x0, 'the vertical set\'s values end left of the view');
      });
    });
    test('a sketch text turned 30 degrees and a toleranced value on a vertical dimension: the boxes the sheet reports hold the drawn text', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 });
      DW.addSketchEntity(q.doc, { t: 'text', p: [3, 9], text: 'TURNED NOTE', h: 0.2, rot: 30 });
      var d = { kind: 'v', a: [1, 0.5], b: [1, 3.5], value: 3 };   // (the left edge's height, as Smart Dimension records it)
      f.dims.push(d);
      DW.setDimProps(d, { tol: { type: 'bilateral', upper: 0.01, lower: -0.02 } });
      var sh = rfRLSheet(q), tx = sh.prims.filter(function (p) { return p.k === 'text' && p.text === 'TURNED NOTE'; })[0];
      assert(tx && tx.rot === 30 && tx.anchor === 'start', 'the turned text: ' + JSON.stringify(tx && { rot: tx.rot, anchor: tx.anchor }));
      var r = DW.textRect(tx), w = 11 * 0.78 * tx.h;
      assert(rfRLNear(r.x1 - r.x0, w * Math.cos(Math.PI / 6) + tx.h * 0.5, 1e-9) && rfRLNear(r.y1 - r.y0, w * 0.5 + tx.h * Math.cos(Math.PI / 6), 1e-9), 'its box is the turned run\'s: ' + JSON.stringify(r));
      var sd = sh.dims.filter(function (x) { return x.view === f.id && x.kind === 'v'; })[0], ix = sh.dims.indexOf(sd);
      var texts = sh.prims.filter(function (p) { return p.k === 'text' && p.dimIx === ix; });
      assert(texts.length === 3, 'value, upper and lower limit: ' + texts.map(function (t) { return t.text; }).join(' | '));
      var tb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      texts.forEach(function (t) { var b = rfRLTrueBox(t); tb.x0 = Math.min(tb.x0, b.x0); tb.x1 = Math.max(tb.x1, b.x1); tb.y0 = Math.min(tb.y0, b.y0); tb.y1 = Math.max(tb.y1, b.y1); });
      assert(rfRLSameBox(sd.tbox, tb, 1e-9), 'tbox ' + JSON.stringify(sd.tbox) + ' holds value and limits ' + JSON.stringify(tb));
    });

    test('the pick boxes of the sheet format (Edit Sheet Format) are the texts\' own boxes: a centred zone label is picked round its middle, not right of it', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 });
      var sh = rfRLSheet(q), mids = sh.prims.filter(function (p) { return p.k === 'text' && p.fmt != null && p.anchor === 'middle'; });
      assert(mids.length >= 8, 'centred sheet format texts (the zone labels): ' + mids.length);
      mids.forEach(function (p) {
        var e = sh.format.filter(function (x) { return x.kind === 'text' && x.id === p.fmt && x.text === p.text && Math.abs(x.box.y0 - p.p[1]) < 1e-9; }).sort(function (a, b) { return Math.abs((a.box.x0 + a.box.x1) / 2 - p.p[0]) - Math.abs((b.box.x0 + b.box.x1) / 2 - p.p[0]); })[0];
        assert(e && rfRLNear((e.box.x0 + e.box.x1) / 2, p.p[0], 1e-9) && e.box.x1 - e.box.x0 >= p.h - 1e-12, p.fmt + ' "' + p.text + '": its pick box ' + JSON.stringify(e && e.box) + ' is round x ' + p.p[0]);
      });
    });

    group('rfRL: what is dragged on the sheet (engine)');
    test('moveBreakLine: one line of a break moves, the kept length on that side follows on the sheet, the other line and the gap stay; lines cannot cross or run into the next break; the sheet says which record a break line belongs to', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 });
      DW.addBreak(q.doc, f.id, { dir: 'vertical', a: 3, b: 5, gap: 0.4 });
      var sh = rfRLSheet(q), w = rfRLW(sh, f.id), b0 = w.breaks.vertical[0], W0 = w.box.x1 - w.box.x0;
      assert(b0.ix === 0 && b0.loEnd === 'a', 'the band knows its break: ' + JSON.stringify({ ix: b0.ix, loEnd: b0.loEnd }));
      assert(rfRLNear(W0, 6 - 2 + 0.4, 1e-9), 'kept 2 + 2 and the gap: ' + W0);
      DW.moveBreakLine(q.doc, f.id, 0, 'a', 2);
      sh = rfRLSheet(q); w = rfRLW(sh, f.id);
      assert(f.breaks[0].a === 2 && f.breaks[0].b === 5 && f.breaks[0].gap === 0.4, 'the record: ' + JSON.stringify(f.breaks[0]));
      assert(rfRLNear(w.box.x1 - w.box.x0, 6 - 3 + 0.4, 1e-9), 'kept 1 + 2 and the gap: ' + (w.box.x1 - w.box.x0));
      var bb = w.breaks.vertical[0];
      assert(rfRLNear(bb.olo - w.box.x0, 1, 1e-9) && rfRLNear(w.box.x1 - bb.ohi, 2, 1e-9), 'left piece 1 in, right piece 2 in: ' + JSON.stringify([bb.olo - w.box.x0, w.box.x1 - bb.ohi]));
      DW.moveBreakLine(q.doc, f.id, 0, 'b', 6);
      assert(f.breaks[0].b === 6, 'the upper line');
      assert(rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, 0, 'a', 6); }, /cross/), 'lines cannot meet');
      assert(rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, 0, 'b', 1.5); }, /cross/), 'nor cross');
      DW.addBreak(q.doc, f.id, { dir: 'vertical', a: 6.4, b: 6.8, gap: 0.4 });
      assert(rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, 0, 'b', 6.5); }, /another break/), 'not into the next break');
      assert(f.breaks[0].b === 6 && f.breaks[1].a === 6.4, 'a refused move changes nothing');
      DW.addBreak(q.doc, f.id, { dir: 'horizontal', a: 1.5, b: 2.5, gap: 0.4 });
      var hi = f.breaks.map(function (b, i) { return b.dir === 'horizontal' ? i : -1; }).filter(function (i) { return i >= 0; })[0];
      DW.moveBreakLine(q.doc, f.id, hi, 'b', 3);
      sh = rfRLSheet(q); w = rfRLW(sh, f.id);
      assert(w.breaks.horizontal[0].ix === hi && rfRLNear(w.box.y1 - w.box.y0, 3 - 1.5 + 0.4, 1e-9), 'a horizontal break: kept 1 + .5 and the gap: ' + (w.box.y1 - w.box.y0));
      assert(rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, 9, 'a', 1); }, /No break/) && rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, 0, 'c', 1); }), 'a missing break and a wrong end are refused');
      // saved and read back
      var back = JSON.parse(JSON.stringify(q.doc));
      assert(JSON.stringify(back.views[0].breaks) === JSON.stringify(f.breaks), 'JSON round trip');
    });
    test('resizeDetail: the circle takes the new radius and the detail view shows that much; a profile grows about its centre; zero is refused', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 6, y: 5 });
      var d = DW.addDetailView(q.doc, q.r.mesh, f.id, { c: [3, 2], r: 0.4, x: 13, y: 5, label: 'A', scale: [2, 1] });
      var sh = rfRLSheet(q), w = rfRLW(sh, d.id), W0 = w.box.x1 - w.box.x0;
      DW.resizeDetail(q.doc, d.id, 0.8);
      sh = rfRLSheet(q); w = rfRLW(sh, d.id);
      assert(d.detail.r === 0.8 && d.detail.c[0] === 3 && d.detail.c[1] === 2, 'the record: ' + JSON.stringify(d.detail));
      assert(rfRLNear((w.box.x1 - w.box.x0) / W0, 2, 0.05), 'the detail view is twice as wide: ' + W0 + ' -> ' + (w.box.x1 - w.box.x0));
      var mark = sh.prims.filter(function (p) { return p.k === 'circle' && p.detailMark === d.id; })[0];
      assert(mark && rfRLNear(mark.r, 0.8, 1e-9), 'the circle on the parent: ' + (mark && mark.r));
      assert(rfRLThrows(function () { DW.resizeDetail(q.doc, d.id, 0); }, /above zero/) && d.detail.r === 0.8, 'zero refused');
      var pr = DW.addDetailView(q.doc, q.r.mesh, f.id, { shape: 'profile', a: [2, 1], b: [4, 3], x: 13, y: 9, label: 'B' });
      var r0 = pr.detail.r;
      DW.resizeDetail(q.doc, pr.id, r0 * 1.5);
      assert(rfRLNear(pr.detail.a[0], 1.5) && rfRLNear(pr.detail.a[1], 0.5) && rfRLNear(pr.detail.b[0], 4.5) && rfRLNear(pr.detail.b[1], 3.5) && rfRLNear(pr.detail.c[0], 3), 'the rectangle grew about its centre: ' + JSON.stringify(pr.detail));
    });
    test('dragSectionLine: each piece of a half, offset and aligned cutting line moves alone (Drawing.sectionLineParts names them), the cut follows; a step cannot pass the next one, a second leg cannot lie on the first, a removed section is refused', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 6, y: 5 });
      function cuts(v) { return rfRLW(rfRLSheet(q), v.id).proj.stats; }
      // half: the cutting leg across, the return leg along
      var h = DW.addSectionView(q.doc, q.r.mesh, f.id, { axis: 'h', at: 1, type: 'half', c: 4, side: -1, label: 'A', x: 6, y: 9 });
      assert(JSON.stringify(DW.sectionLineParts(h)) === JSON.stringify([{ key: 'at', step: 0 }, { key: 'c' }]), 'half: ' + JSON.stringify(DW.sectionLineParts(h)));
      var s0 = JSON.stringify(cuts(h));
      DW.dragSectionLine(q.doc, q.r.mesh, h.id, 0, [5.5, 2]);
      assert(h.section.at === 2 && h.section.c === 4, 'the leg that cuts went to the hole\'s height, the centre stayed: ' + JSON.stringify(h.section));
      assert(JSON.stringify(cuts(h)) !== s0, 'and the section was cut again (the hole is in it now)');
      DW.dragSectionLine(q.doc, q.r.mesh, h.id, 1, [3.25, 9]);
      assert(h.section.c === 3.25 && h.section.at === 2, 'the return leg moved along the line only: ' + JSON.stringify(h.section));
      // offset: three legs and two steps
      var o = DW.addSectionView(q.doc, q.r.mesh, f.id, { axis: 'h', at: 1, type: 'offset', jogs: [{ t: 2.5, at: 2 }, { t: 5, at: 3 }], label: 'B', x: 13, y: 9 });
      assert(DW.sectionLineParts(o).map(function (p) { return p.key + (p.step != null ? p.step : p.jog); }).join() === 'at0,t0,at1,t1,at2', 'offset pieces: ' + JSON.stringify(DW.sectionLineParts(o)));
      DW.dragSectionLine(q.doc, q.r.mesh, o.id, 2, [9, 2.25]);
      assert(o.section.at === 1 && o.section.jogs[0].at === 2.25 && o.section.jogs[1].at === 3, 'the middle leg alone: ' + JSON.stringify(o.section));
      DW.dragSectionLine(q.doc, q.r.mesh, o.id, 0, [0, 0.75]);
      assert(o.section.at === 0.75 && o.section.jogs[0].at === 2.25, 'the first leg alone (moveSectionLine would take them all)');
      DW.dragSectionLine(q.doc, q.r.mesh, o.id, 1, [3.5, 7]);
      assert(o.section.jogs[0].t === 3.5 && o.section.jogs[1].t === 5, 'the first step along the line: ' + JSON.stringify(o.section.jogs));
      assert(rfRLThrows(function () { DW.dragSectionLine(q.doc, q.r.mesh, o.id, 1, [5.5, 0]); }, /pass the next/) && o.section.jogs[0].t === 3.5, 'a step cannot pass the next one');
      var path = DW.sectionCutPath(o.section, rfRLW(rfRLSheet(q), f.id), 1 / 25.4).pts, wf = rfRLW(rfRLSheet(q), f.id);
      assert(path.length === 6 && rfRLNear(path[1][0], wf.toSheet([3.5, 0])[0]) && rfRLNear(path[1][1], wf.toSheet([0, 0.75])[1]) && rfRLNear(path[2][1], wf.toSheet([0, 2.25])[1]), 'the line as it is drawn: ' + JSON.stringify(path));
      assert(cuts(o).visibleLines > 0, 'and the offset section is drawn');
      // aligned: leg 1 across, leg 2 round the centre
      var a = DW.addSectionView(q.doc, q.r.mesh, f.id, { axis: 'h', at: 2, type: 'aligned', c: 3, side: -1, angle: 45, label: 'C', x: 13, y: 2 });
      assert(JSON.stringify(DW.sectionLineParts(a)) === JSON.stringify([{ key: 'at', step: 0 }, { key: 'angle' }]), 'aligned pieces');
      DW.dragSectionLine(q.doc, q.r.mesh, a.id, 1, [4, 2 + Math.tan(Math.PI / 6)]);
      assert(rfRLNear(a.section.angle, 30, 1e-9) && a.section.at === 2 && a.section.c === 3, 'the second leg turned to pass through the point: ' + JSON.stringify(a.section));
      DW.dragSectionLine(q.doc, q.r.mesh, a.id, 0, [0, 1.5]);
      assert(a.section.at === 1.5 && rfRLNear(a.section.angle, 30, 1e-9), 'the first leg across');
      assert(rfRLThrows(function () { DW.dragSectionLine(q.doc, q.r.mesh, a.id, 1, [1, 1.5]); }, /at an angle/) && rfRLNear(a.section.angle, 30, 1e-9), 'a second leg along the first is refused');
      assert(cuts(a).visibleLines > 0, 'the aligned section is drawn');
      // full and partial lines have one piece; a removed section is refused; a missing piece too
      var fu = DW.addSectionView(q.doc, q.r.mesh, f.id, { axis: 'v', at: 2, label: 'D', x: 1.5, y: 9 });
      DW.dragSectionLine(q.doc, q.r.mesh, fu.id, 0, [3, 9]);
      assert(fu.section.at === 3 && DW.sectionLineParts(fu).length === 1, 'a full line: ' + JSON.stringify(fu.section));
      assert(rfRLThrows(function () { DW.dragSectionLine(q.doc, q.r.mesh, fu.id, 1, [3, 9]); }, /no piece/), 'no second piece');
      var rm = DW.addRemovedSection(q.doc, q.r.mesh, f.id, { a: [2, 0.5], b: [2, 3.5], x: 1.5, y: 2, label: 'E' });
      assert(rfRLThrows(function () { DW.dragSectionLine(q.doc, q.r.mesh, rm.id, 0, [3, 1]); }, /removed section/), 'a removed section is refused');
      var back = JSON.parse(JSON.stringify(q.doc)), sv = DW.toSVG(rfRLSheet(q));
      assert(DW.toSVG(DW.compute(back, q.r.mesh, q.r.model, { build: q.r.build })) === sv, 'the drawing JSON read back draws the same sheet');
    });

    group('rfRL: view commands SolidWorks has');
    test('alignViewTo: Align Horizontal / Vertical by Origin lines the model origins up, by Center the views\' middles, at another scale too; the view follows its reference and slides along the line only; a ring is refused; Break and Default Alignment', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 5, y: 4 }), t = DW.addView(q.doc, 'Top', { x: 12, y: 7.3 });
      function origin(id) { return rfRLW(rfRLSheet(q), id).toSheet([0, 0]); }
      DW.alignViewTo(q.doc, t.id, f.id, 'h', 'origin');
      assert(JSON.stringify(t.alignTo) === JSON.stringify({ view: f.id, dir: 'h', by: 'origin' }), 'the record: ' + JSON.stringify(t.alignTo));
      var of = origin(f.id), ot = origin(t.id);
      assert(rfRLNear(of[1], ot[1], 1e-9) && rfRLNear(t.x, 12), 'origins on one horizontal line, x kept: ' + JSON.stringify([of, ot, t.x]));
      assert(!rfRLNear(t.y, f.y, 1e-3), 'which is not the middles here (the part is off the origin): ' + t.y + ' / ' + f.y);
      // at another scale the origins still line up
      t.scale = [1, 2];
      of = origin(f.id); ot = origin(t.id);
      assert(rfRLNear(of[1], ot[1], 1e-9), 'at 1:2 too: ' + JSON.stringify([of, ot]));
      // the reference moves: it follows across; dragged, it slides along the line only
      DW.moveView(q.doc, f.id, 5, 6);
      of = origin(f.id); ot = origin(t.id);
      assert(rfRLNear(of[1], ot[1], 1e-9) && rfRLNear(t.x, 12), 'it follows its reference');
      var y0 = t.y;
      DW.moveView(q.doc, t.id, 14, 1);
      assert(t.x === 14 && t.y === y0, 'a drag slides it along the line: ' + JSON.stringify([t.x, t.y, y0]));
      // by Center, vertical
      DW.alignViewTo(q.doc, t.id, f.id, 'v', 'center');
      rfRLSheet(q);
      assert(rfRLNear(t.x, f.x) && t.alignTo.dir === 'v' && t.alignTo.by === 'center', 'one above the other by their middles: ' + JSON.stringify([t.x, f.x]));
      DW.alignViewTo(q.doc, t.id, f.id, 'v', 'origin');
      of = origin(f.id); ot = origin(t.id);
      assert(rfRLNear(of[0], ot[0], 1e-9), 'vertical by origin: ' + JSON.stringify([of, ot]));
      DW.alignViewTo(q.doc, t.id, f.id, 'h', 'center');
      rfRLSheet(q);
      assert(rfRLNear(t.y, f.y), 'horizontal by center');
      // a ring, the view itself, a missing view
      assert(rfRLThrows(function () { DW.alignViewTo(q.doc, f.id, t.id, 'h', 'origin'); }, /aligned with/) && !f.alignTo, 'a ring is refused');
      assert(rfRLThrows(function () { DW.alignViewTo(q.doc, t.id, t.id, 'h', 'origin'); }) && rfRLThrows(function () { DW.alignViewTo(q.doc, t.id, 99, 'h', 'origin'); }), 'itself / no such view');
      // saved, read back, drawn the same
      var back = JSON.parse(JSON.stringify(q.doc));
      assert(JSON.stringify(back.views[1].alignTo) === JSON.stringify(t.alignTo) && DW.toSVG(DW.compute(back, q.r.mesh, q.r.model)) === DW.toSVG(rfRLSheet(q)), 'JSON round trip');
      // Break Alignment frees it; a projected view's Default Alignment brings the parent's back
      DW.setViewAlignment(q.doc, t.id, false);
      assert(!t.alignTo, 'broken');
      DW.moveView(q.doc, t.id, 13, 2); rfRLSheet(q);
      assert(t.x === 13 && t.y === 2, 'free again');
      var p = DW.addProjectedView(q.doc, q.r.mesh, f.id, 'right', { x: 11, y: f.y });
      assert(p.align === 'y', 'a projected view is aligned with its parent');
      DW.alignViewTo(q.doc, p.id, t.id, 'v', 'center'); rfRLSheet(q);
      assert(p.align === null && p.alignWas === 'y' && rfRLNear(p.x, t.x), 'aligned with another view instead: ' + JSON.stringify([p.align, p.alignWas, p.x, t.x]));
      DW.setViewAlignment(q.doc, p.id, true); rfRLSheet(q);
      assert(!p.alignTo && p.align === 'y' && rfRLNear(p.y, f.y), 'Default Alignment: back on its parent\'s line: ' + JSON.stringify([p.align, p.y, f.y]));
      // the reference deleted: the alignment goes with it
      DW.alignViewTo(q.doc, f.id, t.id, 'h', 'center');
      DW.deleteView(q.doc, t.id);
      assert(!f.alignTo, 'no alignment with a deleted view');
    });
    test('Lock View Focus: the focus is the sheet\'s, saved with the drawing; a hidden or deleted view has none; another sheet has its own', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 5, y: 4 }), t = DW.addView(q.doc, 'Top', { x: 12, y: 7 });
      assert(DW.viewFocus(q.doc) === null, 'none at first');
      DW.setViewFocus(q.doc, t.id);
      assert(DW.viewFocus(q.doc) === t.id && q.doc.viewFocus === t.id, 'locked on the Top view');
      assert(DW.viewFocus(JSON.parse(JSON.stringify(q.doc))) === t.id, 'saved');
      DW.setViewHidden(q.doc, t.id, true);
      assert(DW.viewFocus(q.doc) === null, 'a hidden view takes no sketch');
      assert(rfRLThrows(function () { DW.setViewFocus(q.doc, t.id); }, /hidden/), 'and cannot be given the focus');
      DW.setViewHidden(q.doc, t.id, false);
      assert(rfRLThrows(function () { DW.setViewFocus(q.doc, 77); }, /No drawing view/), 'no such view');
      DW.addSheet(q.doc);
      assert(DW.viewFocus(q.doc) === null, 'the new sheet has no focus');
      DW.activateSheet(q.doc, 0);
      assert(DW.viewFocus(q.doc) === t.id, 'the first sheet kept its own');
      DW.deleteView(q.doc, t.id);
      assert(DW.viewFocus(q.doc) === null && q.doc.viewFocus === undefined, 'gone with its view');
      DW.setViewFocus(q.doc, f.id); DW.setViewFocus(q.doc, null);
      assert(DW.viewFocus(q.doc) === null && !('viewFocus' in q.doc), 'Unlock View Focus');
    });
    test('Predefined View: an empty view that knows its orientation, nothing drawn or exported for it; Insert Model fills it where it stands; a drawing template carries it and a drawing made from the template has it filled', function () {
      var q = rfRLDoc(), f = DW.addPredefinedView(q.doc, { orient: 'Front', x: 5, y: 4 }), i = DW.addPredefinedView(q.doc, { orient: 'Isometric', x: 12, y: 7, scale: [1, 2] });
      assert(DW.isPredefinedView(f) && f.kind === 'empty' && f.predefined.orient === 'Front' && i.predefined.orient === 'Isometric', 'two predefined views');
      assert(rfRLThrows(function () { DW.addPredefinedView(q.doc, { orient: 'Sideways' }); }, /standard orientations/) && q.doc.views.length === 2, 'an unknown orientation is refused');
      var sh = rfRLSheet(q), wf = rfRLW(sh, f.id);
      assert(wf && wf.proj.lines.visible.length === 0 && sh.prims.filter(function (p) { return p.layer === wf.layer; }).length === 0, 'empty on the sheet');
      assert(!/FRONT|ISOMETRIC/.test(DW.toDXF(sh, { version: 'R12' }).split('ENTITIES')[1]), 'and in the DXF');
      var back = JSON.parse(JSON.stringify(q.doc));
      assert(DW.isPredefinedView(back.views[0]) && back.views[1].predefined.orient === 'Isometric', 'saved with the drawing');
      // a template made now carries them
      var tpl = DW.drawingTemplate(q.doc, 'shop');
      assert(JSON.stringify(tpl.predefined) === JSON.stringify([{ orient: 'Front', x: 5, y: 4, name: f.name }, { orient: 'Isometric', x: 12, y: 7, scale: [1, 2], name: i.name }]), 'the template: ' + JSON.stringify(tpl.predefined));
      // Insert Model: one, then the rest
      var one = DW.fillPredefinedViews(q.doc, [f.id]);
      assert(one.length === 1 && !f.kind && !f.predefined && f.orient === 'Front' && f.display === 'hlv' && f.x === 5 && f.y === 4 && DW.isPredefinedView(i), 'the Front filled, the other still empty: ' + JSON.stringify(f));
      sh = rfRLSheet(q); wf = rfRLW(sh, f.id);
      assert(wf.proj.lines.visible.length >= 5 && wf.proj.circles.visible.length === 1 && rfRLNear(wf.toSheet([4, 2])[0], 5), 'it shows the model where it stood: ' + wf.proj.lines.visible.length + ' lines');
      var all = DW.fillPredefinedViews(q.doc);
      assert(all.length === 1 && i.orient === 'Isometric' && i.display === 'hlr' && i.dimType === 'true' && JSON.stringify(i.scale) === '[1,2]', 'the isometric: ' + JSON.stringify(i));
      assert(DW.fillPredefinedViews(q.doc).length === 0, 'nothing left to fill');
      // a drawing from the template
      var d2 = DW.newDrawing(q.r.model, { template: tpl, date: '2026-12-22' });
      assert(d2.views.length === 2 && d2.views[0].orient === 'Front' && !d2.views[0].kind && d2.views[0].x === 5 && d2.views[1].orient === 'Isometric' && JSON.stringify(d2.views[1].scale) === '[1,2]', 'made from the template: ' + JSON.stringify(d2.views.map(function (v) { return [v.orient, v.kind, v.x, v.y, v.scale]; })));
      assert(rfRLW(DW.compute(d2, q.r.mesh, q.r.model), d2.views[0].id).proj.lines.visible.length >= 5, 'and drawn');
      assert(!DW.drawingTemplate(d2, 'again').predefined, 'a drawing with no predefined view saves none');
    });
    test('Update View / Update All Views: the picked view\'s kept linework (and a section\'s cut) is thrown away and worked out again to the same sheet; the other views keep theirs', function () {
      // (its own build: the kept results on the mesh are counted)
      var r0 = build(RFRL_BLOCK), q = { r: r0, doc: DW.newDrawing(r0.model, { date: '2026-12-22', scale: [1, 1], autoDims: false }) }, f = DW.addView(q.doc, 'Front', { x: 5, y: 4 }), t = DW.addView(q.doc, 'Top', { x: 5, y: 8 });
      var s = DW.addSectionView(q.doc, q.r.mesh, f.id, { axis: 'v', at: 3, label: 'A', x: 12, y: 4 });
      var svg = DW.toSVG(rfRLSheet(q)), mesh = q.r.mesh;
      function kept() { var o = {}; Object.keys(mesh._drawingProj || {}).forEach(function (k) { o[k] = mesh._drawingProj[k]; }); return o; }
      var k0 = kept(), nKeys = Object.keys(k0).length, cuts0 = Object.keys(mesh._drawingSections || {}).length;
      assert(nKeys >= 2 && cuts0 >= 1, 'kept on the mesh: ' + nKeys + ' projections, ' + cuts0 + ' cut');
      var n = DW.updateViews(q.doc, mesh, [f.id]);
      var k1 = kept();
      assert(n === 1 && Object.keys(k1).length === nKeys - 1 && Object.keys(mesh._drawingSections || {}).length === cuts0, 'the Front\'s projection alone was dropped: ' + n);
      assert(DW.toSVG(rfRLSheet(q)) === svg, 'worked out again: the same sheet');
      var k2 = kept(), fresh = Object.keys(k2).filter(function (k) { return k2[k] !== k0[k]; });
      assert(fresh.length === 1 && Object.keys(k2).length === nKeys, 'one projection is new, the Top\'s is the one kept: ' + fresh.length);
      assert(DW.updateViews(q.doc, mesh, [s.id]) >= 1 && !mesh._drawingSections, 'a section: its cut goes');
      assert(DW.toSVG(rfRLSheet(q)) === svg && Object.keys(mesh._drawingSections).length === cuts0, 'and is cut again');
      var all = DW.updateViews(q.doc, mesh, null);
      assert(all >= nKeys && !mesh._drawingProj && !mesh._drawingSections, 'Update All Views drops everything kept: ' + all);
      assert(DW.toSVG(rfRLSheet(q)) === svg, 'the same sheet again');
      assert(rfRLThrows(function () { DW.updateViews(q.doc, mesh, [99]); }, /No drawing view/) && DW.updateViews(q.doc, null, null) === 0, 'no such view; no mesh');
      void t;
    });

    group('rfRL: ordinate dimensions to any edge, vertex or silhouette');
    test('a vertex that is an end of an edge reads its own place and follows the edge when the part changes; a circle\'s silhouette reads centre ± radius; crowded values jog; DXF and JSON round trip', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5, scale: [1, 2] });   // (at 1:2 the hole's three values are an eighth of an inch apart on paper)
      var sh = rfRLSheet(q), w = rfRLW(sh, f.id), hole = w.proj.circles.visible[0];
      // horizontal from the left edge: the slanted edge's two ends (vertices), the hole's centre and both silhouettes
      var d = DW.addOrdinate(q.doc, f.id, { dir: 'h', base: { a: [1, 0.5], b: [1, 3.5] }, refs: [
        { p: [6, 3.5], of: { a: [7, 2.5], b: [6, 3.5] } }, { p: [7, 2.5], of: { a: [7, 2.5], b: [6, 3.5] } },
        { c: hole.c, r: hole.r }, { c: hole.c, r: hole.r, sil: [-1, 0] }, { c: hole.c, r: hole.r, sil: [1, 0] }] });
      assert(d.refs[0].kind === 'pt' && d.refs[0].of && d.refs[0].of.kind === 'aligned' && d.refs[3].sil[0] === -1 && !d.refs[2].sil, 'the references: ' + JSON.stringify(d.refs.map(function (r) { return [r.kind, !!r.of, r.sil || null]; })));
      sh = rfRLSheet(q);
      var sd = sh.dims.filter(function (x) { return x.kind === 'ordinate'; })[0];
      assert(!sd.dangling && JSON.stringify(sd.values.map(function (x) { return Math.round(x * 1e9) / 1e9; })) === '[5,6,2,1.75,2.25]', 'values: ' + JSON.stringify(sd.values));
      // crowded: 1.75, 2 and 2.25 are an eighth of an inch apart on paper, their values jog apart
      w = rfRLW(sh, f.id);
      var ix = sh.dims.indexOf(sd), texts = sh.prims.filter(function (p) { return p.k === 'text' && p.dimIx === ix; }), lines = sh.prims.filter(function (p) { return p.k === 'line' && p.dimIx === ix; });
      assert(texts.map(function (t) { return t.text; }).sort().join() === '0,1.750,2.000,2.250,5.000,6.000', 'texts: ' + texts.map(function (t) { return t.text; }).join());
      var boxes = texts.map(DW.textRect), clash = 0;
      boxes.forEach(function (a, i) { boxes.forEach(function (b, j) { if (j > i && a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9) clash++; }); });
      assert(clash === 0, 'no value on another: ' + clash);
      assert(lines.some(function (l) { return Math.abs(l.a[0] - l.b[0]) > 1e-6 && Math.abs(l.a[1] - l.b[1]) > 1e-6; }), 'a jog (a slanted piece of an extension line) where the values would overlap');
      // the silhouette's extension line starts at the tangent point, the vertex's at the vertex
      var tanL = w.toSheet([2.75, 2]), vtx = w.toSheet([6, 3.5]);
      assert(lines.some(function (l) { return rfRLNear(l.a[0], tanL[0], 1e-9) && l.a[1] > tanL[1] - 1e-9 && l.a[1] < tanL[1] + 0.2; }), 'from the hole\'s left tangent point');
      assert(lines.some(function (l) { return rfRLNear(l.a[0], vtx[0], 1e-9) && l.a[1] > vtx[1] - 1e-9 && l.a[1] < vtx[1] + 0.2; }), 'from the vertex');
      // DXF (R12: exploded) and the JSON round trip
      var dxf = DW.toDXF(sh, { version: 'R12' });
      ['1.750', '2.250', '5.000', '6.000'].forEach(function (s) { assert(dxf.indexOf('\n' + s + '\r\n') >= 0 || dxf.indexOf('\n' + s + '\n') >= 0, s + ' in the DXF'); });
      var back = JSON.parse(JSON.stringify(q.doc));
      assert(DW.toSVG(DW.compute(back, q.r.mesh, q.r.model)) === DW.toSVG(sh), 'JSON round trip: the same sheet');
      // the part changes: the chamfer's upper end goes from x 6 to x 5.5 and the hole grows; vertex and silhouettes follow
      var r2 = build(RFRL_BLOCK.replace('[6, 3.5]', '[5.5, 3.5]').replace('circle(3, 2, 0.25)', 'circle(3, 2, 0.5)'));
      noErrors(r2);
      var sh2 = DW.compute(q.doc, r2.mesh, r2.model), sd2 = sh2.dims.filter(function (x) { return x.kind === 'ordinate'; })[0];
      assert(!sd2.dangling && JSON.stringify(sd2.values.map(function (x) { return Math.round(x * 1e9) / 1e9; })) === '[4.5,6,2,1.5,2.5]', 'after the edit: ' + JSON.stringify(sd2.values) + (sd2.dangling ? ' dangling' : ''));
    });
    test('vertical sets, a baseline set and a view turned 90 degrees: the silhouette side turns with the view; a vertex whose edge is gone falls back to the nearest vertex', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 });
      var sh = rfRLSheet(q), w = rfRLW(sh, f.id), hole = w.proj.circles.visible[0];
      var d = DW.addOrdinate(q.doc, f.id, { dir: 'v', base: { a: [1, 0.5], b: [7, 0.5] }, refs: [{ c: hole.c, r: hole.r, sil: [0, 1] }, { p: [7, 2.5], of: { a: [7, 2.5], b: [6, 3.5] } }] });
      var b = DW.addBaseline(q.doc, f.id, { dir: 'h', base: { a: [1, 0.5], b: [1, 3.5] }, refs: [{ c: hole.c, r: hole.r, sil: [1, 0] }, { p: [6, 3.5], of: { a: [7, 2.5], b: [6, 3.5] } }] });
      sh = rfRLSheet(q);
      var so = sh.dims.filter(function (x) { return x.kind === 'ordinate'; })[0], sb = sh.dims.filter(function (x) { return x.kind === 'baseline'; })[0];
      assert(rfRLNear(so.values[0], 1.75) && rfRLNear(so.values[1], 2), 'vertical: the hole\'s top 1.75, the vertex 2: ' + JSON.stringify(so.values));
      assert(rfRLNear(sb.values[0], 2.25) && rfRLNear(sb.values[1], 5), 'baseline: ' + JSON.stringify(sb.values));
      DW.setViewRotation(q.doc, f.id, 90);
      var sh2 = rfRLSheet(q), so2 = sh2.dims.filter(function (x) { return x.kind === 'ordinate'; })[0];
      assert(!so2.dangling && rfRLNear(Math.abs(so2.values[0]), 1.75) && rfRLNear(Math.abs(so2.values[1]), 2), 'turned 90 degrees the set reads the same: ' + JSON.stringify(so2.values) + ' sil ' + JSON.stringify(d.refs[0].sil));
      void b;
      // an edge that is gone: the vertex stays on the nearest vertex of the view (as a plain vertex reference does)
      var q2 = rfRLDoc(), f2 = DW.addView(q2.doc, 'Front', { x: 8, y: 5 });
      DW.addOrdinate(q2.doc, f2.id, { dir: 'h', base: { a: [1, 0.5], b: [1, 3.5] }, refs: [{ p: [7, 0.5], of: { a: [3, 0.9], b: [7, 0.5] } }] });
      var s3 = DW.compute(q2.doc, q2.r.mesh, q2.r.model), d3 = s3.dims.filter(function (x) { return x.kind === 'ordinate'; })[0];
      assert(!d3.dangling && rfRLNear(d3.values[0], 6), 'on the corner still: ' + JSON.stringify(d3.values));
    });

    group('rfRL: what the review found');
    // a plate 8 x 4 x .25; slots [x0, x1, y, r] cut through it, holes [x, y, r]
    function rfRLPlate(slots, holes) {
      var c = 'p.units("in"); p.sketch("Front").rect(0, 0, 8, 4).extrude(0.25);';
      (slots || []).forEach(function (s) { c += ' p.sketch("Front", 0.25).slot(' + [s[0], s[2], s[1], s[2], 2 * s[3]].join(', ') + ').cut("through", { reverse: true });'; });
      (holes || []).forEach(function (h) { c += ' p.sketch("Front", 0.25).circle(' + h.join(', ') + ').cut("through", { reverse: true });'; });
      var r = build(c); noErrors(r);
      return r;
    }
    function rfRLOrdOf(doc, r) {
      var sh = DW.compute(doc, r.mesh, r.model), d = sh.dims.filter(function (x) { return x.kind === 'ordinate' || x.kind === 'baseline'; })[0];
      return { sheet: sh, d: d, dangling: !!d.dangling, v: JSON.stringify(d.values.map(function (x) { return Math.round(x * 1e6) / 1e6; })) };
    }
    test('an ordinate / baseline member on a slot\'s end arc (its centre or silhouette) is attached from the start and follows the slot: longer, wider, moved, both at once, beside another slot; a slot taken away dangles; a member stored without its arc\'s angles is found too', function () {
      var r = rfRLPlate([[2, 5, 2, 0.5]]), doc = DW.newDrawing(r.model, { date: '2026-12-22', scale: [1, 1], autoDims: false }); doc.autoDims = false;
      var f = DW.addView(doc, 'Front', { x: 8, y: 5 }), arcs = rfRLW(DW.compute(doc, r.mesh, r.model), f.id).proj.arcs.visible;
      function arc(x) { return arcs.filter(function (a) { return rfRLNear(a.c[0], x, 1e-6); })[0]; }
      function ref(x, sil, bare) { var a = arc(x), o = { c: a.c.slice(), r: a.r }; if (!bare) o.arcEnd = [a.a0, a.a1]; if (sil) o.sil = sil; return o; }
      ['addOrdinate', 'addBaseline'].forEach(function (add) {
        [false, true].forEach(function (bare) {
          function fresh() { var q = JSON.parse(JSON.stringify(doc)); DW[add](q, f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [ref(2, [-1, 0], bare), ref(2, null, bare), ref(5, [1, 0], bare), ref(5, null, bare)] }); return q; }
          var nm = add + (bare ? ' (no angles)' : '') + ': ', q = fresh(), o = rfRLOrdOf(q, r);
          assert(!o.dangling && o.v === '[1.5,2,5.5,5]', nm + 'as built ' + o.v + (o.dangling ? ' dangling' : ''));
          assert(DW.toSVG(o.sheet).indexOf('#a07c00') < 0, nm + 'not drawn in the dangling colour');
          [[[[2, 6, 2, 0.75]], '[1.25,2,6.75,6]', 'longer and wider'], [[[2.5, 6.25, 2.5, 0.75]], '[1.75,2.5,7,6.25]', 'moved, longer and wider'], [[[2, 5, 2, 0.25]], '[1.75,2,5.25,5]', 'narrower'],
            [[[3, 6, 1.5, 0.5]], '[2.5,3,6.5,6]', 'moved'], [[[2, 5, 2, 0.5], [2, 5, 3.4, 0.25]], '[1.5,2,5.5,5]', 'another slot beside it']].forEach(function (c) {
            var q2 = JSON.parse(JSON.stringify(q)), o2 = rfRLOrdOf(q2, rfRLPlate(c[0]));
            assert(!o2.dangling && o2.v === c[1], nm + c[2] + ' ' + o2.v + ' for ' + c[1] + (o2.dangling ? ' dangling' : ''));
            var back = rfRLOrdOf(q2, r);
            assert(!back.dangling && back.v === '[1.5,2,5.5,5]', nm + 'and back from ' + c[2] + ' ' + back.v);
          });
          var gone = rfRLOrdOf(JSON.parse(JSON.stringify(q)), rfRLPlate([]));
          assert(gone.dangling && gone.v === '[1.5,2,5.5,5]', nm + 'the slot gone: dangling at its last place ' + gone.v);
        });
      });
      // turned with the view the arc's angles and the places of the others turn too: still attached, also when the slot changes then
      var q3 = JSON.parse(JSON.stringify(doc));
      DW.addOrdinate(q3, f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [ref(2, [-1, 0]), ref(5, [1, 0])] });
      rfRLOrdOf(q3, r);
      [90, 30, 0].forEach(function (deg) {
        DW.setViewRotation(q3, f.id, deg);
        var t = JSON.parse(JSON.stringify(q3)), o3 = rfRLOrdOf(t, rfRLPlate([[2.5, 6.25, 2.5, 0.75]]));
        assert(!o3.dangling && o3.v.replace(/-/g, '') === '[1.75,7]', 'turned ' + deg + ' and changed: ' + o3.v + (o3.dangling ? ' dangling' : ''));
      });
    });
    test('two equal slots in a row: with one taken away its member dangles (it does not jump to the other), with one moved and widened the member stays on its own; a hole of the arc\'s size next to it is never taken', function () {
      var two = [[1, 2, 2, 0.25], [2.8, 3.8, 2, 0.25]], r = rfRLPlate(two, [[2.4, 2.9, 0.25]]), doc = DW.newDrawing(r.model, { date: '2026-12-22', scale: [1, 1], autoDims: false }); doc.autoDims = false;
      var f = DW.addView(doc, 'Front', { x: 8, y: 5 }), arcs = rfRLW(DW.compute(doc, r.mesh, r.model), f.id).proj.arcs.visible, a = arcs.filter(function (x) { return rfRLNear(x.c[0], 2, 1e-6); })[0];
      DW.addOrdinate(doc, f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [{ c: a.c, r: a.r, arcEnd: [a.a0, a.a1], sil: [1, 0] }] });
      var o = rfRLOrdOf(doc, r);
      assert(!o.dangling && o.v === '[2.25]', 'as built: ' + o.v);
      var gone = rfRLOrdOf(JSON.parse(JSON.stringify(doc)), rfRLPlate([two[1]], [[2.4, 2.9, 0.25]]));
      assert(gone.dangling && gone.v === '[2.25]', 'its slot gone: ' + gone.v + (gone.dangling ? ' dangling' : ' attached'));
      var wide = rfRLOrdOf(JSON.parse(JSON.stringify(doc)), rfRLPlate([[0.8, 1.6, 1.8, 0.3], two[1]], [[2.4, 2.9, 0.25]]));
      assert(!wide.dangling && wide.v === '[1.9]', 'its slot moved and widened: ' + wide.v + (wide.dangling ? ' dangling' : ''));
      // stored before the angles were kept: the arc where it was, not the hole of the same size
      var old = JSON.parse(JSON.stringify(doc)), m = old.views[0].dims[0].refs[0];
      ['arcEnd', 'nr', 'na', 'peers', 'dangling'].forEach(function (k) { delete m[k]; });
      var oo = rfRLOrdOf(old, r);
      assert(!oo.dangling && oo.v === '[2.25]' && old.views[0].dims[0].refs[0].arcEnd, 'an older file: ' + oo.v);
    });
    test('an arc a crop cut: its member is attached there; a hole a crop left as an arc is its own circle again when the crop is taken off', function () {
      var r = rfRLPlate([], [[3, 2, 0.5]]), doc = DW.newDrawing(r.model, { date: '2026-12-22', scale: [1, 1], autoDims: false }); doc.autoDims = false;
      var f = DW.addView(doc, 'Front', { x: 8, y: 5 });
      DW.setCrop(doc, f.id, { a: [-1, -1], b: [3.2, 5] });
      var pr = rfRLW(DW.compute(doc, r.mesh, r.model), f.id).proj, a = pr.arcs.visible[0];
      assert(a && !pr.circles.visible.length, 'the crop leaves an arc of the hole');
      DW.addOrdinate(doc, f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [{ c: a.c, r: a.r, arcEnd: [a.a0, a.a1], sil: [-1, 0] }] });
      var o = rfRLOrdOf(doc, r);
      assert(!o.dangling && o.v === '[2.5]', 'in the cropped view: ' + o.v + (o.dangling ? ' dangling' : ''));
      delete f.crop;
      o = rfRLOrdOf(doc, r);
      assert(!o.dangling && o.v === '[2.5]' && !f.dims[0].refs[0].arcEnd, 'uncropped it is the circle: ' + o.v + ' ' + JSON.stringify(f.dims[0].refs[0]));
    });
    test('moveBreakLine with the view\'s projection: a break line stays on the part, along both axes and in a turned view (Drawing.breakLineLimits)', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 });
      DW.addBreak(q.doc, f.id, { dir: 'vertical', a: 3, b: 5 }); DW.addBreak(q.doc, f.id, { dir: 'horizontal', a: 1.5, b: 2.5 });
      function pr() { return rfRLW(rfRLSheet(q), f.id).proj; }
      function ix(dir) { return f.breaks.map(function (b) { return b.dir; }).indexOf(dir); }
      assert(JSON.stringify([DW.breakLineLimits(pr(), 'vertical'), DW.breakLineLimits(pr(), 'horizontal')]) === '[[1,7],[0.5,3.5]]', 'the part\'s ends: ' + JSON.stringify([DW.breakLineLimits(pr(), 'vertical'), DW.breakLineLimits(pr(), 'horizontal')]));
      var was = JSON.stringify(f.breaks);
      [['vertical', 'b', 7], ['vertical', 'b', 12], ['vertical', 'a', 1], ['vertical', 'a', -4], ['horizontal', 'b', 3.6], ['horizontal', 'a', 0.5]].forEach(function (c) {
        assert(rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, ix(c[0]), c[1], c[2], pr()); }, /past the end of the part/), c.join(' ') + ' is refused');
      });
      assert(JSON.stringify(f.breaks) === was, 'nothing changed');
      DW.moveBreakLine(q.doc, f.id, ix('vertical'), 'b', 6.9, pr());
      assert(f.breaks[ix('vertical')].b === 6.9, 'inside it moves');
      DW.setViewRotation(q.doc, f.id, 180);
      var l = DW.breakLineLimits(pr(), 'vertical');
      assert(rfRLNear(l[0], -7) && rfRLNear(l[1], -1) && rfRLThrows(function () { DW.moveBreakLine(q.doc, f.id, ix('vertical'), 'a', -7.5, pr()); }, /past the end/), 'turned half round: ' + JSON.stringify(l));
    });
    test('a template\'s predefined view keeps the name it was given; an automatic name is numbered afresh and no name comes twice; moved to another sheet a view leaves its alignment and the focus behind', function () {
      var q = rfRLDoc();
      DW.addPredefinedView(q.doc, { orient: 'Top', x: 5, y: 8, scale: [1, 2], name: 'My Top' });
      DW.addPredefinedView(q.doc, { orient: 'Front', x: 5, y: 3 });
      DW.addPredefinedView(q.doc, { orient: 'Right', x: 9, y: 3, name: 'my top' });
      var d = DW.newDrawing(q.r.model, { template: JSON.parse(JSON.stringify(DW.drawingTemplate(q.doc, 'shop'))), date: '2026-12-22' });
      assert(d.views[0].name === 'My Top' && d.views[0].orient === 'Top', 'the given name: ' + JSON.stringify(d.views.map(function (v) { return v.name; })));
      var names = d.views.map(function (v) { return v.name.toLowerCase(); });
      assert(names.length === 3 && names.every(function (n, i) { return names.indexOf(n) === i; }) && /^drawing view\d+$/.test(names[1]), 'no name twice: ' + names.join(' | '));
      var p = rfRLDoc(), a = DW.addView(p.doc, 'Front', { x: 5, y: 4 }), b = DW.addView(p.doc, 'Top', { x: 12, y: 7 }), c = DW.addView(p.doc, 'Right', { x: 14, y: 4 });
      DW.alignViewTo(p.doc, b.id, a.id, 'h', 'center'); DW.alignViewTo(p.doc, c.id, b.id, 'v', 'center'); DW.setViewFocus(p.doc, a.id);
      DW.addSheet(p.doc); DW.activateSheet(p.doc, 0);
      DW.moveViewToSheet(p.doc, a.id, 1);
      assert(!b.alignTo && c.alignTo && c.alignTo.view === b.id, 'the one lined up with the moved view is free, the other alignment stays: ' + JSON.stringify([b.alignTo, c.alignTo]));
      assert(p.doc.viewFocus == null && DW.viewFocus(p.doc) === null, 'the focus is off');
    });
    test('two horizontal ordinate sets on the same side of a view: the second steps its line out (outerNow) until no value is on another', function () {
      var q = rfRLDoc(), f = DW.addView(q.doc, 'Front', { x: 8, y: 5 }), hole = rfRLW(rfRLSheet(q), f.id).proj.circles.visible[0];
      DW.addOrdinate(q.doc, f.id, { dir: 'h', base: { a: [1, 0.5], b: [1, 3.5] }, refs: [{ c: hole.c, r: hole.r }, { a: [7, 0.5], b: [7, 2.5] }] });
      DW.addOrdinate(q.doc, f.id, { dir: 'h', base: { a: [7, 0.5], b: [7, 2.5] }, refs: [{ c: hole.c, r: hole.r }, { a: [1, 0.5], b: [1, 3.5] }] });
      var sh = rfRLSheet(q), sets = sh.dims.filter(function (d) { return d.kind === 'ordinate'; }), tx = sh.prims.filter(function (p) { return p.k === 'text' && p.dimIx != null; });
      assert(sets.length === 2 && !(sets[0].outerNow > 0) && sets[1].outerNow > 0, 'stepped out: ' + sets.map(function (d) { return d.outerNow; }).join(' / '));
      var on = 0;
      tx.forEach(function (a, i) { tx.forEach(function (b, j) { var x = DW.textRect(a), y = DW.textRect(b); if (j > i && x.x0 < y.x1 - 1e-9 && y.x0 < x.x1 - 1e-9 && x.y0 < y.y1 - 1e-9 && y.y0 < x.y1 - 1e-9) on++; }); });
      assert(tx.length === 6 && on === 0, tx.length + ' values, ' + on + ' on another');
    });
    test('a member never jumps to a slot\'s other end or to an equal hole that stayed: a slot lengthened by more than a quarter of the view, its other end come to where this one was, a hole moved far; Smart Dimensions to the arc and a turned view too', function () {
      function mk(slots, holes) {
        var r = rfRLPlate(slots, holes), doc = DW.newDrawing(r.model, { date: '2026-12-22', scale: [1, 1], autoDims: false }); doc.autoDims = false;
        var f = DW.addView(doc, 'Front', { x: 8, y: 5 });
        return { r: r, doc: doc, f: f, pr: rfRLW(DW.compute(doc, r.mesh, r.model), f.id).proj };
      }
      function arcAt(m, x) { return m.pr.arcs.visible.filter(function (a) { return rfRLNear(a.c[0], x, 1e-6) && rfRLNear(a.c[1], 2, 1e-6); })[0]; }
      function slot(x0, x1, w) { return [[x0, x1, 2, w || 0.25]]; }
      ['addOrdinate', 'addBaseline'].forEach(function (add) {
        [true, false].forEach(function (sil) {
          // [slot as built, member's end 0 / 1, slot after, where the end is then]
          [[slot(2, 3), 1, slot(2, 6), 6], [slot(5, 6), 0, slot(1, 6), 1], [slot(2, 3), 1, slot(3, 6), 6], [slot(4, 6), 0, slot(2, 4), 2], [slot(2, 3), 1, slot(2.7, 3.7), 3.7],
            [slot(2, 3), 1, slot(3, 6, 0.4), null], [slot(1, 2).concat(slot(4, 5)), 1, slot(1, 2.5).concat(slot(4, 5)), 2.5], [slot(1, 4).concat([[1, 4, 3, 0.25]]), 1, slot(1, 7).concat([[1, 4, 3, 0.25]]), 7]].forEach(function (c) {
            var m = mk(c[0]), e = c[1], a = arcAt(m, c[0][0][e]), o = { c: a.c.slice(), r: a.r, arcEnd: [a.a0, a.a1] }, s = sil ? (e ? 1 : -1) : 0;
            if (sil) o.sil = [s, 0];
            DW[add](m.doc, m.f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [o] });
            var was = rfRLOrdOf(m.doc, m.r), now = rfRLOrdOf(m.doc, rfRLPlate(c[2])), nm = add + (sil ? ' silhouette ' : ' centre ') + JSON.stringify([c[0], c[2]]) + ': ';
            assert(!was.dangling && was.v === JSON.stringify([c[0][0][e] + s * 0.25]), nm + 'as built ' + was.v);
            if (c[3] == null) assert(now.dangling && now.v === was.v, nm + 'moved far and widened at once: not known, dangling: ' + now.v + (now.dangling ? '' : ' attached'));
            else assert(!now.dangling && now.v === JSON.stringify([c[3] + s * 0.25]), nm + now.v + (now.dangling ? ' dangling' : ' attached'));
          });
        });
      });
      // turned with Rotate View first
      var t = mk(slot(2, 3)), ta = arcAt(t, 3);
      DW.addOrdinate(t.doc, t.f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [{ c: ta.c, r: ta.r, arcEnd: [ta.a0, ta.a1], sil: [1, 0] }] });
      rfRLOrdOf(t.doc, t.r); DW.setViewRotation(t.doc, t.f.id, 90);
      var to = rfRLOrdOf(t.doc, rfRLPlate(slot(2, 6)));
      assert(!to.dangling && to.v.replace('-', '') === '[6.25]', 'turned 90: ' + to.v + (to.dangling ? ' dangling' : ''));
      // equal holes: the moved one is followed, the one that stayed is not taken; a row that moved along by its pitch is followed
      [[[[2, 2, 0.25], [3, 2, 0.25]], 1, [[2, 2, 0.25], [6, 2, 0.25]], 6], [[[2, 2, 0.25], [3, 2, 0.25]], 1, [[2, 2, 0.25], [6, 2, 0.25], [7, 2, 0.25]], null],
        [[[2, 2, 0.25], [3, 2, 0.25], [4, 2, 0.25]], 0, [[3, 2, 0.25], [4, 2, 0.25], [5, 2, 0.25]], 3]].forEach(function (c) {
        var m = mk([], c[0]), h = c[0][c[1]];
        DW.addOrdinate(m.doc, m.f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [{ c: [h[0], h[1]], r: h[2] }] });
        rfRLOrdOf(m.doc, m.r);
        var n = rfRLOrdOf(m.doc, rfRLPlate([], c[2]));
        assert(c[3] == null ? n.dangling && n.v === '[' + h[0] + ']' : !n.dangling && n.v === '[' + c[3] + ']', 'holes ' + JSON.stringify(c[0]) + ' to ' + JSON.stringify(c[2]) + ': ' + n.v + (n.dangling ? ' dangling' : ' attached'));
      });
      // a Smart Dimension from the plate's edge to the slot's end arc
      [[slot(2, 3), slot(2, 6), 6], [slot(2, 3), slot(3, 6), 6], [slot(2, 3), slot(2.7, 3.7), 3.7]].forEach(function (c) {
        var m = mk(c[0]), a = arcAt(m, 3);
        DW.addSmartDim(m.doc, m.f.id, { edge: [[0, 0], [0, 4]] }, { arc: { c: a.c, r: a.r, a0: a.a0, a1: a.a1 } }, [1.5, -1], { scale: 1 });
        function read(r) { DW.compute(m.doc, r.mesh, r.model); return JSON.parse(JSON.stringify(m.f.dims[0])); }
        var d0 = read(m.r); assert(d0 && !d0.dangling && rfRLNear(d0.value, 3), 'Smart Dimension as built: ' + (d0 && d0.value));
        var d1 = read(rfRLPlate(c[1])); assert(!d1.dangling && rfRLNear(d1.value, c[2]), 'Smart Dimension ' + JSON.stringify(c) + ': ' + d1.value + (d1.dangling ? ' dangling' : ''));
      });
      // and to a hole beside an equal one, also in a view turned 90
      [0, 90].forEach(function (deg) {
        var m = mk([], [[2, 2, 0.25], [3, 2, 0.25]]), r1 = rfRLPlate([], [[2, 2, 0.25], [6, 2, 0.25]]);
        var d = DW.addSmartDim(m.doc, m.f.id, { edge: [[0, 0], [0, 4]] }, { circle: { c: [3, 2], r: 0.25 } }, [1.5, -1], { scale: 1 });
        DW.compute(m.doc, m.r.mesh, m.r.model); DW.setViewRotation(m.doc, m.f.id, deg);
        m.doc = JSON.parse(JSON.stringify(m.doc)); d = m.doc.views[0].dims[0];
        DW.compute(m.doc, r1.mesh, r1.model);
        assert(!d.dangling && rfRLNear(d.value, 6), 'Smart Dimension to the moved hole, view turned ' + deg + ': ' + d.value + (d.dangling ? ' dangling' : ''));
      });
    });
    function rfRLHoleDoc(r) {
      var doc = DW.newDrawing(r.model, { scale: [1, 1], autoDims: false }); doc.autoDims = false;
      var f = DW.addView(doc, 'Front', { x: 8, y: 5 });
      DW.compute(doc, r.mesh, r.model);
      DW.addOrdinate(doc, f.id, { dir: 'h', base: { a: [0, 0], b: [0, 4] }, refs: [{ c: [1, 2], r: 0.06 }] });
      var a = rfRLOrdOf(doc, r);
      assert(!a.dangling && a.v === '[1]', 'initial ordinate ' + a.v);
      return JSON.parse(JSON.stringify(doc));
    }
    test('a deleted hole cannot jump to another hole resized in place, near or far, after save and reopen', function () {
      [1.5, 6].forEach(function (x) {
        var a = rfRLPlate([], [[x, 2, 0.08], [1, 2, 0.06]]), b = rfRLPlate([], [[x, 2, 0.06]]);
        var doc = rfRLHoleDoc(a), n = rfRLOrdOf(doc, b);
        assert(n.dangling && n.v === '[1]', 'deleted at 1, resized at ' + x + ': ' + n.v);
        assert(rfRLOrdOf(doc, b).dangling, 'still missing on the next update');
        assert(!rfRLOrdOf(doc, a).dangling, 'undo brings it back');
      });
    });
    test('the first hole of a 26-hole row moves past the nearest neighbour distance; two equally near destinations dangle', function () {
      function plate(first) {
        var c = 'p.units("in"); p.sketch("Front").rect(0, 0, 8, 4).extrude(0.25); p.sketch("Front", 0.25)';
        for (var i = 0; i < 26; i++) c += '.circle(' + (i ? 1 + i * 0.2 : first) + ',2,0.06)';
        var r = build(c + '.cut("through", {reverse:true});'); noErrors(r); return r;
      }
      var doc = rfRLHoleDoc(plate(1)), n = rfRLOrdOf(doc, plate(0.5));
      assert(!n.dangling && n.v === '[0.5]', 'moved to 0.5, neighbour at 1.2: ' + n.v);
      var two = rfRLHoleDoc(rfRLPlate([], [[1, 2, 0.06], [2, 2, 0.06]]));
      var m = rfRLOrdOf(two, rfRLPlate([], [[0.7, 2, 0.06], [2, 2, 0.06], [1.3, 2, 0.06]]));
      assert(m.dangling && m.v === '[1]', '0.7 and 1.3 are equally near: ' + m.v);
    });
    test('a row changes pitch beside a different size hole; a newly added nearer hole cannot steal a moved one', function () {
      var doc = rfRLHoleDoc(rfRLPlate([], [[1, 2, 0.06], [2, 2, 0.06], [3, 2, 0.06], [4, 3, 0.2]]));
      var n = rfRLOrdOf(doc, rfRLPlate([], [[0.9, 2, 0.06], [2, 2, 0.06], [3.1, 2, 0.06], [4, 3, 0.2]]));
      assert(!n.dangling && n.v === '[0.9]', 'mixed sizes, new pitch: ' + n.v);
      var two = rfRLHoleDoc(rfRLPlate([], [[1, 2, 0.06], [2, 2, 0.06]]));
      var m = rfRLOrdOf(two, rfRLPlate([], [[2.5, 2, 0.06], [2, 2, 0.06], [1.4, 2, 0.06]]));
      assert(m.dangling && m.v === '[1]', 'two new neighbours after adding a hole: ' + m.v);
    });
    test('moved patterns can land on old centres, but a deletion plus a resize is not a row shift', function () {
      function check(old, after, want) {
        function view(rows) {
          return { bounds: { umin: 0, vmin: 0, umax: 8, vmax: 4 }, circlesAll: rows.map(function (h) { return { c: h.slice(0, 2), r: h[2] || 0.06 }; }) };
        }
        var d = { kind: 'dia', c: old[0].slice(0, 2), r: 0.06 };
        assert(DW.reattachDim(d, view(old)), 'initial centre');
        d = JSON.parse(JSON.stringify(d));
        var ok = DW.reattachDim(d, view(after));
        assert(want ? ok && !d.dangling && rfRLNear(d.c[0], want[0]) && rfRLNear(d.c[1], want[1]) : !ok && d.dangling, JSON.stringify([old, after, want, d.c, d.dangling]));
      }
      check([[1, 1], [1, 3], [2, 1, 0.1]], [[2, 1], [2, 3], [3, 1, 0.1]], [2, 1]);
      check([[1, 1], [2, 1, 0.1]], [[2, 1], [3, 1, 0.1]], [2, 1]);
      check([[1, 1], [2, 1], [3, 1]], [[2, 1], [3, 1], [4, 1], [7, 3]], [2, 1]);
      check([[1, 1], [2, 1]], [[1.1, 1], [2, 1], [2, 2]], [1.1, 1]);
      check([[1, 1], [2, 1], [3, 1, 0.1]], [[2, 1], [3, 1]], null);
      check([[2, 1], [1, 1], [3, 1]], [[2, 1], [3, 1], [4, 1]], [3, 1]);
    });
  })();
