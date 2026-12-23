  // --- rfRM (2026-12-23, lane bendcut; kernel side tests/kernel/rfRM.js) ---
  // A hole across the bend of a Sketched Bend, a sketched Jog and a mitred flange, with OpenCascade's solid: the flat laid
  // from its mesh has the hole Anvil's own solid gives (a straight cut and a Normal Cut), and the uncut parts say nothing
  // (OpenCascade's mitred ends are true curves where Anvil's are chords: no sliver of an end may read as a cut).
  // Not here: a Normal Cut on a flange placed Bend Outside, which OpenCascade's build refuses ("cut removed every body"),
  // mitred or not, before this lane too.
  var rmP = 'p.units("mm");p.sheet(2,3,0.44);p.sketch("Top").rect(0,-80,80,80).end().baseFlange();', rmE = '[[40,2,0],[80,2,40]]';
  var rmCases = [
    ['a 60 degree Sketched Bend', rmP + 'p.sketch("Top",2).line(40,0,40,-80).sketchedBend(60,{fixed:[10,2,40]});', 41, 40],
    ['a Jog', rmP + 'p.sketch("Top",2).line(40,0,40,-80).jog(16,{angle:60,fixed:[10,2,40]});', 41, 40],
    ['two 60 degree flanges mitred', rmP + 'p.flange(18,' + rmE + ',{angle:60,position:"inside",miter:true});', 40, 2.5],
    ['two 120 degree flanges mitred', rmP + 'p.flange(18,' + rmE + ',{angle:120,position:"inside",miter:true});', 40, 5],
    ['a Miter Flange of two lines', rmP + 'p.sketch("Right",0).line(0,2,0,18).line(0,18,-14,18).end().miterFlange(' + rmE + ',{position:"inside"});', 40, 2.5]
  ];
  for (var rmC of rmCases) {
    var rmName = 'rfRM: OpenCascade\'s build of ' + rmC[0] + ': uncut it says nothing; a hole across the bend is in the flat as from Anvil\'s own solid';
    try {
      var tRm = performance.now(), whyRm = [], gotRm = [];
      for (var rmCut of ['', '{both:true}', '{both:true,normalCut:true}']) {
        var mRm = K.newModel('rfRM');
        K.runScript(mRm, rmC[1] + (rmCut ? 'p.sketch("Top",2).circle(' + rmC[2] + ',' + -rmC[3] + ',1.5).end().cut("through",' + rmCut + ');' : ''));
        var bRm = K.rebuild(mRm), meRm = K.meshFromBody(bRm.body), rRm = await occt(mRm, { noCache: true });
        if (Object.keys(bRm.errors).length) whyRm.push('rebuild: ' + JSON.stringify(bRm.errors));
        if (!rRm.ok) { whyRm.push('OpenCascade: ' + JSON.stringify(rRm.status)); continue; }
        var oRm = OcctKernel.toBuild(rRm, bRm, meRm, null, CSG, K), flRm = [K.flatPattern(mRm, bRm, meRm), K.flatPattern(mRm, oRm, K.meshFromBody(oRm.body))];
        var saRm = flRm.map(function (f) { return f.warnings.length; }), arRm = flRm.map(function (f) { return f.loops.reduce(function (s, l) { return s + K.signedArea(l); }, 0); });
        if (!rmCut) { var a0Rm = arRm; if (saRm[1]) whyRm.push('uncut: ' + flRm[1].warnings.join(' | ')); if (flRm[1].loops.length !== 1) whyRm.push('uncut: ' + flRm[1].loops.length + ' loops'); continue; }
        var goRm = arRm.map(function (a, i) { return a0Rm[i] - a; });
        gotRm.push(goRm[1].toFixed(3) + ' mm2');
        if (flRm[0].loops.length !== flRm[1].loops.length) whyRm.push(rmCut + ': ' + flRm[1].loops.length + ' loops, Anvil ' + flRm[0].loops.length);
        if (!(goRm[0] > 4 && Math.abs(goRm[1] - goRm[0]) < 0.02 * goRm[0])) whyRm.push(rmCut + ': the flat loses ' + goRm[1] + ' mm2, Anvil ' + goRm[0]);
        if (saRm[0] !== saRm[1]) whyRm.push(rmCut + ': says ' + flRm[1].warnings.join(' | ') + ', Anvil ' + flRm[0].warnings.join(' | '));
      }
      row(whyRm.length ? 'bad' : 'ok', rmName, whyRm.join('\n') || gotRm.join(', '), performance.now() - tRm);
      counts[whyRm.length ? 'fail' : 'pass']++;
    } catch (e) { row('bad', rmName, e.message); counts.fail++; }
  }
