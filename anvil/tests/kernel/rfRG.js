  // --- rfRG (2026-12-15, head; a customer's 39-component STEP assembly froze the window for 27 s after it was read) ---
  // (1) Kernel.analyticNormals walked every pair of faces at a vertex through a Map: one vertex of an imported thread
  //     flank touches 2 466 faces (3 million pairs), 6 s on that part alone. The pairs are walked face by face now,
  //     nothing kept per pair, corners welded and sums kept in typed tables: the same numbers (compared bit for bit on
  //     63 meshes when it was written), a fifth of the time. Here: a spindle of two faceted cones, 720 faces at each tip.
  // (2) Kernel.meshFromBody(body, { diag }) takes its plane tolerances from the given size, and Kernel.bodyDiag gives a
  //     body's: a part of an assembly meshed alone groups its facets as the assembly mesh does (ui-assembly.js
  //     placedPart, smoke rfRG). Here: an imported box with a ridge 5e-7 high across its top is 7 faces at its own
  //     size and 6 at an assembly's.
  (function () {
    group('rfRG: smooth normals at a vertex many faces share; meshFromBody at a given size');
    function rfRGspindle(N, r, h) {
      var polys = [], V = function (p) { return new CSG.Vertex(new CSG.Vector(p[0], p[1], p[2])); };
      for (var i = 0; i < N; i++) {
        var a0 = 2 * Math.PI * i / N, a1 = 2 * Math.PI * (i + 1) / N, A = [r * Math.cos(a0), 0, r * Math.sin(a0)], B = [r * Math.cos(a1), 0, r * Math.sin(a1)];
        polys.push(new CSG.Polygon([V([0, h, 0]), V(B), V(A)], 1)); polys.push(new CSG.Polygon([V([0, -h, 0]), V(A), V(B)], 1));
      }
      return CSG.fromPolygons(polys);
    }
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

    test('rfRG: a spindle of two faceted cones (720 faces at each tip, no surface records): every corner on the rim takes the cone\'s own normal there, the tips stay within 8 degrees of their facets', function () {
      var N = 720, r = 10, h = 2, mesh = K.meshFromBody(rfRGspindle(N, r, h));
      assert(mesh.faces.length === 2 * N && mesh.triCount === 2 * N, 'one face per facet: ' + mesh.faces.length);
      var nn = K.analyticNormals(mesh), P = mesh.positions64, ring = 0, tip = 0, flat = 0;
      for (var t = 0; t < mesh.triCount; t++) for (var k = 0; k < 3; k++) {
        var o = t * 9 + k * 3, n = [nn[o], nn[o + 1], nn[o + 2]], s = mesh.normals[t * 9 + 1] > 0 ? 1 : -1;
        near(Math.hypot(n[0], n[1], n[2]), 1, 1e-6, 'a unit normal');
        if (Math.abs(P[o + 1]) < 1e-9) {
          var a = Math.atan2(P[o + 2], P[o]), e = [h * Math.cos(a), s * r, h * Math.sin(a)], l = Math.hypot(e[0], e[1], e[2]);
          ring = Math.max(ring, Math.acos(Math.min(1, (n[0] * e[0] + n[1] * e[1] + n[2] * e[2]) / l)) * 180 / Math.PI);
          if (n[0] === mesh.normals[o] && n[1] === mesh.normals[o + 1] && n[2] === mesh.normals[o + 2]) flat++;
        } else tip = Math.max(tip, Math.acos(Math.min(1, n[0] * mesh.normals[o] + n[1] * mesh.normals[o + 1] + n[2] * mesh.normals[o + 2])) * 180 / Math.PI);
      }
      assert(ring < 0.01, 'rim corners off the cone\'s normal by ' + ring.toFixed(4) + ' deg');
      assert(flat === 0, flat + ' rim corners kept their facet\'s flat normal');
      assert(tip < 8, 'tip corners ' + tip.toFixed(2) + ' deg off their facets');
      return 'rim ' + ring.toExponential(1) + ' deg, tips ' + tip.toFixed(2) + ' deg';
    });

    test('rfRG: meshFromBody(body, { diag }) groups facets by the given size: an imported 10 mm box with a ridge 5e-7 high across its top is 7 faces alone and 6 at an assembly\'s size; Kernel.bodyDiag is the box diagonal', function () {
      if (typeof Exchange === 'undefined') fail('exchange.js is not loaded');
      var res = Exchange.importFile('ridge.stl', rfRGridgeStl(5e-7), { units: 'mm' }), model = Exchange.newPartFromImport(res), b = K.rebuild(model);
      noErrors({ errors: b.errors });
      near(K.bodyDiag(b.body.polygons), Math.sqrt(300), 1e-6, 'bodyDiag');
      var own = K.meshFromBody(b.body), big = K.meshFromBody(b.body, { diag: 200 }), same = K.meshFromBody(b.body, { diag: K.bodyDiag(b.body.polygons) });
      assert(own.faces.length === 7, 'alone: ' + own.faces.length + ' faces');
      assert(big.faces.length === 6, 'at diag 200: ' + big.faces.length + ' faces');
      assert(same.faces.length === 7 && same.triCount === own.triCount, 'its own diag given: as without');
      assert(big.triCount === own.triCount, 'the same triangles');
      return own.faces.length + ' / ' + big.faces.length + ' faces';
    });
  })();
