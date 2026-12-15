  // --- rfRG (2026-12-15, head; a customer's 39-component STEP assembly froze the window for 27 s after it was read) ---
  // An assembly takes each part's edges, true curves and smooth normals from the part (found once) when the part's
  // faces line up one to one with its faces in the assembly mesh. Kernel.meshFromBody takes its plane tolerances from
  // the size of the body it meshes, so a part with facets nearly in one plane (an imported free-form face) groups them
  // differently in the larger assembly; 30 of that file's 39 components did not line up and the whole 604 000
  // triangle assembly went through the full search. placedPart (ui-assembly.js) files the part's edges and normals
  // under the faces the assembly makes of it. Here: an imported 10 mm box with a ridge 5e-7 high across its top (7
  // faces alone, 6 in an assembly 160 mm long), twice in an assembly: no search over the assembly mesh, the edges and
  // normals drawn are the full search's.
  (function () {
    function rfRGridgeStl(h) {
      var T = [], t = function (a, b, c) { T.push([a, b, c]); }, z = 10, m = 10 + h;
      t([0, 0, 0], [10, 10, 0], [10, 0, 0]); t([0, 0, 0], [0, 10, 0], [10, 10, 0]);
      t([0, 0, z], [5, 0, m], [5, 10, m]); t([0, 0, z], [5, 10, m], [0, 10, z]);
      t([5, 0, m], [10, 0, z], [10, 10, z]); t([5, 0, m], [10, 10, z], [5, 10, m]);
      t([5, 0, m], [0, 0, z], [0, 0, 0]); t([5, 0, m], [0, 0, 0], [10, 0, 0]); t([5, 0, m], [10, 0, 0], [10, 0, z]);
      t([5, 10, m], [0, 10, 0], [0, 10, z]); t([5, 10, m], [10, 10, 0], [0, 10, 0]); t([5, 10, m], [10, 10, z], [10, 10, 0]);
      t([0, 0, 0], [0, 0, z], [0, 10, z]); t([0, 0, 0], [0, 10, z], [0, 10, 0]);
      t([10, 0, 0], [10, 10, z], [10, 0, z]); t([10, 0, 0], [10, 10, 0], [10, 10, z]);
      return 'solid ridge\n' + T.map(function (q) { return 'facet normal 0 0 0\nouter loop\n' + q.map(function (p) { return 'vertex ' + p.join(' '); }).join('\n') + '\nendloop\nendfacet'; }).join('\n') + '\nendsolid ridge\n';
    }
    step('rfRG: a part whose faces group differently inside an assembly (7 faces alone, 6 placed) still gives the assembly its own edges and smooth normals: no search over the assembly mesh, the result is the full search\'s', async function () {
      var X = W.Exchange, res = X.importFile('ridge.stl', rfRGridgeStl(5e-7), { units: 'mm' }), part = X.newPartFromImport(res);
      part.name = 'Ridge';
      var alone = K.meshFromBody(K.rebuild(JSON.parse(JSON.stringify(part))).body);
      assert(alone.faces.length === 7, 'the part alone has ' + alone.faces.length + ' faces');
      var src = JSON.stringify({ model: part });
      await anvil.run('a.name("RidgePair").units("mm");\nvar p1 = a.insert(' + src + ', { fixed: true });\nvar p2 = a.insert(' + src + ', { position: [150, 3, 7] });\n');
      await idle();
      var A = UI.App, be = K.bodyEdges, an = K.analyticNormals, whole = 0;
      K.bodyEdges = function (m) { if (m === A.mesh) whole++; return be.apply(this, arguments); };
      K.analyticNormals = function (m) { if (m === A.mesh) whole++; return an.apply(this, arguments); };
      try { UI.rebuild({ noSave: true }); await idle(); } finally { K.bodyEdges = be; K.analyticNormals = an; }
      var m = A.mesh, st = UI.placedPartStats ? UI.placedPartStats() : null;
      assert(m.faces.length === 12, 'the assembly mesh has ' + m.faces.length + ' faces (6 per box)');
      assert(whole === 0, 'edges or normals were searched over the whole assembly mesh ' + whole + ' times');
      assert(st && st.parts === 2 && st.placed === 2, 'both components take their part\'s record where they are placed: ' + JSON.stringify(st));
      // the edges drawn are the full search's: the same ends and faces
      var key = function (e) { var a = e.ka < e.kb ? e.ka + '|' + e.kb : e.kb + '|' + e.ka; return a + ' f' + e.faces.slice().sort(function (x, y) { return x - y; }).join(','); };
      var mine = A.edges.map(key).sort(), full = K.bodyEdges(m).map(key).sort();
      assert(mine.length === 28 && full.length === 28, 'edges ' + mine.length + ' / ' + full.length + ' (14 per box: the ridge splits the top edge of the front and of the back)');
      assert(mine.join(';') === full.join(';'), 'the placed edges are not the full search\'s');
      // ... and so are the smooth normals
      var got = m.smoothNormals, keep = UI.asmNormals, ref;
      UI.asmNormals = null; m.smoothNormals = null;
      try { ref = UI.analyticNormals(m); } finally { UI.asmNormals = keep; m.smoothNormals = got; }
      var d = 0;
      for (var i = 0; i < ref.length; i++) d = Math.max(d, Math.abs(ref[i] - got[i]));
      assert(got.length === ref.length && d < 1e-5, 'normals differ by ' + d);
      return '2 components, 12 faces, 28 edges, normals within ' + d.toExponential(1);
    });
  })();
