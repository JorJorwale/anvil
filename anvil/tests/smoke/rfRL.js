  // --- rfRL (2026-12-22, lane drawing): what the drawing flows driven by mouse on 2026-11-19 could not reach, with real
  // mouse and key events on a 6 x 3 x 1 inch block (a Ø.5 hole, one chamfered corner): a turned text's box against the
  // box Chrome draws; a break line, a detail circle (centre, rim), the pieces of a half / offset / aligned cutting line
  // and a view's FeatureManager row dragged; Update View, Lock View Focus, Alignment by Origin / Center, Predefined
  // View; Broken-out Section and Crop View drawn by the mouse; ordinate dimensions on edges, vertices and silhouettes ---
  (function () {
    var RFRL_BLOCK = 'p.name("RL-BLOCK").units("in");\np.sketch("Front").polyline([[1, 0.5], [7, 0.5], [7, 2.5], [6, 3.5], [1, 3.5]], true).extrude(1);\np.sketch("Front", 1).circle(3, 2, 0.25).cut("through", { reverse: true });\n';
    async function rfRLDone() { await idle(); await UI.drawing.ready(); await wait(20); }
    async function rfRLClose() { if (UI.drawingActive()) { anvil.drawing.close(); await idle(); if (modalOpen()) clickModalButton("Don't Save"); } }
    function rfRLSvg() { return D.querySelector('#drawing-sheet svg'); }
    function rfRLClient(p) {
      var svg = rfRLSvg(), m = svg.getScreenCTM(), pt = svg.createSVGPoint();
      pt.x = p[0]; pt.y = UI.drawing.state.sheet.size[1] - p[1];
      return pt.matrixTransform(m);
    }
    function rfRLMouse(type, p, extra) {
      var q = rfRLClient(p), o = { bubbles: true, cancelable: true, button: type === 'contextmenu' ? 2 : 0, buttons: type === 'mouseup' || type === 'mousemove' ? 0 : 1, clientX: q.x, clientY: q.y, detail: type === 'dblclick' ? 2 : 1 };
      if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      (type === 'mouseup' ? W : rfRLSvg()).dispatchEvent(new W.MouseEvent(type, o));
    }
    function rfRLClick(p, extra) { rfRLMouse('mousemove', p, extra); rfRLMouse('mousedown', p, extra); rfRLMouse('mouseup', p, extra); }
    async function rfRLDrag(a, b, extra) {
      rfRLMouse('mousemove', a, extra); rfRLMouse('mousedown', a, extra);
      for (var i = 1; i <= 6; i++) { rfRLMouse('mousemove', [a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6], Object.assign({ buttons: 1 }, extra || {})); await wait(10); }
      rfRLMouse('mouseup', b, extra); await rfRLDone();
    }
    function rfRLKey(k, extra) { D.dispatchEvent(new W.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {}))); }
    async function rfRLUndo() { rfRLKey('z', { ctrlKey: true }); await rfRLDone(); await rfRLDone(); }
    function rfRLTab(name) { var t = Array.prototype.filter.call(D.querySelectorAll('#ribbon-tabs .rtab'), function (x) { return x.textContent === name; })[0]; if (t) t.click(); return !!t; }
    function rfRLRibbon(tab, label) {
      rfRLTab(tab);
      var b = Array.prototype.filter.call(D.querySelectorAll('#ribbon-buttons button'), function (x) { return (x.getAttribute('aria-label') || '') === label; })[0];
      assert(b, 'ribbon button ' + label + ' in ' + Array.prototype.map.call(D.querySelectorAll('#ribbon-buttons button'), function (x) { return x.getAttribute('aria-label'); }).join(' | '));
      return b;
    }
    function rfRLRows() { return Array.prototype.slice.call(D.querySelectorAll('.menu .mi')); }
    function rfRLRowText(r) { return r.textContent.replace(/\s+/g, ' ').trim(); }
    // the rows of the menu a right-click at p opens; label: click that row (its text starts with it)
    async function rfRLCtx(p, label) {
      rfRLMouse('mousemove', p); rfRLMouse('contextmenu', p); await wait(30);
      var rows = rfRLRows(), texts = rows.map(rfRLRowText);
      if (label) {
        var r = rows.filter(function (x, i) { return texts[i].indexOf(label) === 0; })[0];
        assert(r, label + ' in the menu: ' + texts.join(' | '));
        assert(!r.classList.contains('disabled'), label + ' is greyed');
        r.dispatchEvent(new W.MouseEvent('mouseenter', { bubbles: true })); r.click(); await wait(30);
      }
      if (UI.closeMenus) UI.closeMenus();
      await rfRLDone();
      return texts;
    }
    // a row of the menu bar's menu `name`
    async function rfRLMenu(name, label) {
      var lis = D.querySelectorAll('#menus > li'), m = null;
      for (var i = 0; i < lis.length; i++) if (lis[i].textContent.trim().indexOf(name) === 0) m = lis[i];
      assert(m, 'menu ' + name);
      m.dispatchEvent(new W.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      var rows = rfRLRows(), hit = rows.filter(function (r) { return rfRLRowText(r).indexOf(label) === 0; })[0] || rows.filter(function (r) { return rfRLRowText(r).indexOf(label) > 0; })[0];
      assert(hit, label + ' in ' + name + ': ' + rows.map(rfRLRowText).join(' | ').slice(0, 700));
      hit.click();
      if (UI.closeMenus) UI.closeMenus();
      await rfRLDone();
    }
    function rfRLViews() { return UI.drawing.state.sheet.views; }
    function rfRLW(id) { return rfRLViews().filter(function (w) { return w.view.id === id; })[0]; }
    function rfRLDoc(id) { return anvil.drawing.doc().views.filter(function (v) { return v.id === id; })[0]; }
    function rfRLBy(orient) { return anvil.drawing.doc().views.filter(function (v) { return v.orient === orient && !v.kind; })[0]; }
    // a free spot inside the view's box (its lower-left corner, off the linework and the annotations)
    function rfRLOn(w) { return [w.box.x0 + 0.04, w.box.y0 + 0.04]; }
    function rfRLK() { return 1 / 25.4; }
    function rfRLNear(a, b, tol) { return Math.abs(a - b) <= (tol == null ? 1e-6 : tol); }
    // paper size of n screen pixels
    function rfRLPx(n) { var a = rfRLClient([0, 0]), b = rfRLClient([1, 0]); return n / Math.abs(b.x - a.x); }
    function rfRLOK() { var b = D.querySelector('button.pm-ok'); assert(b, 'the PM\'s OK'); b.click(); }
    function rfRLPMSelect(val) {
      var s = Array.prototype.filter.call(D.querySelectorAll('#pm select'), function (x) { return Array.prototype.some.call(x.options, function (o) { return o.value === val; }); })[0];
      assert(s, 'a PM list with ' + val);
      s.value = val; s.dispatchEvent(new W.Event('change', { bubbles: true }));
    }
    async function rfRLOpen(extra, opts) {
      await rfRLClose();
      await anvil.newPart(); await idle(); await anvil.run(RFRL_BLOCK + (extra || '')); await idle();
      anvil.drawing.make(Object.assign({ fresh: true, autoDims: false }, opts || {})); await rfRLDone();
      UI.drawing.fit(); await wait(20);
    }
    async function rfRLRoundTrip() {
      var svg0 = anvil.drawing.svg(), ix = UI.drawing.state.index;
      UI.markClean(); anvil.drawing.close(); await idle();
      if (modalOpen()) clickModalButton("Don't Save");
      var json = JSON.stringify(anvil.model());
      await anvil.load(json); await idle();
      anvil.drawing.open(ix); await rfRLDone(); UI.drawing.fit(); await wait(20);
      var svg1 = anvil.drawing.svg();
      assert(svg1 === svg0, 'the SVG after save / open differs (' + svg0.length + ' -> ' + svg1.length + ')');
      return svg1.length;
    }
    // the paper box Chrome draws an element of the live sheet in
    function rfRLDrawnBox(el) {
      var r = el.getBoundingClientRect(), svg = rfRLSvg(), inv = svg.getScreenCTM().inverse(), H = UI.drawing.state.sheet.size[1];
      function P(x, y) { var pt = svg.createSVGPoint(); pt.x = x; pt.y = y; var q = pt.matrixTransform(inv); return [q.x, H - q.y]; }
      var a = P(r.left, r.bottom), b = P(r.right, r.top);
      return { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
    }
    // the DIMENSIONS layer's text primitives with the elements that draw them (one element per primitive, in order)
    function rfRLDimTexts() {
      var g = rfRLSvg().querySelector(':scope > g[data-layer="DIMENSIONS"]'), els = g ? g.querySelectorAll(':scope > :not(g), :scope > g[data-of] > *') : [];
      var prims = UI.drawing.state.sheet.prims.filter(function (p) { return p.layer === 'DIMENSIONS'; });
      assert(els.length === prims.length, 'one element a DIMENSIONS primitive: ' + els.length + ' / ' + prims.length);
      var out = [];
      prims.forEach(function (p, i) { if (p.k === 'text') out.push({ prim: p, el: els[i] }); });
      return out;
    }

    step('rfRL a: the box of a turned text is where Chrome draws it: an ordinate set\'s values written up the sheet (start-anchored, 90°), a set left of the view (end-anchored) and a toleranced vertical dimension; a click on the far end of a value written upward selects its dimension', async function () {
      var errs0 = errors.length;
      await rfRLOpen();
      try {
        var F = rfRLBy('Front'), wF = rfRLW(F.id), hole = wF.proj.circles.visible[0];
        anvil.drawing.horizontalOrdinate(F.id, { base: { a: [1, 0.5], b: [1, 3.5] }, refs: [{ c: hole.c, r: hole.r }, { a: [7, 0.5], b: [7, 2.5] }] });
        anvil.drawing.ordinate(F.id, { dir: 'v', side: -1, base: { a: [1, 0.5], b: [7, 0.5] }, refs: [{ c: hole.c, r: hole.r }, { a: [1, 3.5], b: [6, 3.5] }] });
        await rfRLDone();
        var list = rfRLDimTexts(), up = list.filter(function (t) { return t.prim.rot === 90 && t.prim.anchor === 'start'; }), left = list.filter(function (t) { return !t.prim.rot && t.prim.anchor === 'end'; });
        assert(up.length === 3 && left.length === 3, 'three values written upward, three ending left of the view: ' + up.length + ' / ' + left.length);
        var worst = 0;
        up.concat(left).forEach(function (t) {
          var r = W.Drawing.textRect(t.prim), d = rfRLDrawnBox(t.el), h = t.prim.h, w = Math.max(r.x1 - r.x0, r.y1 - r.y0);
          var dc = [(d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2], rc = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2], off = Math.hypot(dc[0] - rc[0], dc[1] - rc[1]);
          worst = Math.max(worst, off / w);
          assert(off <= 0.5 * h + 0.2 * w, t.prim.text + ' (' + t.prim.anchor + ', ' + (t.prim.rot || 0) + '°): textRect ' + JSON.stringify(r) + ' is not where Chrome draws it ' + JSON.stringify(d));
          assert(dc[0] > r.x0 - 0.3 * h && dc[0] < r.x1 + 0.3 * h && dc[1] > r.y0 - 0.3 * h && dc[1] < r.y1 + 0.3 * h, t.prim.text + ': the drawn text\'s middle lies in its box');
          // the same turn: upright boxes for the values written upward
          assert(((d.y1 - d.y0) > (d.x1 - d.x0)) === ((r.y1 - r.y0) > (r.x1 - r.x0)), t.prim.text + ': drawn ' + (d.y1 - d.y0 > d.x1 - d.x0 ? 'upright' : 'flat') + ' as its box says');
        });
        // a click near the top of the longest value written upward: its dimension is selected
        var t0 = up[0], d0 = rfRLDrawnBox(t0.el), at = [(d0.x0 + d0.x1) / 2, d0.y0 + (d0.y1 - d0.y0) * 0.85];
        rfRLClick(at); await rfRLDone();
        var sel = UI.drawing.state.sel, sd = UI.drawing.state.sheet.dims[t0.prim.dimIx];
        assert(sel && sel.kind === 'dim' && sel.view === sd.view && sel.index === sd.index, 'the click at the far end of ' + t0.prim.text + ' selected ' + JSON.stringify(sel) + ', not the ordinate set ' + JSON.stringify({ view: sd.view, index: sd.index }));
        rfRLKey('Escape'); await rfRLDone();
        if (UI.hasPM && UI.hasPM()) { UI.pmCancel(); await rfRLDone(); }
        // the exports say the same place: the SVG file's own text elements
        var holder = D.createElement('div'); holder.style.cssText = 'position:absolute;left:0;top:0;width:800px;height:600px;visibility:hidden';
        holder.innerHTML = anvil.drawing.svg(); D.body.appendChild(holder);
        try {
          var svgEl = holder.querySelector('svg'), turned = Array.prototype.filter.call(svgEl.querySelectorAll('text[transform]'), function (x) { return /rotate\(-90/.test(x.getAttribute('transform')) && x.getAttribute('text-anchor') === 'start'; });
          assert(turned.length >= 3, 'the SVG file writes the values turned: ' + turned.length);
        } finally { holder.remove(); }
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'six turned / anchored values within ' + worst.toFixed(2) + ' of a text length of where Chrome draws them; the far end of a value picks its dimension';
      } finally { UI.markClean(); }
    });

    step('rfRL b: dragged on the sheet: a break line (the kept length changes), a detail circle by its rim (resized) and by its centre point (moved), each piece of a half, an offset and an aligned cutting line (the section follows); Ctrl+Z each; a view\'s FeatureManager row dragged onto Sheet2 moves it there', async function () {
      var errs0 = errors.length;
      await rfRLOpen();
      try {
        var F = rfRLBy('Front'), Tp = rfRLBy('Top'), wF = rfRLW(F.id), s = wF.scale, px2 = rfRLPx(2.5) / s;
        // --- a break line
        anvil.drawing.breakView(F.id, { dir: 'vertical', a: 4, b: 5.5 }); await rfRLDone();
        wF = rfRLW(F.id);
        var band = wF.breaks.vertical[0], ym = (wF.box.y0 + wF.box.y1) / 2 + 0.31, W0 = wF.box.x1 - wF.box.x0;
        await rfRLDrag([band.olo, ym], [band.olo - 0.5, ym]);
        var bk = rfRLDoc(F.id).breaks[0];
        assert(rfRLNear(bk.a, 4 - 0.5 / s, px2) && bk.b === 5.5, 'the left break line dragged half an inch of paper left: ' + JSON.stringify(bk) + ' (scale ' + s + ')');
        wF = rfRLW(F.id);
        assert(rfRLNear(wF.box.x1 - wF.box.x0, W0 - 0.5, rfRLPx(3)), 'the view is that much shorter: ' + W0 + ' -> ' + (wF.box.x1 - wF.box.x0));
        assert(/Break line moved/.test(statusText()), 'status: ' + statusText());
        // it cannot pass the other line (the removed length is 2 in of model behind a .4 in gap): held just short of it
        band = wF.breaks.vertical[0];
        await rfRLDrag([band.olo, ym], [band.olo + 3.5, ym]);
        bk = rfRLDoc(F.id).breaks[0];
        assert(bk.a < bk.b && bk.b === 5.5 && bk.b - bk.a < 0.2, 'held short of the other line: ' + JSON.stringify(bk));
        await rfRLUndo(); await rfRLUndo();
        assert(rfRLDoc(F.id).breaks[0].a === 4, 'Ctrl+Z twice: the break line back at 4: ' + JSON.stringify(rfRLDoc(F.id).breaks[0]));
        await rfRLCtx(rfRLOn(rfRLW(F.id)), 'Un-Break View');
        assert(!rfRLDoc(F.id).breaks, 'Un-Break View');
        // --- a detail circle: rim = resize, centre point (once selected) = move
        var nV = anvil.drawing.doc().views.length;
        anvil.drawing.detailView(F.id, { c: [5, 1.5], r: 0.5, label: 'A' }); await rfRLDone();
        var Dv = anvil.drawing.doc().views.slice(-1)[0];
        assert(anvil.drawing.doc().views.length === nV + 1 && Dv.kind === 'detail', 'a detail view: ' + JSON.stringify(Dv.detail));
        wF = rfRLW(F.id);
        var c0 = wF.toSheet(Dv.detail.c), rr = Dv.detail.r * s, ang = 200 * Math.PI / 180, rim = [c0[0] + rr * Math.cos(ang), c0[1] + rr * Math.sin(ang)];
        var wide0 = rfRLW(Dv.id).box.x1 - rfRLW(Dv.id).box.x0;
        await rfRLDrag(rim, [c0[0] + 1.6 * rr * Math.cos(ang), c0[1] + 1.6 * rr * Math.sin(ang)]);
        Dv = rfRLDoc(Dv.id);
        assert(rfRLNear(Dv.detail.r, 0.8, px2 * 1.5) && rfRLNear(Dv.detail.c[0], 5) && rfRLNear(Dv.detail.c[1], 1.5), 'the rim dragged out: the circle is bigger, where it was: ' + JSON.stringify(Dv.detail));
        assert(rfRLNear((rfRLW(Dv.id).box.x1 - rfRLW(Dv.id).box.x0) / wide0, 1.6, 0.1), 'the detail view shows that much more');
        assert(UI.drawing.state.sel && UI.drawing.state.sel.kind === 'view' && UI.drawing.state.sel.id === Dv.id, 'the detail is selected');
        assert(D.querySelector('#dw-overlay .dw-vhandle-centre'), 'its centre point shows on the parent');
        await rfRLDrag(c0, [c0[0] - 0.6, c0[1] + 0.3]);
        Dv = rfRLDoc(Dv.id);
        assert(rfRLNear(Dv.detail.c[0], 5 - 0.6 / s, px2) && rfRLNear(Dv.detail.c[1], 1.5 + 0.3 / s, px2) && rfRLNear(Dv.detail.r, 0.8, px2 * 1.5), 'the centre point dragged: the circle moved, its size kept: ' + JSON.stringify(Dv.detail));
        await rfRLUndo();
        assert(rfRLNear(rfRLDoc(Dv.id).detail.c[0], 5), 'Ctrl+Z: back at 5');
        await rfRLUndo();
        assert(rfRLNear(rfRLDoc(Dv.id).detail.r, 0.5), 'Ctrl+Z: radius .5 again');
        // --- cutting lines: half (two pieces), offset (five), aligned (two)
        function path(v) { return W.Drawing.sectionCutPath(rfRLDoc(v.id).section, rfRLW(F.id), rfRLK()).pts; }
        function mid(a, b, t) { t = t == null ? 0.5 : t; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
        function cut(v) { return JSON.stringify(rfRLW(v.id).proj.stats); }
        anvil.drawing.sectionView(F.id, { axis: 'h', at: 1, type: 'half', c: 4.5, side: -1, label: 'B' }); await rfRLDone();
        var Hs = anvil.drawing.doc().views.slice(-1)[0], hp = path(Hs), st0 = cut(Hs);
        assert(Hs.section.type === 'half', 'a half section');
        wF = rfRLW(F.id);
        var hy = wF.toSheet([0, 2])[1];
        await rfRLDrag(mid(hp[0], hp[1], 0.3), [mid(hp[0], hp[1], 0.3)[0], hy + rfRLPx(3)]);
        Hs = rfRLDoc(Hs.id);
        assert(Hs.section.at === 2 && Hs.section.c === 4.5, 'the cutting leg dragged to the hole: snapped onto its centre, the return leg kept: ' + JSON.stringify(Hs.section));
        assert(cut(Hs) !== st0, 'the half section was cut again');
        hp = path(Hs);
        await rfRLDrag(mid(hp[1], hp[2], 0.7), [mid(hp[1], hp[2], 0.7)[0] + 0.4, mid(hp[1], hp[2], 0.7)[1] + 0.1]);
        Hs = rfRLDoc(Hs.id);
        assert(rfRLNear(Hs.section.c, 4.5 + 0.4 / s, px2) && Hs.section.at === 2, 'the return leg dragged along the line: ' + JSON.stringify(Hs.section));
        await rfRLUndo(); await rfRLUndo();
        assert(rfRLDoc(Hs.id).section.at === 1 && rfRLDoc(Hs.id).section.c === 4.5, 'Ctrl+Z twice');
        anvil.drawing.sectionView(F.id, { axis: 'h', at: 1, type: 'offset', jogs: [{ t: 2.2, at: 2.6 }, { t: 5, at: 3.1 }], label: 'C' }); await rfRLDone();
        var Os = anvil.drawing.doc().views.slice(-1)[0], op = path(Os);
        assert(op.length === 6, 'an offset line of three legs: ' + op.length + ' corners');
        await rfRLDrag(mid(op[2], op[3]), [mid(op[2], op[3])[0], hy - rfRLPx(2)]);
        Os = rfRLDoc(Os.id);
        assert(Os.section.jogs[0].at === 2 && Os.section.at === 1 && Os.section.jogs[1].at === 3.1, 'the middle leg alone, snapped to the hole: ' + JSON.stringify(Os.section));
        op = path(Os);
        await rfRLDrag(mid(op[1], op[2]), [mid(op[1], op[2])[0] - 0.3, mid(op[1], op[2])[1]]);
        Os = rfRLDoc(Os.id);
        assert(rfRLNear(Os.section.jogs[0].t, 2.2 - 0.3 / s, px2) && Os.section.jogs[1].t === 5, 'the first step dragged along the line: ' + JSON.stringify(Os.section.jogs));
        op = path(Os);
        await rfRLDrag(mid(op[4], op[5], 0.4), [mid(op[4], op[5], 0.4)[0], mid(op[4], op[5], 0.4)[1] - 0.15]);
        Os = rfRLDoc(Os.id);
        assert(rfRLNear(Os.section.jogs[1].at, 3.1 - 0.15 / s, px2) && Os.section.jogs[0].at === 2, 'the last leg alone: ' + JSON.stringify(Os.section));
        assert(rfRLW(Os.id).proj.stats.visibleLines > 0, 'the offset section is drawn');
        await rfRLUndo(); await rfRLUndo(); await rfRLUndo();
        assert(rfRLDoc(Os.id).section.jogs[0].at === 2.6 && rfRLDoc(Os.id).section.jogs[0].t === 2.2 && rfRLDoc(Os.id).section.jogs[1].at === 3.1, 'Ctrl+Z three times: ' + JSON.stringify(rfRLDoc(Os.id).section));
        anvil.drawing.sectionView(F.id, { axis: 'h', at: 2, type: 'aligned', c: 3, side: -1, angle: 50, label: 'E' }); await rfRLDone();
        var As = anvil.drawing.doc().views.slice(-1)[0], ap = path(As);
        wF = rfRLW(F.id);
        var Cs = wF.toSheet([3, 2]), tgt = [Cs[0] + 1.4, Cs[1] + 0.5];
        await rfRLDrag(mid(ap[1], ap[2], 0.6), tgt);
        As = rfRLDoc(As.id);
        var want = Math.atan2(0.5, 1.4) * 180 / Math.PI;
        assert(rfRLNear(As.section.angle, want, 1.5) && As.section.at === 2 && As.section.c === 3, 'the second leg turned to the pointer: ' + As.section.angle.toFixed(2) + '° (pointer at ' + want.toFixed(2) + '°)');
        assert(rfRLW(As.id).proj.stats.visibleLines > 0, 'the aligned section is drawn');
        await rfRLUndo();
        assert(rfRLDoc(As.id).section.angle === 50, 'Ctrl+Z: 50° again');
        var n = await rfRLRoundTrip();
        // --- the FeatureManager: a view's row dragged onto another sheet's row
        D.querySelector('#drawing-tabs .dw-add-sheet').click(); await rfRLDone();
        D.querySelector('#drawing-tabs .dw-sheet-tab[data-sheet="0"]').click(); await rfRLDone();
        var iso = anvil.drawing.doc().views.filter(function (v) { return v.orient === 'Isometric'; })[0];
        assert(iso && iso.parent == null, 'the isometric view');
        function treeDrag(fromSel, toSel) {
          var a = D.querySelector(fromSel), b = D.querySelector(toSel);
          assert(a && b, 'tree rows ' + fromSel + ' / ' + toSel);
          var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), A = [ra.left + 30, ra.top + ra.height / 2], B = [rb.left + 30, rb.top + rb.height / 2];
          function ev(type, el, q, buttons) { el.dispatchEvent(new W.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: buttons, clientX: q[0], clientY: q[1] })); }
          ev('mousedown', a, A, 1); ev('mousemove', a, [A[0] + 3, A[1] + 8], 1); ev('mousemove', b, [B[0], B[1] - 2], 1); ev('mousemove', b, B, 1);
          var marked = b.classList.contains('dw-drop');
          ev('mouseup', b, B, 0);
          return marked;
        }
        var marked = treeDrag('#drawing-tree .ti.dw-view[data-view="' + iso.id + '"]', '#drawing-tree .ti.dw-sheet-off[data-sheet-index="1"]'); await rfRLDone();
        assert(marked, 'the sheet row is marked while the view is over it');
        var dc = anvil.drawing.doc();
        assert(!dc.views.some(function (v) { return v.id === iso.id; }) && dc.sheets[1].views.some(function (v) { return v.id === iso.id; }), 'the isometric view is on Sheet2 now: ' + JSON.stringify(dc.sheets.map(function (sh) { return sh && sh.views ? sh.views.map(function (v) { return v.id; }) : null; })));
        assert(dc.sheets[1].views.filter(function (v) { return v.id === iso.id; })[0].x === iso.x, 'at the same place on the paper');
        await rfRLUndo();
        assert(anvil.drawing.doc().views.some(function (v) { return v.id === iso.id; }), 'Ctrl+Z: back on Sheet1');
        // a view made from another goes with its parent only: said, nothing moved
        treeDrag('#drawing-tree .ti.dw-view[data-view="' + Tp.id + '"]', '#drawing-tree .ti.dw-sheet-off[data-sheet-index="1"]'); await rfRLDone();
        assert(anvil.drawing.doc().views.some(function (v) { return v.id === Tp.id; }), 'the Top view (projected from the Front) stays');
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'break line, detail rim / centre, 6 cutting-line pieces dragged and undone; SVG ' + n + ' chars the same after open; tree drag to Sheet2';
      } finally { UI.markClean(); }
    });
    // a free spot of w x h on the sheet (no view, inside the border, above the title block)
    function rfRLFree(w, h) {
      var st = UI.drawing.state, S = st.sheet.size, boxes = st.sheet.views.map(function (x) { return x.box; });
      for (var y = S[1] - 0.8 - h; y > 3; y -= 0.25) for (var x = 0.8; x + w < S[0] - 0.8; x += 0.25) {
        if (boxes.every(function (b) { return x + w < b.x0 - 0.3 || x > b.x1 + 0.3 || y + h < b.y0 - 0.3 || y > b.y1 + 0.3; })) return [x, y];
      }
      throw new Error('no free ' + w + ' x ' + h + ' on the sheet');
    }
    function rfRLSketch(t) { return anvil.drawing.sketch.list().filter(function (e) { return !t || e.t === t; }); }
    function rfRLTreeRow(id) { return D.querySelector('#drawing-tree .ti.dw-view[data-view="' + id + '"]'); }

    step('rfRL c: Update View (a view\'s right-click) works that view out again and Edit ▸ Update All Views every view; Lock View Focus: a line sketched on empty paper belongs to that view and moves with it, Unlock View Focus ends it; Alignment ▸ Align Horizontal by Origin / Align Vertical by Center with a click on the other view, the view follows and slides along the line, Break Alignment; Insert ▸ Drawing View ▸ Predefined, Insert Model fills it; Ctrl+Z; save and open again', async function () {
      var errs0 = errors.length;
      await rfRLOpen();
      try {
        var F = rfRLBy('Front'), Tp = rfRLBy('Top'), R = rfRLBy('Right'), I = anvil.drawing.doc().views.filter(function (v) { return v.orient === 'Isometric'; })[0];
        var mesh = UI.App.mesh, st = UI.drawing.state;
        function kept() { var o = {}; Object.keys(mesh._drawingProj || {}).forEach(function (k) { o[k] = mesh._drawingProj[k]; }); return o; }
        function fresh(a, b) { return Object.keys(b).filter(function (k) { return a[k] !== b[k]; }).length; }
        // --- Update View
        var k0 = kept(), svg0 = anvil.drawing.svg(), u0 = UI.App.undo.length;
        assert(Object.keys(k0).length >= 4, 'four views kept on the mesh: ' + Object.keys(k0).length);
        var rows = await rfRLCtx(rfRLOn(rfRLW(F.id)), 'Update View');
        assert(rows.indexOf('Update View') >= 0, 'in the view\'s menu');
        var k1 = kept();
        assert(st.lastUpdate && st.lastUpdate.view === F.id && st.lastUpdate.dropped === 1 && fresh(k0, k1) === 1 && Object.keys(k1).length === Object.keys(k0).length, 'the Front alone was worked out again: ' + JSON.stringify(st.lastUpdate) + ', ' + fresh(k0, k1) + ' new');
        assert(anvil.drawing.svg() === svg0 && UI.App.undo.length === u0, 'the same sheet, no undo step');
        assert(/updated/.test(statusText()), 'status: ' + statusText());
        await rfRLMenu('Edit', 'Update All Views');
        var k2 = kept();
        assert(fresh(k1, k2) === Object.keys(k2).length && Object.keys(k2).length === Object.keys(k1).length, 'every view worked out again: ' + fresh(k1, k2) + ' of ' + Object.keys(k2).length);
        assert(anvil.drawing.svg() === svg0, 'the same sheet again');
        // Edit ▸ Update View acts on the selected view
        rfRLClick(rfRLOn(rfRLW(R.id))); await rfRLDone();
        await rfRLMenu('Edit', 'Update View');
        assert(st.lastUpdate.view === R.id && fresh(k2, kept()) === 1, 'Edit ▸ Update View: the selected Right view');
        // --- Lock View Focus
        await rfRLCtx(rfRLOn(rfRLW(Tp.id)), 'Lock View Focus');
        assert(anvil.drawing.viewFocus() === Tp.id && anvil.drawing.doc().viewFocus === Tp.id, 'the focus is on the Top view');
        assert(/\(focus\)/.test(rfRLTreeRow(Tp.id).textContent) && D.querySelector('#dw-overlay .dw-view-focus'), 'shown in the FeatureManager and on the sheet');
        var o = rfRLFree(2.2, 0.8), wT = rfRLW(Tp.id);
        assert(o[0] > wT.box.x1 + 0.2 || o[0] + 2.2 < wT.box.x0 - 0.2 || o[1] > wT.box.y1 + 0.2 || o[1] + 0.8 < wT.box.y0 - 0.2, 'the spot is outside the Top view\'s border');
        rfRLRibbon('Sketch', 'Line').click(); await wait(20);
        rfRLClick([o[0] + 0.2, o[1] + 0.3]); rfRLClick([o[0] + 1.9, o[1] + 0.3]); rfRLKey('Escape'); await rfRLDone();
        var L = rfRLSketch('line');
        assert(L.length === 1 && (rfRLDoc(Tp.id).sketch || []).length >= 1, 'the line belongs to the Top view: ' + JSON.stringify(L.map(function (l) { return l.view; })) + ', Top sketch ' + (rfRLDoc(Tp.id).sketch || []).length);
        assert(L[0].view === Tp.id, 'its owner: ' + L[0].view);
        // the Top view dragged up: the line goes with it
        var y0 = L[0].a[1], ty0 = rfRLDoc(Tp.id).y;
        await rfRLDrag(rfRLOn(rfRLW(Tp.id)), [rfRLOn(rfRLW(Tp.id))[0], rfRLOn(rfRLW(Tp.id))[1] + 0.3]);
        var dy = rfRLDoc(Tp.id).y - ty0;
        assert(dy > 0.2 && rfRLNear(rfRLSketch('line')[0].a[1] - y0, dy, 1e-6), 'the view moved ' + dy.toFixed(3) + ', its line ' + (rfRLSketch('line')[0].a[1] - y0).toFixed(3));
        await rfRLUndo();
        var srows = await rfRLCtx(rfRLFree(0.5, 0.5), 'Unlock View Focus');
        assert(anvil.drawing.viewFocus() === null && !D.querySelector('#dw-overlay .dw-view-focus'), 'unlocked from the sheet\'s menu: ' + srows.join(' | '));
        o = rfRLFree(2.2, 0.8);
        rfRLRibbon('Sketch', 'Line').click(); await wait(20);
        rfRLClick([o[0] + 0.2, o[1] + 0.6]); rfRLClick([o[0] + 1.9, o[1] + 0.6]); rfRLKey('Escape'); await rfRLDone();
        L = rfRLSketch('line');
        assert(L.length === 2 && L.filter(function (l) { return l.view === Tp.id; }).length === 1 && L.filter(function (l) { return l.view == null; }).length === 1, 'the next line is the sheet\'s: ' + JSON.stringify(L.map(function (l) { return l.view; })));
        // --- Alignment
        function oy(id) { return rfRLW(id).toSheet([0, 0])[1]; }
        var menu = await rfRLCtx(rfRLOn(rfRLW(I.id)), 'Alignment ▸ Align Horizontal by Origin');
        ['Alignment ▸ Align Horizontal by Origin', 'Alignment ▸ Align Vertical by Origin', 'Alignment ▸ Align Horizontal by Center', 'Alignment ▸ Align Vertical by Center', 'Alignment ▸ Break Alignment', 'Alignment ▸ Default Alignment'].forEach(function (t) { assert(menu.indexOf(t) >= 0, t + ' in the view\'s menu: ' + menu.join(' | ')); });
        assert(st.tool === 'alignview' && /click the view to align/.test(statusText()), 'the command waits for the other view: ' + st.tool + ' / ' + statusText());
        rfRLKey('Escape'); await rfRLDone();
        assert(st.tool == null && !rfRLDoc(I.id).alignTo, 'Esc cancels');
        await rfRLCtx(rfRLOn(rfRLW(I.id)), 'Alignment ▸ Align Horizontal by Origin');
        rfRLClick(rfRLOn(rfRLW(F.id))); await rfRLDone();
        assert(JSON.stringify(rfRLDoc(I.id).alignTo) === JSON.stringify({ view: F.id, dir: 'h', by: 'origin' }) && st.tool == null, 'aligned: ' + JSON.stringify(rfRLDoc(I.id).alignTo));
        assert(rfRLNear(oy(I.id), oy(F.id), 1e-6), 'the two origins are on one horizontal line: ' + oy(I.id) + ' / ' + oy(F.id));
        // the Front dragged up: the isometric follows; the isometric dragged: along the line only
        await rfRLDrag(rfRLOn(rfRLW(F.id)), [rfRLOn(rfRLW(F.id))[0], rfRLOn(rfRLW(F.id))[1] + 0.35]);
        assert(rfRLNear(oy(I.id), oy(F.id), 1e-6), 'it follows the Front');
        var ix0 = rfRLDoc(I.id).x, iy0 = rfRLDoc(I.id).y;
        await rfRLDrag(rfRLOn(rfRLW(I.id)), [rfRLOn(rfRLW(I.id))[0] - 0.5, rfRLOn(rfRLW(I.id))[1] - 0.6]);
        assert(rfRLNear(rfRLDoc(I.id).x, ix0 - 0.5, rfRLPx(2.5)) && rfRLNear(rfRLDoc(I.id).y, iy0, 1e-9), 'dragged, it slides along the line: ' + JSON.stringify([rfRLDoc(I.id).x - ix0, rfRLDoc(I.id).y - iy0]));
        await rfRLCtx(rfRLOn(rfRLW(I.id)), 'Alignment ▸ Align Vertical by Center');
        rfRLClick(rfRLOn(rfRLW(R.id))); await rfRLDone();
        assert(rfRLDoc(I.id).alignTo.dir === 'v' && rfRLDoc(I.id).alignTo.by === 'center' && rfRLNear(rfRLDoc(I.id).x, rfRLDoc(R.id).x, 1e-9), 'above the Right view by their middles: ' + JSON.stringify([rfRLDoc(I.id).x, rfRLDoc(R.id).x]));
        await rfRLUndo();
        assert(rfRLDoc(I.id).alignTo.dir === 'h', 'Ctrl+Z: aligned with the Front again');
        await rfRLCtx(rfRLOn(rfRLW(I.id)), 'Alignment ▸ Break Alignment');
        assert(!rfRLDoc(I.id).alignTo, 'Break Alignment');
        iy0 = rfRLDoc(I.id).y;
        await rfRLDrag(rfRLOn(rfRLW(I.id)), [rfRLOn(rfRLW(I.id))[0], rfRLOn(rfRLW(I.id))[1] + 0.3]);
        assert(rfRLDoc(I.id).y > iy0 + 0.2, 'free again');
        await rfRLUndo(); await rfRLUndo();
        assert(rfRLDoc(I.id).alignTo && rfRLDoc(I.id).alignTo.view === F.id, 'Ctrl+Z twice: aligned with the Front');
        // --- Predefined View
        var nv = anvil.drawing.doc().views.length, pf = rfRLFree(1.4, 1.4), at = [pf[0] + 0.7, pf[1] + 0.7];
        await rfRLMenu('Insert', 'Drawing View ▸ Predefined');
        assert(st.tool === 'predef' && UI.pmTitle() === 'Predefined View', 'the Predefined View PM: ' + st.tool + ' / ' + UI.pmTitle());
        rfRLPMSelect('Bottom');
        rfRLMouse('mousemove', at); await wait(20);
        assert(D.querySelector('#dw-overlay .dw-predef-prev') && /\*Bottom/.test(D.querySelector('#dw-overlay').textContent), 'the box follows the pointer and names the orientation');
        rfRLClick(at); await rfRLDone();
        var P = anvil.drawing.doc().views.slice(-1)[0];
        assert(anvil.drawing.doc().views.length === nv + 1 && P.kind === 'empty' && P.predefined && P.predefined.orient === 'Bottom' && rfRLNear(P.x, at[0], rfRLPx(1.5)) && rfRLNear(P.y, at[1], rfRLPx(1.5)), 'a predefined view where it was clicked: ' + JSON.stringify(P));
        assert(st.tool == null && D.querySelector('#dw-overlay .dw-predef') && /\*Bottom/.test(D.querySelector('#dw-overlay').textContent) && /Predefined \*Bottom/.test(rfRLTreeRow(P.id).textContent), 'shown on the screen and in the FeatureManager');
        assert(anvil.drawing.svg().indexOf('*Bottom') < 0 && !/EMPTY_VIEW/.test(anvil.drawing.dxf({ version: 'R12' }).split('ENTITIES')[1]), 'nothing of it in the SVG or DXF');
        var prow = await rfRLCtx(rfRLOn(rfRLW(P.id)), 'Insert Model');
        assert(prow[0] === 'Insert Model', 'first in its menu');
        P = rfRLDoc(P.id);
        assert(!P.kind && !P.predefined && P.orient === 'Bottom' && rfRLW(P.id).proj.stats.visibleLines >= 4 && rfRLNear(P.x, at[0], rfRLPx(1.5)), 'filled with the model, where it stood: ' + JSON.stringify({ kind: P.kind, orient: P.orient, lines: rfRLW(P.id).proj.stats.visibleLines }));
        assert(!D.querySelector('#dw-overlay .dw-predef'), 'no predefined border left');
        await rfRLUndo();
        assert(rfRLDoc(P.id).predefined && rfRLDoc(P.id).kind === 'empty', 'Ctrl+Z: predefined again');
        await rfRLCtx(rfRLOn(rfRLW(P.id)), 'Insert Model');
        var n = await rfRLRoundTrip();
        var dc = anvil.drawing.doc();
        assert(dc.views.filter(function (v) { return v.id === I.id; })[0].alignTo.view === F.id && dc.views.filter(function (v) { return v.id === P.id; })[0].orient === 'Bottom' && rfRLSketch('line').filter(function (l) { return l.view === Tp.id; }).length === 1, 'kept in the file');
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'Update View / All, focus locked and unlocked, aligned by origin and by center, predefined *Bottom filled; SVG ' + n + ' chars the same after open';
      } finally { UI.markClean(); }
    });
    function rfRLPMCheck(label, on) {
      var r = Array.prototype.filter.call(D.querySelectorAll('#pm label'), function (l) { return l.textContent.trim().indexOf(label) === 0; })[0];
      var cb = r && (r.querySelector('input[type=checkbox]') || (r.parentNode && r.parentNode.querySelector('input[type=checkbox]')));
      assert(cb, 'PM check ' + label);
      if (cb.checked !== on) cb.click();
    }
    // a PM number box by its key (pmField('Depth') finds the Depth reference check first: its label holds the word)
    function rfRLPMNumber(key, val) {
      var inp = D.querySelector('#pm input[data-key="' + key + '"]');
      assert(inp && inp.type !== 'checkbox', 'PM box ' + key);
      inp.value = String(val);
      inp.dispatchEvent(new W.Event('input', { bubbles: true })); inp.dispatchEvent(new W.Event('change', { bubbles: true }));
    }
    function rfRLLayerLines(w) { return UI.drawing.state.sheet.prims.filter(function (p) { return p.layer === w.layer && p.k === 'line'; }); }

    step('rfRL d: Broken-out Section by the mouse: a closed spline clicked round the hole in the Front view (closed on its first point), the depth typed; a rectangle with the depth picked on an edge of the Top view; Remove. Crop View by the mouse: a rectangle sketched in the Right view and a closed outline drawn with the Line tool in the Top view, selected, Crop View; Edit Crop, Remove Crop; the PropertyManager\'s circle by two clicks; Ctrl+Z; save and open again', async function () {
      var errs0 = errors.length;
      await rfRLOpen();
      try {
        var F = rfRLBy('Front'), Tp = rfRLBy('Top'), R = rfRLBy('Right'), st = UI.drawing.state;
        var wF = rfRLW(F.id), n0 = rfRLLayerLines(wF).length, svg0 = anvil.drawing.svg();
        // --- Broken-out Section: spline through four points round the hole, closed on the first
        rfRLRibbon('View Layout', 'Broken-out Section').click(); await wait(30);
        assert(st.tool === 'bko' && UI.pmTitle() === 'Broken-out Section', 'the tool and its PM: ' + st.tool + ' / ' + UI.pmTitle());
        rfRLPMNumber('depth', 0.5);
        var P4 = [[2.3, 1.3], [3.7, 1.3], [3.7, 2.7], [2.3, 2.7]].map(wF.toSheet);
        for (var i = 0; i < 4; i++) { rfRLMouse('mousemove', P4[i]); await wait(10); rfRLClick(P4[i]); await wait(20); }
        assert(st.pending && st.pending.spts.length === 4 && st.pending.view === F.id, 'four points clicked in the Front view: ' + JSON.stringify(st.pending && st.pending.spts.length));
        assert(D.querySelector('#dw-overlay .dw-cut'), 'the profile is previewed');
        rfRLClick(P4[0]); await rfRLDone();
        var bo = rfRLDoc(F.id).brokenOut;
        assert(bo && bo.length === 1 && bo[0].shape === 'spline' && bo[0].pts.length === 4 && bo[0].depth === 0.5, 'a broken-out section, spline profile, depth .5: ' + JSON.stringify(bo));
        assert(st.tool == null && !UI.hasPM(), 'the command ended');
        wF = rfRLW(F.id);
        var hat = rfRLLayerLines(wF).filter(function (p) { return p.style === 'hatch' || p.hatch; }).length, n1 = rfRLLayerLines(wF).length;
        assert(n1 > n0 + 8, 'the cut face is hatched in the Front view: ' + n0 + ' -> ' + n1 + ' lines (' + hat + ' tagged hatch)');
        assert(anvil.drawing.svg() !== svg0 && /\nFRONT\r?\n/.test(anvil.drawing.dxf({ version: 'R12' })), 'in the SVG and DXF');
        // the hole's far half is cut open: its wall shows as visible lines inside the profile
        var svgB = anvil.drawing.svg();
        // --- a rectangle, the depth from an edge of the Top view (Depth reference)
        rfRLRibbon('View Layout', 'Broken-out Section').click(); await wait(30);
        rfRLPMSelect('rect'); rfRLPMCheck('Depth reference', true); await wait(20);
        var A = wF.toSheet([5, 0.8]), B = wF.toSheet([6.5, 1.6]);
        rfRLClick(A); await wait(20); rfRLMouse('mousemove', B); await wait(10); rfRLClick(B); await rfRLDone();
        assert(st.tool === 'bko' && st.pending.stage === 'ref', 'it asks for the depth reference: ' + statusText());
        // the Top view's edge that is the front face itself would cut nothing: refused, the tool waits for another
        var wT = rfRLW(Tp.id), tb = wT.proj.bounds, es = wT.proj.lines.visible.filter(function (l) { return Math.abs(l[1] - l[3]) < 1e-9 && Math.abs(l[2] - l[0]) > 3; }).map(function (l) { return l[1]; }).sort(function (a, b) { return a - b; });
        var vFront = es[0], vBack = es[es.length - 1];   // (Top: v = -Z; the Front view looks at the face z = 1, the Top view's lower edge)
        var frontMid = wT.toSheet([(tb.umin + tb.umax) / 2 + 0.7, vFront]), edgeMid = wT.toSheet([(tb.umin + tb.umax) / 2 + 0.7, vBack]);
        rfRLMouse('mousemove', frontMid); await wait(10); rfRLClick(frontMid); await rfRLDone();
        assert(rfRLDoc(F.id).brokenOut.length === 1 && st.tool === 'bko' && st.pending.stage === 'ref' && /front of the part/.test(statusText()), 'an edge on the front face is refused and the tool waits: ' + statusText());
        rfRLMouse('mousemove', edgeMid); await wait(10); rfRLClick(edgeMid); await rfRLDone();
        bo = rfRLDoc(F.id).brokenOut;
        assert(bo.length === 2 && bo[1].shape === 'rect' && bo[1].depthRef && bo[1].depthRef.view === Tp.id, 'the second one, its depth on the Top view\'s edge: ' + JSON.stringify(bo[1]));
        assert(anvil.drawing.svg() !== svgB, 'drawn');
        await rfRLUndo();
        assert(rfRLDoc(F.id).brokenOut.length === 1, 'Ctrl+Z: one left');
        await rfRLCtx(rfRLOn(rfRLW(F.id)), 'Broken-out Section ▸ Remove');
        assert(!(rfRLDoc(F.id).brokenOut || []).length && anvil.drawing.svg() === svg0, 'Remove: the Front as it was');
        await rfRLUndo();
        assert(rfRLDoc(F.id).brokenOut.length === 1, 'Ctrl+Z: the broken-out section is back');
        // --- Crop View, SolidWorks' way: a closed profile sketched in the view, selected, then Crop View
        var wR = rfRLW(R.id), rb = wR.proj.bounds, c1 = wR.toSheet([rb.umin + 0.2, rb.vmin + 0.9]), c2 = wR.toSheet([rb.umax + 0.3, rb.vmax + 0.3]);
        rfRLRibbon('Sketch', 'Corner Rectangle').click(); await wait(20);
        rfRLClick(c1); rfRLMouse('mousemove', c2); await wait(10); rfRLClick(c2); rfRLKey('Escape'); await rfRLDone();
        var Lr = rfRLSketch('line').filter(function (l) { return l.view === R.id; });
        assert(Lr.length === 4, 'a rectangle of four lines in the Right view: ' + Lr.length);
        // select one side (a click on it), then Crop View
        var side = Lr[0], sm = [(side.a[0] + side.b[0]) / 2, (side.a[1] + side.b[1]) / 2];
        rfRLClick(sm); await rfRLDone();
        assert(st.sel && st.sel.kind === 'sk', 'a side of the rectangle is selected: ' + JSON.stringify(st.sel));
        var u0 = UI.App.undo.length;
        rfRLRibbon('View Layout', 'Crop View').click(); await rfRLDone();
        var cr = rfRLDoc(R.id).crop;
        assert(cr && cr.type === 'rect' && rfRLNear(cr.a[1], rb.vmin + 0.9, rfRLPx(2.5) / wR.scale) && UI.App.undo.length === u0 + 1, 'the Right view is cropped to the rectangle, one undo step: ' + JSON.stringify(cr));
        assert(!rfRLSketch('line').some(function (l) { return l.view === R.id; }), 'its sketch lines became the crop');
        wR = rfRLW(R.id);
        var lo = wR.toSheet([0, cr.a[1]])[1] - 1e-6, out = rfRLLayerLines(wR).filter(function (p) { return p.a[1] < lo || p.b[1] < lo; });
        assert(rfRLLayerLines(wR).length >= 3 && !out.length, 'nothing of the view is drawn below the crop: ' + out.length + ' of ' + rfRLLayerLines(wR).length);
        // Edit Crop gives the outline back, selected; Crop View crops again; Remove Crop
        await rfRLCtx(rfRLOn(rfRLW(R.id)), 'Crop View ▸ Edit Crop');
        assert(!rfRLDoc(R.id).crop && rfRLSketch('line').filter(function (l) { return l.view === R.id; }).length === 4 && st.sel && st.sel.kind === 'sk', 'Edit Crop: the outline is sketch lines again, selected');
        rfRLRibbon('View Layout', 'Crop View').click(); await rfRLDone();
        assert(rfRLDoc(R.id).crop && rfRLDoc(R.id).crop.type === 'rect', 'cropped again');
        await rfRLCtx(rfRLOn(rfRLW(R.id)), 'Crop View ▸ Remove Crop');
        assert(!rfRLDoc(R.id).crop, 'Remove Crop');
        await rfRLUndo();
        assert(rfRLDoc(R.id).crop, 'Ctrl+Z: cropped');
        // --- a closed outline drawn with the Line tool in the Top view (a triangle, closed on its first point)
        wT = rfRLW(Tp.id); tb = wT.proj.bounds;
        var T3 = [[tb.umin + 0.6, tb.vmin - 0.25], [tb.umin + 4.4, tb.vmin - 0.25], [tb.umin + 2.5, tb.vmax + 0.6]].map(wT.toSheet);
        // (its corners lie outside the view's border: Lock View Focus keeps the lines in the Top view)
        await rfRLCtx(rfRLOn(wT), 'Lock View Focus');
        rfRLRibbon('Sketch', 'Line').click(); await wait(20);
        rfRLClick(T3[0]); rfRLClick(T3[1]); rfRLClick(T3[2]); rfRLMouse('mousemove', T3[0]); await wait(10); rfRLClick(T3[0]); rfRLKey('Escape'); await rfRLDone();
        await rfRLCtx(rfRLOn(rfRLW(Tp.id)), 'Unlock View Focus');
        var Lt = rfRLSketch('line').filter(function (l) { return l.view === Tp.id; });
        assert(Lt.length === 3, 'three lines in the Top view: ' + Lt.length);
        var s2 = Lt[1], m2 = [(s2.a[0] + s2.b[0]) / 2, (s2.a[1] + s2.b[1]) / 2];
        rfRLClick(m2); await rfRLDone();
        rfRLRibbon('View Layout', 'Crop View').click(); await rfRLDone();
        var ct = rfRLDoc(Tp.id).crop;
        assert(ct && ct.type === 'poly' && ct.pts.length === 3, 'the Top view cropped to the triangle: ' + JSON.stringify(ct));
        wT = rfRLW(Tp.id);
        var tri = ct.pts.map(wT.toSheet), cross = function (a, b, p) { return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); };
        var sgn = cross(tri[0], tri[1], tri[2]) > 0 ? 1 : -1, eps = rfRLPx(0.5);
        var outside = rfRLLayerLines(wT).filter(function (p) { return [p.a, p.b].some(function (q) { return [0, 1, 2].some(function (j) { return sgn * cross(tri[j], tri[(j + 1) % 3], q) < -eps * Math.hypot(tri[(j + 1) % 3][0] - tri[j][0], tri[(j + 1) % 3][1] - tri[j][1]); }); }); });
        assert(rfRLLayerLines(wT).length >= 2 && !outside.length, 'every line of the Top view lies inside the triangle: ' + outside.length + ' outside of ' + rfRLLayerLines(wT).length);
        // --- the PropertyManager's way: Circle, OK, centre and a point on it, in the Front view
        st.sel = null;
        rfRLClick(rfRLFree(0.4, 0.4)); await rfRLDone();
        rfRLRibbon('View Layout', 'Crop View').click(); await wait(30);
        assert(UI.pmTitle() === 'Crop View', 'with nothing selected Crop View asks for its profile: ' + UI.pmTitle());
        rfRLPMSelect('circle'); rfRLOK(); await wait(20);
        assert(st.tool === 'crop', 'the crop tool');
        wF = rfRLW(F.id);
        var cc = wF.toSheet([3, 2]), ce = wF.toSheet([4.5, 2]);
        rfRLClick(cc); await wait(20); rfRLMouse('mousemove', ce); await wait(10);
        assert(D.querySelector('#dw-overlay .dw-crop'), 'the circle is previewed');
        rfRLClick(ce); await rfRLDone();
        var cf = rfRLDoc(F.id).crop;
        assert(cf && cf.type === 'circle' && rfRLNear(cf.r, 1.5, rfRLPx(2.5) / wF.scale) && rfRLNear(cf.c[0], 3, rfRLPx(2.5) / wF.scale), 'the Front cropped to a circle of R 1.5 on the hole: ' + JSON.stringify(cf));
        var n = await rfRLRoundTrip();
        assert(rfRLDoc(F.id).crop.type === 'circle' && rfRLDoc(Tp.id).crop.type === 'poly' && rfRLDoc(R.id).crop.type === 'rect' && rfRLDoc(F.id).brokenOut.length === 1, 'kept in the file');
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'broken-out by spline + typed depth and by rectangle + depth reference; crops by sketched rectangle, drawn triangle and the PM\'s circle; SVG ' + n + ' chars the same after open';
      } finally { UI.markClean(); }
    });
    // pick an entry of the Smart Dimension flyout's ▾ list (Annotation tab)
    function rfRLFly(label) {
      rfRLTab('Annotation');
      var c = Array.prototype.filter.call(D.querySelectorAll('#ribbon-buttons button'), function (x) { return (x.getAttribute('aria-label') || '') === 'Smart Dimension options'; })[0];
      assert(c, 'the Smart Dimension flyout ▾');
      c.dispatchEvent(new W.MouseEvent('mousedown', { bubbles: true, cancelable: true })); c.click();
      var row = rfRLRows().filter(function (r) { var t = rfRLRowText(r), i = t.indexOf(label); return i >= 0 && i + label.length === t.length && !/[A-Za-z] $/.test(t.slice(0, i)); })[0];   // (a row's text starts with its icon's characters)
      assert(row, 'flyout entry ' + label + ' in: ' + rfRLRows().map(rfRLRowText).join(' | '));
      row.click();
      if (UI.closeMenus) UI.closeMenus();
    }
    function rfRLOrd(viewId, dir) { return (rfRLDoc(viewId).dims || []).filter(function (d) { return d.kind === 'ordinate' && d.dir === dir; })[0]; }
    function rfRLVals(d) { return (d.values || []).map(function (x) { return Math.round(x * 1e6) / 1e6; }); }

    step('rfRL e: ordinate dimensions take any edge or vertex of the view after the zero: a slanted edge clicked near an end is that vertex, an edge along the direction too, a hole or a slot\'s end arc its centre and with Shift its silhouette; a value already there is refused; the DXF and the file round trip', async function () {
      var errs0 = errors.length;
      await rfRLOpen('p.sketch("Front", 1).slot(4.5, 1.2, 5.5, 1.2, 0.4).cut("through", { reverse: true });\n');
      try {
        var F = rfRLBy('Front'), st = UI.drawing.state, wF = rfRLW(F.id), ts = wF.toSheet;
        assert(wF.proj.arcs.visible.length >= 2 && wF.proj.circles.visible.length === 1, 'a hole and a slot in the Front view: ' + wF.proj.arcs.visible.length + ' arcs');
        function rim(c, r, deg) { var a = deg * Math.PI / 180; return ts([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
        async function pick(p, extra) { rfRLMouse('mousemove', p, extra); await wait(15); rfRLClick(p, extra); await rfRLDone(); }
        rfRLFly('Horizontal Ordinate Dimension'); await wait(20);
        assert(st.tool === 'ordinate' && st.pending.fixed === 'h', 'Horizontal Ordinate Dimension is on');
        var u0 = UI.App.undo.length;
        await pick(ts([1, 2.9]));                               // the zero: the left edge
        await pick(ts([6.12, 3.38]));                           // the chamfer near its upper end: the vertex (6, 3.5)
        var d = rfRLOrd(F.id, 'h');
        assert(d && d.refs.length === 1 && d.refs[0].kind === 'pt' && d.refs[0].of && rfRLNear(d.refs[0].p[0], 6) && rfRLNear(d.refs[0].p[1], 3.5) && rfRLNear(d.values[0], 5), 'the slanted edge near its top is the vertex (6, 3.5), 5.000: ' + JSON.stringify(d && d.refs));
        await pick(ts([6.88, 2.62]));                           // the chamfer near its lower end: the vertex (7, 2.5)
        await pick(rim([3, 2], 0.25, 60));                      // the hole: its centre
        await pick(rim([3, 2], 0.25, 40), { shiftKey: true });  // Shift: its right silhouette
        await pick(rim([3, 2], 0.25, 150), { shiftKey: true }); // Shift on the left: the left one
        await pick(rim([5.5, 1.2], 0.2, 40), { shiftKey: true }); // Shift on the slot's right end arc: its silhouette
        await pick(rim([5.5, 1.2], 0.2, 0));                    // the same arc with a plain click, even on its tangent point: its centre
        await pick(rim([4.5, 1.2], 0.2, 150), { shiftKey: true }); // Shift on the left end arc
        d = rfRLOrd(F.id, 'h');
        assert(JSON.stringify(rfRLVals(d)) === '[5,6,2,2.25,1.75,4.7,4.5,3.3]', 'values: ' + JSON.stringify(rfRLVals(d)));
        assert(d.refs.map(function (r) { return r.kind + (r.of ? '/of' : '') + (r.sil ? '/sil' + r.sil[0] : ''); }).join() === 'pt/of,pt/of,dia,dia/sil1,dia/sil-1,dia/sil1,dia,dia/sil-1', 'what each pick measures to: ' + JSON.stringify(d.refs.map(function (r) { return [r.kind, !!r.of, r.sil || null]; })));
        // the bottom edge runs along the direction: clicked near its right end it is the vertex (7, .5), whose 6.000 is there already
        await pick(ts([6.8, 0.5]));
        assert(rfRLOrd(F.id, 'h').refs.length === 8 && /dimensioned already/.test(statusText()), 'a value that is there already is refused: ' + statusText());
        // near its left end it is the base's own 0: refused the same way
        rfRLOK(); await rfRLDone();
        assert(st.tool == null && UI.App.undo.length >= u0 + 1, 'ended');
        var sd = st.sheet.dims.filter(function (x) { return x.view === F.id && x.kind === 'ordinate'; })[0], ix = st.sheet.dims.indexOf(sd);
        assert(!sd.dangling && !d.refs.some(function (r) { return r.dangling; }) && anvil.drawing.svg().indexOf('#a07c00') < 0, 'attached, not in the dangling colour (arc picks too): ' + JSON.stringify(rfRLOrd(F.id, 'h').refs));
        var texts = st.sheet.prims.filter(function (p) { return p.k === 'text' && p.dimIx === ix; }), lines = st.sheet.prims.filter(function (p) { return p.k === 'line' && p.dimIx === ix; });
        assert(texts.map(function (t) { return t.text; }).sort().join() === '0,1.750,2.000,2.250,3.300,4.500,4.700,5.000,6.000', 'on the sheet: ' + texts.map(function (t) { return t.text; }).join(' '));
        var boxes = texts.map(W.Drawing.textRect), clash = 0;
        boxes.forEach(function (a, i) { boxes.forEach(function (b, j) { if (j > i && a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9) clash++; }); });
        assert(clash === 0, 'no value on another: ' + clash);
        // values nearer than a text height and a half on paper jog apart (kernel rfRL pins that at 1:2); here they may not need to
        var th = texts[0].h, feat = [0, 1.75, 2, 2.25, 3.3, 4.5, 4.7, 5, 6].map(function (x) { return x * wF.scale; }), tight = feat.some(function (x, i) { return i && x - feat[i - 1] < th * 1.4 - 1e-9; });
        assert(lines.some(function (l) { return Math.abs(l.a[0] - l.b[0]) > 1e-6 && Math.abs(l.a[1] - l.b[1]) > 1e-6; }) === tight, 'extension lines jog exactly when two values would overlap (' + (tight ? 'they would' : 'none would') + ' at this scale)');
        // each extension line starts on its feature: the vertex, the tangent points
        [[6, 3.5], [7, 2.5], [3.25, 2], [2.75, 2], [5.7, 1.2], [4.3, 1.2]].forEach(function (m) {
          var q = ts(m);
          assert(lines.some(function (l) { return rfRLNear(l.a[0], q[0], 1e-6) && l.a[1] >= q[1] - 1e-9 && l.a[1] < q[1] + 0.25; }), 'an extension line from ' + JSON.stringify(m));
        });
        var dxf = anvil.drawing.dxf({ version: 'R12' });
        ['1.750', '2.250', '3.300', '4.700', '5.000', '6.000'].forEach(function (s) { assert(new RegExp('\\n' + s.replace('.', '\\.') + '\\r?\\n').test(dxf), s + ' in the DXF'); });
        // a vertical set from the menu: the bottom edge, the chamfer's top vertex, the hole's top with Shift
        await rfRLMenu('Tools', 'Dimensions ▸ Vertical Ordinate Dimension');
        assert(st.tool === 'ordinate' && st.pending.fixed === 'v', 'Vertical Ordinate Dimension is on');
        await pick(ts([2, 0.5]));
        await pick(ts([6.12, 3.38]));
        await pick(rim([3, 2], 0.25, 80), { shiftKey: true });
        await pick(ts([7, 1.9]));                               // the right edge runs along this direction: its nearer end, the vertex (7, 2.5)
        rfRLOK(); await rfRLDone();
        var dv = rfRLOrd(F.id, 'v');
        assert(dv && JSON.stringify(rfRLVals(dv)) === '[3,1.75,2]' && dv.refs[1].sil && dv.refs[1].sil[1] === 1 && dv.refs[2].kind === 'pt', 'vertical: ' + JSON.stringify(dv && [rfRLVals(dv), dv.refs.map(function (r) { return r.kind; })]));
        await rfRLUndo();
        var n = await rfRLRoundTrip();
        assert(JSON.stringify(rfRLVals(rfRLOrd(F.id, 'h'))) === '[5,6,2,2.25,1.75,4.7,4.5,3.3]', 'kept in the file');
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'horizontal 5 / 6 / 2 / 2.25 / 1.75 / 4.7 / 4.5 / 3.3 from vertices, centres and silhouettes; vertical 3 / 1.75 / 2; SVG ' + n + ' chars the same after open';
      } finally { UI.markClean(); UI.ribbonFlyFace('dwDim', 0); }
    });
    // --- what the review found
    step('rfRL f: a turned sketch text is picked where it is drawn (90°, 30° on two lines, in a block inserted at 45°, a $PRP link by what it shows): a click on it selects it and the rectangle surrounds it, empty paper beside its start point selects nothing', async function () {
      var errs0 = errors.length;
      await rfRLOpen();
      try {
        var st = UI.drawing.state, sk = anvil.drawing.sketch, box = rfRLFree(2.4, 2.4), at = [box[0] + 0.9, box[1] + 0.9], done = [];
        // the paper box round every drawn run of these lines
        function drawn(lines) {
          var b = null;
          Array.prototype.forEach.call(rfRLSvg().querySelectorAll('g[data-layer="SKETCH"] text'), function (x) {
            if (lines.indexOf(x.textContent) < 0) return;
            var r = rfRLDrawnBox(x);
            b = b ? { x0: Math.min(b.x0, r.x0), y0: Math.min(b.y0, r.y0), x1: Math.max(b.x1, r.x1), y1: Math.max(b.y1, r.y1) } : r;
          });
          assert(b, 'drawn: ' + lines.join(' / '));
          return b;
        }
        async function check(name, id, lines, deg, h) {
          st.sel = null; await rfRLDone();
          var a = deg * Math.PI / 180, t = [Math.cos(a), Math.sin(a)], n = [-t[1], t[0]], w = lines[0].length * h * 0.72 * 0.78;
          var on = [at[0] + t[0] * w * 0.85 + n[0] * h * 0.3, at[1] + t[1] * w * 0.85 + n[1] * h * 0.3];
          rfRLClick(on); await rfRLDone();
          assert(st.sel && st.sel.kind === 'sk' && (st.sel.id === id || (st.sel.ids || []).indexOf(id) >= 0), name + ': a click near the end of the drawn text selects it: ' + JSON.stringify(st.sel));
          var rc = D.querySelector('#dw-overlay rect.dw-dbox.sel') || D.querySelector('#dw-overlay rect.dw-hot.dw-sk');
          assert(rc, name + ': its rectangle shows');
          var R = rfRLDrawnBox(rc), d = drawn(lines), L = Math.max(d.x1 - d.x0, d.y1 - d.y0), tol = 0.13 * L + 0.6 * h;
          assert(rfRLNear(R.x0, d.x0, tol) && rfRLNear(R.x1, d.x1, tol) && rfRLNear(R.y0, d.y0, tol) && rfRLNear(R.y1, d.y1, tol), name + ': the rectangle ' + JSON.stringify(R) + ' surrounds the drawn text ' + JSON.stringify(d));
          // where the box was before: along the paper from the start point
          rfRLKey('Escape'); st.sel = null; await rfRLDone();
          rfRLClick([at[0] + w * 0.8, at[1] + h * 0.3]); await rfRLDone();
          assert(!(st.sel && st.sel.kind === 'sk'), name + ': empty paper right of its start point selects nothing: ' + JSON.stringify(st.sel));
          done.push(name);
        }
        var a = sk.add({ t: 'text', p: at.slice(), text: 'TURNED NOTE', h: 0.2, rot: 90 }); await rfRLDone();
        await check('90°', a.id, ['TURNED NOTE'], 90, 0.2);
        await rfRLUndo();
        var b = sk.add({ t: 'text', p: at.slice(), text: 'BREAK EDGES\nBOTH SIDES', h: 0.16, rot: 30 }); await rfRLDone();
        await check('30° on two lines', b.id, ['BREAK EDGES', 'BOTH SIDES'], 30, 0.16);
        await rfRLUndo();
        var m = sk.add({ t: 'text', p: at.slice(), text: 'STAMPED PART', h: 0.18 }); await rfRLDone();
        sk.makeBlock([m.id], { name: 'RL STAMP', base: at.slice() }); await rfRLDone();
        rfRLSketch('block').forEach(function (x) { sk.remove(x.id); }); await rfRLDone();
        var c = sk.insertBlock('RL STAMP', at.slice(), null, { rot: 45 }); await rfRLDone();
        await check('a block at 45°', c.id, ['STAMPED PART'], 45, 0.18);
        await rfRLUndo();
        var u = sk.add({ t: 'text', p: at.slice(), text: '$PRP:"SW-Sheet Size"', h: 0.2, rot: 90 }); await rfRLDone();
        var shown = st.sheet.prims.filter(function (p) { return p.k === 'text' && p.sk === u.id; })[0].text;
        assert(shown && shown.indexOf('$PRP') < 0, 'the link shows its value: ' + shown);
        await check('a linked text', u.id, [shown], 90, 0.2);
        rfRLClick([at[0] - 0.07, at[1] + 1.2]); await rfRLDone();
        assert(!(st.sel && st.sel.kind === 'sk'), 'past the end of what a linked text shows nothing is picked: ' + JSON.stringify(st.sel));
        await rfRLUndo();
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return done.join(', ');
      } finally { UI.markClean(); }
    });
    step('rfRL g: a break line dragged past either end of the part stops at the end, the view keeps a piece there; on a parent turned by Rotate View the detail circle (rim, centre) and the cutting line drag too', async function () {
      var errs0 = errors.length;
      await rfRLOpen();
      try {
        var F = rfRLBy('Front'), wF = rfRLW(F.id), s = wF.scale, px3 = rfRLPx(4.5) / s;
        anvil.drawing.breakView(F.id, { dir: 'vertical', a: 4, b: 5.5 }); await rfRLDone();
        wF = rfRLW(F.id);
        var band = wF.breaks.vertical[0], ym = (wF.box.y0 + wF.box.y1) / 2 + 0.31;
        await rfRLDrag([band.ohi, ym], [band.ohi + 2.5, ym]);
        var bk = rfRLDoc(F.id).breaks[0];
        assert(bk.a === 4 && bk.b < 7 && bk.b > 7 - px3, 'held at the right end of the part (7): ' + JSON.stringify(bk));
        wF = rfRLW(F.id);
        assert(wF.breaks.vertical[0].ohi < wF.box.x1, 'the line is on the view: ' + wF.breaks.vertical[0].ohi + ' / ' + wF.box.x1);
        await rfRLUndo();
        wF = rfRLW(F.id); band = wF.breaks.vertical[0];
        await rfRLDrag([band.olo, ym], [band.olo - 3.5, ym]);
        bk = rfRLDoc(F.id).breaks[0];
        assert(bk.b === 5.5 && bk.a > 1 && bk.a < 1 + px3, 'held at the left end (1): ' + JSON.stringify(bk));
        await rfRLUndo();
        assert(rfRLDoc(F.id).breaks[0].a === 4 && rfRLDoc(F.id).breaks[0].b === 5.5, 'Ctrl+Z');
        await rfRLCtx(rfRLOn(rfRLW(F.id)), 'Un-Break View');
        // --- a turned parent
        anvil.drawing.rotateView(F.id, 90); await rfRLDone();
        wF = rfRLW(F.id); s = wF.scale;
        var hole = wF.proj.circles.visible[0].c, px2 = rfRLPx(2.5) / s, dc0 = [hole[0], hole[1] + 2];
        anvil.drawing.detailView(F.id, { c: dc0, r: 0.5, label: 'A' }); await rfRLDone();
        var Dv = anvil.drawing.doc().views.slice(-1)[0], c0, rr, ang = 200 * Math.PI / 180;
        wF = rfRLW(F.id); c0 = wF.toSheet(dc0); rr = 0.5 * s;
        await rfRLDrag([c0[0] + rr * Math.cos(ang), c0[1] + rr * Math.sin(ang)], [c0[0] + 1.6 * rr * Math.cos(ang), c0[1] + 1.6 * rr * Math.sin(ang)]);
        assert(rfRLNear(rfRLDoc(Dv.id).detail.r, 0.8, px2 * 1.5), 'the rim on a turned view: ' + JSON.stringify(rfRLDoc(Dv.id).detail));
        assert(D.querySelector('#dw-overlay .dw-vhandle-centre'), 'its centre point shows');
        await rfRLDrag(c0, wF.toSheet(hole));
        Dv = rfRLDoc(Dv.id);
        assert(rfRLNear(Dv.detail.c[0], hole[0], px2) && rfRLNear(Dv.detail.c[1], hole[1], px2) && rfRLW(Dv.id).proj.circles.visible.length === 1, 'its centre dragged onto the hole: the detail shows the hole: ' + JSON.stringify(Dv.detail));
        await rfRLUndo(); await rfRLUndo();
        assert(rfRLNear(rfRLDoc(Dv.id).detail.c[1], dc0[1]) && rfRLDoc(Dv.id).detail.r === 0.5, 'Ctrl+Z twice');
        anvil.drawing.sectionView(F.id, { axis: 'h', at: hole[1] + 1.1, label: 'B' }); await rfRLDone();
        var Sv = anvil.drawing.doc().views.slice(-1)[0], x1 = rfRLW(F.id).box.x1 + 0.1;
        await rfRLDrag([x1, rfRLW(F.id).toSheet([0, Sv.section.at])[1]], [x1, rfRLW(F.id).toSheet(hole)[1] + rfRLPx(3)]);
        assert(rfRLNear(rfRLDoc(Sv.id).section.at, hole[1], 1e-9), 'the cutting line on a turned view snaps to the hole: ' + JSON.stringify(rfRLDoc(Sv.id).section) + ' hole ' + hole[1]);
        await rfRLUndo();
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'held at 7 and at 1; detail rim / centre and the cutting line on a view turned 90°';
      } finally { UI.markClean(); }
    });
    step('rfRL h: an ordinate member picked on a slot\'s end arc (centre, and Shift for the silhouette) follows that end when the slot is lengthened by more than a quarter of the view; a linked sketch text with an empty line is picked on every line drawn, in a block too', async function () {
      var errs0 = errors.length;
      await rfRLOpen('p.sketch("Front", 1).slot(2, 1.2, 3, 1.2, 0.4).cut("through", { reverse: true });\n');
      try {
        var F = rfRLBy('Front'), st = UI.drawing.state, ts = rfRLW(F.id).toSheet, ix = st.index;
        async function pick(p, extra) { rfRLMouse('mousemove', p, extra); await wait(15); rfRLClick(p, extra); await rfRLDone(); }
        function rim(deg) { var a = deg * Math.PI / 180; return ts([3 + 0.2 * Math.cos(a), 1.2 + 0.2 * Math.sin(a)]); }
        rfRLFly('Horizontal Ordinate Dimension'); await wait(20);
        await pick(ts([1, 2.9])); await pick(rim(40)); await pick(rim(20), { shiftKey: true });
        rfRLOK(); await rfRLDone();
        var d = rfRLOrd(F.id, 'h');
        assert(d && !d.dangling && JSON.stringify(rfRLVals(d)) === '[2,2.2]', 'as picked: ' + JSON.stringify(d && rfRLVals(d)));
        var m = JSON.parse(JSON.stringify(anvil.model())), n = 0;
        (function walk(o) { if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { if (k === 'x2' && o[k] === 3 && o.y2 === 1.2) { o[k] = 6; n++; } else walk(o[k]); }); })(m.features);
        assert(n === 1, 'the slot in the part: ' + n);
        UI.markClean(); anvil.drawing.close(); await idle(); await anvil.load(JSON.stringify(m)); await idle(); anvil.drawing.open(ix); await rfRLDone(); UI.drawing.fit(); await wait(20);
        d = st.sheet.dims.filter(function (x) { return x.kind === 'ordinate'; })[0];
        assert(!d.dangling && JSON.stringify(rfRLVals(d)) === '[5,5.2]', 'the slot 2 to 6 now: ' + JSON.stringify(rfRLVals(d)) + (d.dangling ? ' dangling' : ' attached'));
        assert(/\n5\.200\r?\n/.test(anvil.drawing.dxf({ version: 'R12' })), 'in the DXF');
        await rfRLRoundTrip();
        // --- the linked text
        var sk = anvil.drawing.sketch, box = rfRLFree(2.4, 2.4), at = [box[0] + 0.7, box[1] + 1.2], done = 0;
        async function clickText(txt, name) {
          var el = Array.prototype.filter.call(rfRLSvg().querySelectorAll('g[data-layer="SKETCH"] text'), function (x) { return x.textContent === txt; })[0];
          assert(el, name + ': drawn ' + txt);
          var b = rfRLDrawnBox(el);
          st.sel = null; await rfRLDone(); rfRLClick([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]); await rfRLDone();
          assert(st.sel && st.sel.kind === 'sk', name + ': a click on ' + txt + ' selects it: ' + JSON.stringify(st.sel));
          rfRLKey('Escape'); st.sel = null; done++;
        }
        var cases = [['$PRP:"SW-Sheet Size"\n\nTHIRD LINE LONG', 0], ['$PRP:"SW-Sheet Size"\n\n\nFOURTH LINE', 90], ['\n$PRP:"SW-Sheet Size"\n\nTHIRD LINE LONG', 0]];
        for (var i = 0; i < cases.length; i++) {
          var t = sk.add({ t: 'text', p: at.slice(), text: cases[i][0], h: 0.12, rot: cases[i][1] }); await rfRLDone();
          await clickText(cases[i][0].split('\n').pop(), 'text ' + i);
          sk.remove(t.id); await rfRLDone();
        }
        // in a block: the text's box ends at its own last line, the next text of the block keeps its own
        var t1 = sk.add({ t: 'text', p: at.slice(), text: cases[0][0], h: 0.12 }), t2 = sk.add({ t: 'text', p: [at[0], at[1] + 0.5], text: 'SECOND TEXT MUCH LONGER', h: 0.12 }); await rfRLDone();
        sk.makeBlock([t1.id, t2.id], { name: 'RL BLANK', base: at.slice() }); await rfRLDone();
        rfRLSketch('block').forEach(function (x) { sk.remove(x.id); }); await rfRLDone();
        sk.insertBlock('RL BLANK', at.slice(), null, { rot: 30 }); await rfRLDone();
        await clickText('THIRD LINE LONG', 'in a block'); await clickText('SECOND TEXT MUCH LONGER', 'in a block');
        assert(errors.length === errs0, 'console errors: ' + errors.slice(errs0).join(' | '));
        return 'slot end 2 / 2.2 -> 5 / 5.2; ' + done + ' texts picked';
      } finally { UI.markClean(); UI.ribbonFlyFace('dwDim', 0); }
    });
  })();
