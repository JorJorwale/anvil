/* NHP 5000 simulator: screen, playback, tool / offset / fixture tables, collision check. */
(async function () {
  'use strict';
  const T = THREE, IN = 25.4;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtT = s => { s = Math.max(0, s); const m = Math.floor(s / 60); return m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };

  const M = new NHP.Machine($('gl'));
  const S = { files: [], setup: [], ctl: null, res: null, tools: {}, userOffsets: {}, time: 0, playing: false, speed: 1, idx: -1,
    fixtures: [[], []], manual: false, shownFile: -1, lineIndex: [], toolShown: null, sets: null, ignore: new Set(), hits: [], checking: false };
  window.SIM = { M, S };

  // ------------------------------------------------------------------ start-up
  let def;
  try { def = await M.load('machine/', t => { $('loading').textContent = t; }); }
  catch (e) { $('loading').textContent = 'Could not load the machine data: ' + e.message + '  (the machine data is not in this copy of Anvil: run anvil\\simulator\\get-data.ps1)'; return; }
  $('loading').hidden = true; $('loading').style.display = 'none';
  const REF = def.ref, XT = REF.tableCentre[0], ZP = REF.palletTop;
  // which way B+ turns the table is not in the manual text: the ISO direction (clockwise seen from above) is assumed
  // until confirmed at the machine; the View tab has the switch
  if (localStorage.getItem('nhp5000.bsign')) def.b.sign = +localStorage.getItem('nhp5000.bsign');
  let BSIGN = def.b.sign;
  const LAYER_NAMES = { machine: 'Machine (bed, column, head, table)', covers: 'Way covers', apc: 'Pallet changer + set-up station', atc: 'Tool changer',
    magazine: 'Tool magazine', enclosure: 'Panelling: enclosure, doors, pallet wall, operator panel', coolant: 'Coolant tank, chip conveyor', cabinet: 'Electrical cabinet',
    utilities: 'Oil cooler, hydraulics, air', foundation: 'Foundation' };
  // the outer panelling is off unless asked for: it only stands between the viewer and the machine
  const DEFAULT_LAYER = { enclosure: 'hide', foundation: 'hide' };
  for (const l of def.layers) M.setLayer(l, DEFAULT_LAYER[l] || 'show');

  const VIEWS = { iso: [[2300, 0, 1300], 8200, -2.25, 0.42], door: [[1950, 0, 1380], 3300, -1.9, 0.22], top: [[2000, 0, 1200], 5200, -Math.PI / 2, 1.5],
    side: [[2100, 0, 1400], 4200, -Math.PI / 2, 0.06], spindle: [[1700, 0, 1400], 3000, Math.PI, 0.18] };
  function setView(v) {
    if (v === 'fit') { M.fit(); return; }
    if (v === 'tool') { const p = tipWorld(); M.orbit.goTo([p.x, p.y, p.z], 1100, M.orbit.az, M.orbit.el); return; }
    const a = VIEWS[v]; M.orbit.goTo(a[0], a[1], a[2], a[3], S.started ? 350 : 0);
  }
  setView('iso'); S.started = true;
  M.orbit.setOrtho(localStorage.getItem('nhp5000.persp') !== '1');
  document.querySelectorAll('#viewBtns button').forEach(b => { b.onclick = () => setView(b.dataset.view); b.textContent = b.dataset.view === 'spindle' ? 'Front' : b.textContent; });

  // ------------------------------------------------------------------ tools
  const NUM_DRILL = [0, .228, .221, .213, .209, .2055, .204, .201, .199, .196, .1935, .191, .189, .185, .182, .18, .177, .173, .1695, .166, .161, .159, .157, .154, .152, .1495, .147, .144, .1405, .136, .1285, .12, .116, .113, .111, .11, .1065, .104, .1015, .0995, .098, .096, .0935, .089, .086, .082, .081, .0785, .076, .073, .07, .067, .0635, .0595, .055, .052, .0465, .043, .042, .041, .04];
  const LET_DRILL = { A: .234, B: .238, C: .242, D: .246, E: .25, F: .257, G: .261, H: .266, I: .272, J: .277, K: .281, L: .29, M: .295, N: .302, O: .316, P: .323, Q: .332, R: .339, S: .348, T: .358, U: .368, V: .377, W: .386, X: .397, Y: .404, Z: .413 };
  /** Cutter diameter in mm from a tool description as the shop writes it, or null. */
  function diaFromText(s) {
    s = ' ' + s.toUpperCase() + ' ';
    let m;
    if ((m = /\bM(\d+(?:\.\d+)?)\s*X\s*[\d.]+/.exec(s))) return parseFloat(m[1]);                   // M5 X 0.8 tap
    if ((m = /(\d+(?:\.\d+)?)\s*MM\b/.exec(s)) && !/\d\/\d+\s*MM/.test(s)) return parseFloat(m[1]);
    if ((m = /(\d+)[-\s]+(\d+)\/(\d+)/.exec(s)) && !/-\d+\s*(TAP|FORM)/.test(s) && +m[3] > +m[2]) return (+m[1] + m[2] / m[3]) * IN;   // 1-1/4
    if ((m = /(\d+)\/(\d+)\s*-\s*\d+/.exec(s))) return (m[1] / m[2]) * IN;                           // 1/4-20 tap
    if ((m = /(?:NO\.?|#)\s*(\d+)\s*-\s*\d+/.exec(s))) return (0.06 + 0.013 * m[1]) * IN;           // #10-32 tap
    if ((m = /(\d+)\/(\d+)/.exec(s))) return (m[1] / m[2]) * IN;
    if ((m = /(?:NO\.?|#)\s*(\d+)\s+(?:\w+\s+)?DRILL/.exec(s)) && NUM_DRILL[+m[1]]) return NUM_DRILL[+m[1]] * IN;
    if ((m = /LETTER\s+([A-Z])\b/.exec(s)) || (m = /\s([A-Z])\s+DRILL/.exec(s))) return LET_DRILL[m[1]] * IN;
    if ((m = /(\d*\.\d+|\d+(?:\.\d+)?)\s*(?:"|INCH|IN\b)/.exec(s))) return parseFloat(m[1]) * IN;
    if ((m = /\s(\d*\.\d+)\s/.exec(s))) return parseFloat(m[1]) * IN;
    return null;
  }
  function defaultTool(t, desc) {
    const d = diaFromText(desc || '');
    const dia = d || 12.7, face = /FACE|SHELL/.test((desc || '').toUpperCase()) || dia > 38;
    const drill = /DRILL|TAP|REAM|SPOT/.test((desc || '').toUpperCase());
    return { desc: desc || '', dia, diaAssumed: !d, length: face ? 100 : Math.max(115, 75 + (drill ? 6 : 3.5) * dia), lenAssumed: true,
      holderDia: face ? Math.min(dia * 0.5, 60) : Math.min(50, Math.max(28, dia + 16)), holderLength: face ? 55 : 75 };
  }
  function collectTools() {
    // header lists:  ( T10 1/2 FLAT ENDMILL )   or the generic post's  ( T1 | 2.0 FACE MILL | H1 | ... )
    const found = {};
    for (const f of S.files) for (const line of f.text.split(/\r?\n/)) {
      const m = /\(\s*T(\d+)\s*\|?\s*([^)|]*?)\s*(?:\|[^)]*)?\)/i.exec(line);
      if (m && m[2] && !/^M0?6/i.test(m[2])) { const t = +m[1]; if (!found[t]) found[t] = m[2].trim(); }
    }
    const saved = JSON.parse(localStorage.getItem(toolKey()) || '{}');
    S.dExtra = saved._dExtra || {};
    const tools = {};
    const all = new Set(Object.keys(found).map(Number));
    if (S.res) for (const t of S.res.toolsUsed.keys()) all.add(t);
    for (const t of all) { tools[t] = Object.assign(defaultTool(t, found[t]), saved[t] || {}); if (found[t]) tools[t].desc = found[t]; }
    for (const t in S.fromControl || {}) if (tools[t]) { tools[t].length = S.fromControl[t]; tools[t].lenAssumed = false; }
    S.tools = tools;
  }
  const toolKey = () => 'nhp5000.tools.' + (S.files.map(f => f.name).sort().join('|') || 'none');
  function saveTools() {
    const out = {};
    for (const t in S.tools) { const x = S.tools[t]; out[t] = { dia: x.dia, diaAssumed: x.diaAssumed, length: x.length, lenAssumed: x.lenAssumed, holderDia: x.holderDia, holderLength: x.holderLength, dSet: x.dSet }; }
    out._dExtra = S.dExtra;
    localStorage.setItem(toolKey(), JSON.stringify(out));
  }
  // cutter comp: what the D registers hold.  Wear comp (the shop's Mastercam programs): the path is already at the tool
  // centre and D holds only the wear, 0 unless typed.  Control comp (hand-written to the part outline): D = tool radius.
  S.compMode = localStorage.getItem('nhp5000.comp') || 'wear';
  S.dExtra = {};
  $('compMode').value = S.compMode;
  $('compMode').onchange = () => { S.compMode = $('compMode').value; localStorage.setItem('nhp5000.comp', S.compMode); const t = S.res ? S.time : 0; run(); if (S.res && t > 0) setTime(Math.min(t, S.res.time)); };
  const dOf = t => { const x = S.tools[t]; return x.dSet != null ? x.dSet : S.compMode === 'control' ? x.dia / 2 : 0; };
  function renderTools() {
    const ts = Object.keys(S.tools).map(Number).sort((a, b) => a - b);
    if (!ts.length) { $('toolTable').innerHTML = '<p class="hint">No tools yet - open a program.</p>'; $('dExtra').innerHTML = ''; return; }
    let h = '<table class="grid"><tr><th>T</th><th>Tool</th><th>Ø in</th><th>Gauge length in</th><th>Holder Ø</th><th>Holder len</th><th title="D register for G41 / G42 (radius). Wear comp: the wear, normally 0. Control comp: the tool radius">D in</th></tr>';
    for (const t of ts) {
      const x = S.tools[t], used = S.res && S.res.toolsUsed.has(t);
      const inp = (k, a) => `<input data-t="${t}" data-k="${k}" class="${a ? 'assumed' : ''}" value="${(x[k] / IN).toFixed(k === 'dia' ? 4 : 3)}">`;
      const dv = dOf(t), dUsed = S.res && S.res.dUsed && S.res.dUsed.has(t);
      h += `<tr style="${used ? '' : 'opacity:.5'}"><td>T${t}</td><td class="desc" title="${esc(x.desc)}">${esc(x.desc || '—')}</td><td>${inp('dia', x.diaAssumed)}</td><td>${inp('length', x.lenAssumed)}</td><td>${inp('holderDia')}</td><td>${inp('holderLength')}</td>` +
        `<td><input data-t="${t}" data-k="dSet" style="${dUsed ? '' : 'opacity:.6'}" title="${dUsed ? 'used by G41 / G42' : 'not used by G41 / G42 in this job'}${x.dSet != null ? ' - typed (clear the box to go back to the default)' : ''}" value="${(dv / IN).toFixed(4)}"></td></tr>`;
    }
    $('toolTable').innerHTML = h + '</table>';
    $('toolTable').querySelectorAll('input').forEach(i => i.onchange = () => {
      const x = S.tools[i.dataset.t], v = parseFloat(i.value);
      if (i.dataset.k === 'dSet') { x.dSet = i.value.trim() === '' || !isFinite(v) ? undefined : v * IN; saveTools(); run(); return; }
      if (!(v > 0)) { renderTools(); return; }
      x[i.dataset.k] = v * IN; if (i.dataset.k === 'dia') x.diaAssumed = false; if (i.dataset.k === 'length') x.lenAssumed = false;
      saveTools(); S.toolShown = null; run();
    });
    // D numbers that are not a tool number (the shop's wear registers D61-D68 for sized holes)
    const extra = S.res && S.res.dUsed ? [...S.res.dUsed.entries()].filter(([d]) => !S.tools[d]).sort((a, b) => a[0] - b[0]) : [];
    $('dExtra').innerHTML = extra.length ? '<p class="hint">Other D registers the program uses (wear, radius in inches):</p><div class="row">' +
      extra.map(([d, t]) => `<label title="called with T${t} in the spindle">D${d} <input data-d="${d}" style="width:5.5em" value="${((S.dExtra[d] || 0) / IN).toFixed(4)}"></label>`).join(' ') + '</div>' : '';
    $('dExtra').querySelectorAll('input').forEach(i => i.onchange = () => { const v = parseFloat(i.value); S.dExtra[i.dataset.d] = isFinite(v) ? v * IN : 0; saveTools(); run(); });
  }

  // ------------------------------------------------------------------ files
  $('btnOpen').onclick = () => $('fileInput').click();
  $('fileInput').onchange = async e => { await addFiles(e.target.files, false); e.target.value = ''; };
  $('btnLoadOffs').onclick = () => $('offsInput').click();
  $('offsInput').onchange = async e => { await addFiles(e.target.files, true); e.target.value = ''; };
  const readText = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(f, 'latin1'); });
  const isOffsetData = text => { const c = text.replace(/\([^)]*\)/g, '').toUpperCase(); const g10 = (c.match(/G10/g) || []).length; return g10 > 5 && !/[XYZ][-\d.]+[^\n]*F[\d.]/.test(c.replace(/G10[^\n]*/g, '')); };
  async function addFiles(list, asSetup) {
    for (const f of list) {
      const text = await readText(f), setup = asSetup || isOffsetData(text);
      const arr = setup ? S.setup : S.files, i = arr.findIndex(x => x.name === f.name);
      if (i >= 0) arr[i] = { name: f.name, text }; else arr.push({ name: f.name, text });
    }
    window.SIM.loadTexts();
  }
  /** files: [{name, text}] - also used by tests. */
  window.SIM.loadTexts = function (files, setup) {
    if (files) S.files = files; if (setup) S.setup = setup;
    S.fromControl = null; S.userMain = null;
    S.ctl = new Fanuc.Control(def, {});
    const progs = S.ctl.load(S.files);
    // main = a program nobody calls; prefer one that changes pallets or ends with M30
    const called = new Set();
    for (const f of S.files) for (const m of f.text.toUpperCase().replace(/\([^)]*\)/g, '').matchAll(/M98\s*P0*(\d+)/g)) called.add(+m[1] % 10000);
    const cands = progs.filter(p => !called.has(p.o));
    const score = p => { const t = p.lines.map(l => l.code).join('\n'); return (/M98/.test(t) ? 4 : 0) + (/M60/.test(t) ? 2 : 0) + (/M30|M0?2\b/.test(t) ? 1 : 0); };
    cands.sort((a, b) => score(b) - score(a));
    $('mainSel').innerHTML = progs.map((p, i) => `<option value="${i}">O${String(p.o == null ? 0 : p.o).padStart(4, '0')} ${esc(p.title || p.fileName)}</option>`).join('');
    if (cands.length) $('mainSel').value = progs.indexOf(cands[0]);
    S.shownFile = -1;
    run();
  };
  fetch('samples/index.json').then(r => r.ok ? r.json() : null).then(s => {
    if (!s) return; $('btnSample').hidden = false; $('btnSample').title = 'Load the sample job: ' + s.name;
    $('btnSample').onclick = async () => {
      const files = []; for (const n of s.files) files.push({ name: n, text: new TextDecoder('latin1').decode(await (await fetch(s.folder + encodeURIComponent(n))).arrayBuffer()) });
      window.SIM.loadTexts(files, []);
      if (s.realSetups && !S.fixtures[0].length && !S.fixtures[1].length) {
        // real fixture plates read out of the job's Mastercam files, on the made-up tombstone core (no risers)
        const names = [], hints = []; for (const u of s.realSetups) { const r = await loadFaceSetup(u); if (r) { names.push(r.report.join('; ')); hints.push(...(r.stock || [])); } }
        $('status').textContent = 'Sample job loaded with the real tombstone and fixtures from the Mastercam files - ' + names.join(', ') + ' (Fixtures tab).';
        // no stock yet (a first run, or another origin's saved blocks): suggest it from the cuts, then the real sizes
        (async () => { if (!S.stocks.length && hints.length) { for (let i = 0; i < 600 && S.opsBusy; i++) await new Promise(r => setTimeout(r, 250)); if (!S.stocks.length) await $('stockSuggest').onclick(); } return applyStockHints(hints); })().then(d => { if (d.length) { $('stockReport').innerHTML = 'Stock from the real set-up:<br>' + d.map(esc).join('<br>'); console.log('[stock] ' + d.join(' | ')); } });
      } else if (s.setup && !S.fixtures[0].length && !S.fixtures[1].length) {
        const set = await loadSetup(s.setup, [0, 1]);
        $('status').textContent = 'Sample job loaded with the ' + set.name + ' on both pallets (Fixtures tab).';
      }
    };
  }).catch(() => {});
  $('mainSel').onchange = run; $('unitSel').onchange = run; $('optStop').onchange = run; $('btnRun').onclick = run;

  // ------------------------------------------------------------------ run the interpreter
  function run() {
    if (!S.files.length) return;
    stopPlay();
    const mk = (tools, dRegs) => {
      const c = new Fanuc.Control(def, { inch: $('unitSel').value === 'inch', optionalStop: $('optStop').checked, tools, dRegs, workOffsets: S.userOffsets });
      c.load(S.files); return c;
    };
    const setupProgs = S.setup.length ? Fanuc.splitPrograms(S.setup) : [];
    const t0 = performance.now();
    // pass 1: which tools does the program use, and which lengths came punched from the control (set-up files)
    const c0 = mk({}); S.res = c0.run(c0.programs[+$('mainSel').value], setupProgs);
    S.fromControl = null;
    if (setupProgs.length) { const c1 = mk({}); c1.run({ o: -1, lines: [], file: -1 }, setupProgs); S.fromControl = {}; for (const h in c1.H) if (c1.H[h] > 0) S.fromControl[h] = c1.H[h]; }
    collectTools();
    // pass 2: the real run, with the tool table
    const tools = {}; for (const t in S.tools) tools[t] = { length: S.tools[t].length, dia: S.tools[t].dia, d: dOf(t) };
    S.ctl = mk(tools, S.dExtra);
    S.res = S.ctl.run(S.ctl.programs[+$('mainSel').value], setupProgs);
    S.hits = []; S.checked = false;
    const guessed = [...S.res.toolsUsed.keys()].filter(t => S.tools[t] && S.tools[t].lenAssumed);
    if (guessed.length) S.res.messages.unshift({ sev: 'warn', code: 'TOOL LENGTHS', move: 0, file: -1, li: null,
      text: `Gauge length is assumed for ${guessed.length} of ${S.res.toolsUsed.size} tools (T${guessed.join(', T')}). Travel and collision results are only as good as these: type the real H values in the Tools tab or load TOOLOFST.TXT from the control.` });
    const n41 = S.compMode === 'control' ? S.res.messages.filter(m => m.code === 'PS0041').length : 0;
    if (n41) S.res.messages.unshift({ sev: 'warn', code: 'CUTTER COMP', move: 0, file: -1, li: null,
      text: `${n41} PS0041 alarm${n41 === 1 ? '' : 's'} with Control comp: this program looks like it is already at the tool centre (posted for wear comp). Switch Cutter comp to Wear comp.` });
    // stock: keep the blocks (tool data may have changed, so cut again from raw); a job opened before gets its saved blocks
    if (S.stocks.length) setStocks(S.stocks.map(defOf));
    else { try { const saved = JSON.parse(localStorage.getItem(stockKey()) || '[]'); if (saved.length) setStocks(saved); else renderStocks(); } catch (e) { renderStocks(); } }
    $('stockReport').textContent = '';
    indexMoves(); buildTrace(); renderTools(); renderOffsets(); renderMessages();
    const r = S.res;
    $('status').textContent = `${r.moves.length.toLocaleString()} moves, ${fmtT(r.time)} cycle time, read in ${Math.round(performance.now() - t0)} ms`;
    $('progName').textContent = r.main ? `O${String(r.main.o || 0).padStart(4, '0')} ${r.main.title || ''}` : '';
    S.shownFile = -1; S.toolShown = null; S.toolRev = (S.toolRev || 0) + 1;
    setTime(0);
  }
  function indexMoves() {
    S.lineIndex = S.files.map(() => new Map());
    S.res.moves.forEach((m, i) => { if (m.file >= 0) { const mp = S.lineIndex[m.file]; if (!mp.has(m.li)) mp.set(m.li, i); } });
    S.marks = S.files.map(() => new Map());
    for (const m of S.res.messages) if (m.file != null && m.file >= 0 && m.li != null) { const mp = S.marks[m.file]; if (m.sev === 'alarm' || !mp.has(m.li)) mp.set(m.li, m.sev === 'alarm' ? 'al' : m.sev === 'warn' ? 'wn' : ''); }
  }

  // ------------------------------------------------------------------ geometry helpers: program / machine -> table frame
  const hLen = h => (h && S.res.H[h]) || 0;
  /** tool tip, in the frame of the pallet (the scene's table-centred coordinates), from a machine position */
  function tipOnTable(m, h, out) {
    const sx = (m[2] - hLen(h)) + REF.gaugeToCentreAtZ0, sy = m[0] - REF.tableCentreMachineX, sz = m[1] + REF.spindleAbovePalletAtY0;
    const a = -BSIGN * m[3] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    out[0] = XT + c * sx - s * sy; out[1] = s * sx + c * sy; out[2] = ZP + sz; return out;
  }
  function tipWorld() { const L = M.tool ? M.tool.length : 0; const v = new T.Vector3(REF.gauge[0] - L, 0, REF.gauge[2]); M.nodes.Y.updateWorldMatrix(true, false); return v.applyMatrix4(M.nodes.Y.matrixWorld); }

  // ---- tool path on the part.  Drawn as the part sees it (it turns with the table), which is what a CAM backplot shows.
  // Three kinds of move:
  //   F  cutting feed                                  blue
  //   R  rapid near the part (clearance moves)          yellow dashes
  //   T  travel: to / from home and the tool change position, and table indexing.  Seen from the part these are long
  //      sweeps far outside the machine (the table is what moves), so they are NOT drawn unless asked for; a retract
  //      or approach along the tool axis is shown as a short stub at the part end.
  const STUB = 50;                                    // mm of a tool-axis approach / retract that is still drawn
  function buildTrace() {
    for (const p of M.payload) for (const o of p.children.slice()) if (o.userData.trace) { p.remove(o); o.geometry.dispose(); }
    const acc = [0, 1].map(() => ({ F: [], R: [], T: [], opF: [], opR: [] }));
    const a = [0, 0, 0], b = [0, 0, 0], mm = [0, 0, 0, 0], zHome = REF.home[2] - 1;
    let op = 0; const mark = () => acc.forEach(s => { s.opF[op] = s.F.length / 3; s.opR[op] = s.R.length / 3; });
    mark();
    const seg = (dst, from, to, h) => {
      const n = Math.max(1, Math.ceil(Math.abs(to[3] - from[3]) / 4));
      tipOnTable(from, h, a);
      for (let i = 1; i <= n; i++) {
        const f = i / n; for (let k = 0; k < 4; k++) mm[k] = from[k] + (to[k] - from[k]) * f;
        tipOnTable(mm, h, b); dst.push(a[0], a[1], a[2], b[0], b[1], b[2]); a[0] = b[0]; a[1] = b[1]; a[2] = b[2];
      }
    };
    for (const mv of S.res.moves) {
      if (mv.k === 'TC') { op++; mark(); }
      mv.op = op;
      if ((mv.k !== 'R' && mv.k !== 'F') || !mv.a) continue;
      const s = acc[(mv.pal || 1) - 1];
      if (mv.k === 'F') { seg(s.F, mv.a, mv.m, mv.h); continue; }
      const travel = mv.ref || Math.abs(mv.m[3] - mv.a[3]) > 1e-6 || mv.a[2] >= zHome || mv.m[2] >= zHome;
      if (!travel) { seg(s.R, mv.a, mv.m, mv.h); continue; }
      seg(s.T, mv.a, mv.m, mv.h);
      // straight along the tool axis: keep the last / first bit at the part so the approach direction can be seen
      const dz = mv.m[2] - mv.a[2];
      if (Math.abs(mv.m[0] - mv.a[0]) < 1e-6 && Math.abs(mv.m[1] - mv.a[1]) < 1e-6 && Math.abs(mv.m[3] - mv.a[3]) < 1e-6 && Math.abs(dz) > 1e-6) {
        const near = dz < 0 ? mv.m : mv.a, far = near.slice(); far[2] = near[2] + Math.min(STUB, Math.abs(dz));
        seg(s.R, near, far, mv.h);
      }
    }
    op++; mark();
    S.traceOps = op;
    const line = (arr, mat, kind, pi) => {
      if (!arr.length) return null;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(arr), 3));
      const l = new T.LineSegments(g, mat); if (mat.isLineDashedMaterial) l.computeLineDistances();
      l.userData.trace = kind; l.frustumCulled = false; l.raycast = () => {}; M.payload[pi].add(l); return l;
    };
    S.trace = acc.map((s, pi) => ({ opF: s.opF, opR: s.opR,
      F: line(s.F, new T.LineBasicMaterial({ color: 0x35c8ff }), 'F', pi),
      R: line(s.R, new T.LineDashedMaterial({ color: 0xffc933, dashSize: 5, gapSize: 4 }), 'R', pi),
      T: line(s.T, new T.LineDashedMaterial({ color: 0xff8a3d, dashSize: 14, gapSize: 10, transparent: true, opacity: 0.55 }), 'T', pi),
      dim: line(s.F, new T.LineBasicMaterial({ color: 0x35c8ff, transparent: true, opacity: 0.16 }), 'dim', pi) }));
    S.traceOp = -1; showTrace();
  }
  /** mode: tool = the tool in the spindle bright, the rest of the cuts faint;  all = whole program;
   *        travel = whole program with the moves to home / tool change / indexing;  off */
  function showTrace() {
    if (!S.trace) return;
    const mode = $('pathMode').value, op = S.cur ? S.cur.op : 0;
    S.trace.forEach(t => {
      const range = (l, starts) => { if (!l) return; if (mode === 'tool') l.geometry.setDrawRange(starts[op], starts[op + 1] - starts[op]); else l.geometry.setDrawRange(0, Infinity); };
      if (t.F) { t.F.visible = mode !== 'off'; range(t.F, t.opF); }
      if (t.R) { t.R.visible = mode !== 'off'; range(t.R, t.opR); }
      if (t.T) t.T.visible = mode === 'travel';
      if (t.dim) t.dim.visible = mode === 'tool';
    });
    S.traceOp = op; $('legend').hidden = mode === 'off'; $('legT').hidden = mode !== 'travel';
    M.dirty = true;
  }
  $('pathMode').value = localStorage.getItem('nhp5000.path') || 'tool';
  $('pathMode').onchange = () => { localStorage.setItem('nhp5000.path', $('pathMode').value); showTrace(); };
  $('showGrid').onchange = () => { M.grid.visible = $('showGrid').checked; M.dirty = true; };
  $('persp').checked = localStorage.getItem('nhp5000.persp') === '1';
  $('persp').onchange = () => { M.orbit.setOrtho(!$('persp').checked); localStorage.setItem('nhp5000.persp', $('persp').checked ? '1' : '0'); };
  $('followTool').onchange = () => { S.followOn = false; if ($('followTool').checked) { const p = tipWorld(); M.orbit.goTo([p.x, p.y, p.z], Math.min(M.orbit.dist, 1600), M.orbit.az, M.orbit.el); } };
  $('showEdges').checked = localStorage.getItem('nhp5000.edges') !== '0'; M.setEdges($('showEdges').checked);
  $('showEdges').onchange = () => { M.setEdges($('showEdges').checked); localStorage.setItem('nhp5000.edges', $('showEdges').checked ? '1' : '0'); };
  $('bDir').checked = BSIGN < 0;
  $('bDir').onchange = () => {
    BSIGN = def.b.sign = $('bDir').checked ? -1 : 1; localStorage.setItem('nhp5000.bsign', BSIGN);
    if (S.res) { buildTrace(); setTime(S.time); } else M.setAxes({});
    const all = S.fixtures[0].concat(S.fixtures[1]);
    all.forEach(m => { if (m.userData.face) placeFaceBox(m); }); if (all.length) fixturesChanged();
    if (all.some(m => !m.userData.face && !/block$/.test(m.userData.fixture.label))) $('status').textContent = 'B direction changed: remove and re-load any STL fixtures so they are placed again.';
  };

  // ------------------------------------------------------------------ playback
  function findMove(t) { const mv = S.res.moves; let lo = 0, hi = mv.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (mv[mid].t0 <= t) lo = mid; else hi = mid - 1; } return lo; }
  const ramp = (f, a, b) => Math.max(0, Math.min(1, (f - a) / (b - a)));
  function setTime(t) {
    if (!S.res || !S.res.moves.length) return;
    const moves = S.res.moves; t = Math.max(0, Math.min(S.res.time, t)); S.time = t; S.manual = false;
    const i = findMove(t), mv = moves[i], f = mv.d > 0 ? Math.min(1, (t - mv.t0) / mv.d) : 1;
    let p = mv.m;
    if (mv.a && (mv.k === 'R' || mv.k === 'F')) p = [0, 1, 2, 3].map(k => mv.a[k] + (mv.m[k] - mv.a[k]) * f);
    M.setAxes({ X: p[0], Y: p[1], Z: p[2], B: p[3] });
    // tool in the spindle, tool change animation
    // What the cam box does [manual p.232, p.239]: shutter opens, the arm swings from its 68 deg park position level onto
    // the spindle tool and the waiting pot's tool, pulls both out 110, turns 180, pushes them in, swings back, shutter closes.
    let tool = mv.t, door = 0, arm = 0, stroke = 0, held = false;
    if (mv.k === 'TC' && f < 1) {
      const P = M.armPark;
      door = Math.min(ramp(f, 0, 0.12), 1 - ramp(f, 0.88, 1));
      arm = -P * ramp(f, 0.12, 0.27) - 180 * ramp(f, 0.37, 0.63) + P * ramp(f, 0.73, 0.88);
      stroke = -110 * Math.min(ramp(f, 0.27, 0.37), 1 - ramp(f, 0.63, 0.73));
      held = f >= 0.27 && f <= 0.73;
      tool = held ? 0 : f < 0.27 ? mv.from : mv.to;
    }
    M.setGroup('ATCDOOR', 335 * door); M.setGroup('ATC', arm, stroke);
    const tt = t => { const x = S.tools[t]; return t && x ? { length: x.length, dia: x.dia, holderDia: x.holderDia, holderLength: x.holderLength } : null; };
    if (held) M.setArmTools(tt(mv.from), tt(mv.to), mv.from + '>' + mv.to + ':' + S.toolRev); else M.setArmTools(null, null, '');
    showTool(tool);
    // pallets
    let onTable = (mv.pal || 1) - 1;
    if (mv.k === 'PC' && f < 1) {
      onTable = 1 - onTable;                                   // still the old pallet
      const dx = def.groups.SETUP.origin[0] - def.b.origin[0];
      for (const k of [0, 1]) { M.nodes.APC.add(M.payload[k]); M.payload[k].position.set(k === onTable ? 0 : dx, 0, 0); }
      M.palletOnTable = -1;
      M.setGroup('APC', 180 * ramp(f, 0.2, 0.8), 60 * Math.min(ramp(f, 0, 0.2), 1 - ramp(f, 0.8, 1)));
    } else { M.setGroup('APC', 0, 0); M.setPalletOnTable(onTable); }
    M.setGroup('TSET', mv.ts ? 120 : 0);
    if ($('followTool').checked) {              // the view rides along with the tool tip
      const tip = tipWorld();
      if (S.lastTip && S.followOn) { M.orbit.target.add(tip.clone().sub(S.lastTip)); M.orbit.apply(); }
      S.lastTip = tip; S.followOn = true;
    } else S.followOn = false;
    S.idx = i; S.pos = p; S.cur = mv;
    if (S.traceOp !== mv.op) showTrace();
    updateReadout(mv, p, f); showLine(mv);
    $('timeline').value = S.res.time ? Math.round(1000 * t / S.res.time) : 0;
    $('clock').textContent = fmtT(t) + ' / ' + fmtT(S.res.time);
    liveCheck(mv);
    stockTarget(i, mv.k === 'R' || mv.k === 'F' ? f : 1);
  }
  function showTool(t) {
    if (S.toolShown === t) return; S.toolShown = t;
    const x = S.tools[t]; M.setTool(t && x ? { length: x.length, dia: x.dia, holderDia: x.holderDia, holderLength: x.holderLength } : null);
    if (S.sets) S.sets.tool = null;
  }
  function updateReadout(mv, p, f) {
    const inch = $('unitSel').value === 'inch', u = inch ? IN : 1, dp = inch ? 4 : 3;
    const lim = def.axes;
    [['X', 0], ['Y', 1], ['Z', 2]].forEach(([a, k]) => {
      const el = $('m' + a); el.textContent = (p[k] / u).toFixed(dp); el.className = (p[k] > lim[a].max || p[k] < lim[a].min) ? 'ot' : '';
    });
    let b = p[3] % 360; if (b < 0) b += 360; $('mB').textContent = b.toFixed(3);
    // program coordinates at this instant
    const w = mv.w ? mv.w.slice() : [0, 0, 0, 0];
    if (mv.a && mv.wPrev && f < 1) for (let k = 0; k < 3; k++) w[k] = mv.wPrev[k] + (mv.w[k] - mv.wPrev[k]) * f;
    $('wX').textContent = w[0].toFixed(dp); $('wY').textContent = w[1].toFixed(dp); $('wZ').textContent = w[2].toFixed(dp); $('wB').textContent = (w[3] || 0).toFixed(3);
    const kind = { R: 'G0 rapid', F: mv.arc ? 'G2/G3 arc' : mv.cyc ? 'G' + mv.cyc + ' cycle' : 'G1 feed', TC: 'M6 tool change', PC: 'M60 pallet change', DW: 'dwell', STOP: 'stop', END: 'end', TS: 'tool setter' }[mv.k] || mv.k;
    const tl = S.tools[mv.t];
    $('modal').innerHTML = `<b>${kind}</b> · ${S.ctl.woName(mv.wo)} · <b>T${mv.t}</b>${mv.h ? ' H' + mv.h : ' <span style="color:var(--warn)">no G43</span>'} · S${Math.abs(mv.s)}${mv.s < 0 ? ' CCW' : ''} · F${mv.f ? (mv.f / u).toFixed(inch ? 1 : 0) : '—'} · ${mv.c ? 'coolant on' : 'coolant off'} · pallet ${mv.pal}` +
      (tl ? `<br>${esc(tl.desc)}` : '');
  }
  // work position at the start of each move, for a smooth program-coordinate display
  function linkWork() { let prev = null; for (const m of S.res.moves) { m.wPrev = prev; prev = m.w; } }

  function buildListing(fi) {
    const f = S.files[fi], marks = S.marks[fi], lines = f.text.replace(/\r\n?/g, '\n').split('\n');
    const html = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const code = esc(lines[i]).replace(/\([^)]*\)/g, m => '<span class="com">' + m + '</span>');
      html[i] = `<div class="ln ${marks.get(i) || ''}" data-i="${i}"><i>${i + 1}</i>${code || ' '}</div>`;
    }
    $('listing').innerHTML = html.join(''); S.shownFile = fi; S.curLineEl = null;
    $('progName').textContent = f.name;
  }
  function showLine(mv) {
    if (mv.file < 0) return;
    if (S.shownFile !== mv.file) buildListing(mv.file);
    const el = $('listing').children[mv.li];
    if (el === S.curLineEl) return;
    if (S.curLineEl) S.curLineEl.classList.remove('cur');
    if (el) { el.classList.add('cur'); const box = $('listing'), top = el.offsetTop; if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 60) box.scrollTop = top - box.clientHeight / 2; }
    S.curLineEl = el;
  }
  $('listing').onclick = e => {
    const d = e.target.closest('.ln'); if (!d || S.shownFile < 0) return;
    const li = +d.dataset.i, mp = S.lineIndex[S.shownFile];
    let best = null; for (let k = li; k < li + 200; k++) if (mp.has(k)) { best = mp.get(k); break; }
    if (best != null) { stopPlay(); setTime(S.res.moves[best].t0 + (S.res.moves[best].d || 0)); }
  };

  let last = 0;
  function frame(now) {
    if (S.playing && S.res) {
      const dt = Math.min(0.1, (now - last) / 1000); let t = S.time + dt * S.speed;
      // do not fly past stops
      const i = S.idx, mv = S.res.moves;
      for (let k = i + 1; k < mv.length && mv[k].t0 <= t; k++) if (mv[k].k === 'STOP' || mv[k].k === 'END') { t = mv[k].t0; stopPlay(); break; }
      if (t >= S.res.time) { t = S.res.time; stopPlay(); }
      setTime(t);
    } else if (S.stocks.length && !S.stockBusy && !S.opsBusy && (stockBehind() || S.stocks.some(s => s.st.dirty.size))) {
      stockWork(35);
    }
    last = now; M.render(); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  function stopPlay() { S.playing = false; $('btnPlay').textContent = '▶'; }
  function togglePlay() { if (!S.res) return; if (S.time >= S.res.time) S.time = 0; S.playing = !S.playing; $('btnPlay').textContent = S.playing ? '⏸' : '▶'; }
  $('btnPlay').onclick = togglePlay; $('btnStart').onclick = () => { stopPlay(); setTime(0); };
  $('speedSel').onchange = () => { S.speed = parseFloat($('speedSel').value); };
  $('timeline').oninput = () => { if (S.res) { stopPlay(); setTime(S.res.time * $('timeline').value / 1000); } };
  function stepBlock(dir) {
    if (!S.res) return; stopPlay();
    const mv = S.res.moves; let i = S.idx; const key = m => m.file + ':' + m.li;
    if (dir > 0) { const k0 = key(mv[i]); while (i < mv.length - 1 && key(mv[i]) === k0) i++; const k1 = key(mv[i]); while (i < mv.length - 1 && key(mv[i + 1]) === k1) i++; }
    else { const k0 = key(mv[i]); while (i > 0 && key(mv[i]) === k0) i--; }
    setTime(mv[i].t0 + (mv[i].d || 0));
  }
  $('btnNext').onclick = () => stepBlock(1); $('btnPrev').onclick = () => stepBlock(-1);
  $('btnNextTool').onclick = () => { if (!S.res) return; stopPlay(); const mv = S.res.moves; for (let i = S.idx + 1; i < mv.length; i++) if (mv[i].k === 'TC') { setTime(mv[i].t0 + mv[i].d); return; } };
  window.addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'KeyF') { M.fit(); return; }
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); } else if (e.code === 'ArrowRight') stepBlock(1); else if (e.code === 'ArrowLeft') stepBlock(-1);
  });

  // ------------------------------------------------------------------ messages
  function renderMessages() {
    linkWork();
    const all = S.res.messages.concat(S.hits, S.stockHits || [], S.near || []);
    const order = { hit: 0, alarm: 1, warn: 2, info: 3 };
    const top = m => m.code === 'CUTTER COMP' ? -1 : order[m.sev];
    all.sort((a, b) => (top(a) - top(b)) || (a.move - b.move));
    const nA = all.filter(m => m.sev === 'alarm').length, nH = all.filter(m => m.sev === 'hit').length, nW = all.filter(m => m.sev === 'warn').length;
    const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    $('msgCount').textContent = all.length ? `(${nH ? pl(nH, 'hit') + ', ' : ''}${pl(nA, 'alarm')}, ${pl(nW, 'warning')})` : '';
    const MAX = 400;
    $('msgList').innerHTML = (all.length ? '' : '<p class="hint">No messages: the program read cleanly' + (S.checked ? ' and no collision was found.' : '. Collisions have not been checked yet.') + '</p>') +
      all.slice(0, MAX).map((m, i) => `<div class="m ${m.sev}" data-mv="${m.move}"><b>${esc(m.code)}</b> ${esc(m.text)}<small>${m.file != null && m.file >= 0 && S.files[m.file] ? esc(S.files[m.file].name) + ' line ' + (m.li + 1) : ''}</small></div>`).join('') +
      (all.length > MAX ? `<p class="hint">… and ${all.length - MAX} more</p>` : '');
    $('msgList').querySelectorAll('.m').forEach(d => d.onclick = () => { const i = Math.min(+d.dataset.mv, S.res.moves.length - 1); if (i >= 0) { stopPlay(); const mv = S.res.moves[i]; setTime(mv.t0 + (mv.d || 0) * (d.classList.contains('hit') ? (+d.dataset.f || 1) : 1)); } });
  }

  // ------------------------------------------------------------------ offsets
  function renderOffsets() {
    const r = S.res, inch = $('unitSel').value === 'inch', u = inch ? IN : 1, byProg = new Set(r.offsetsSetByProgram);
    if (!r.offsetsUsed.length) { $('offTable').innerHTML = '<p class="hint">The program has not selected a work offset.</p>'; return; }
    let h = `<table class="grid"><tr><th></th><th>X</th><th>Y</th><th>Z</th><th>B</th><th></th></tr>`;
    for (const o of r.offsetsUsed.sort((a, b) => a.idx - b.idx)) {
      const ro = byProg.has(o.name);
      const cell = k => ro ? `<td class="ro">${(k === 3 ? o.v[3] : o.v[k] / u).toFixed(k === 3 ? 3 : 4)}</td>` : `<td><input data-o="${o.name}" data-k="${k}" value="${(k === 3 ? o.v[3] : o.v[k] / u).toFixed(k === 3 ? 3 : 4)}"></td>`;
      h += `<tr><td>${o.name}</td>${cell(0)}${cell(1)}${cell(2)}${cell(3)}<td class="desc">${ro ? 'set in program' : S.setup.length ? 'from control file / typed' : 'typed here'}</td></tr>`;
    }
    $('offTable').innerHTML = h + '</table>' + `<p class="hint">Table centre is machine X ${(REF.tableCentreMachineX / u).toFixed(4)}; pallet top is ${(REF.spindleAbovePalletAtY0 / u).toFixed(4)} below machine Y0; table centre is ${(REF.gaugeToCentreAtZ0 / u).toFixed(4)} beyond machine Z0.</p>`;
    $('offTable').querySelectorAll('input').forEach(i => i.onchange = () => {
      const name = i.dataset.o.replace(/\s+/g, ''), k = +i.dataset.k, v = parseFloat(i.value); if (isNaN(v)) return;
      const cur = r.offsetsUsed.find(o => o.name === i.dataset.o).v.slice(); cur[k] = k === 3 ? v : v * u; S.userOffsets[name] = cur; run();
    });
  }

  // ------------------------------------------------------------------ layers, jog, picking
  $('layerList').innerHTML = def.layers.map(l => `<div class="layer"><span>${LAYER_NAMES[l] || l}</span><div data-l="${l}">${['show', 'ghost', 'hide'].map(s => `<button data-s="${s}" class="${M.layerState[l] === s ? 'on' : ''}">${s}</button>`).join('')}</div></div>`).join('');
  $('layerList').querySelectorAll('button').forEach(b => b.onclick = () => { const l = b.parentElement.dataset.l; M.setLayer(l, b.dataset.s); b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  const JOG = [['X', 'X', def.axes.X.min, def.axes.X.max], ['Y', 'Y', def.axes.Y.min, def.axes.Y.max], ['Z', 'Z', def.axes.Z.min, def.axes.Z.max], ['B', 'B', 0, 360],
    ['DOOR_OP', 'Operator door', 0, 730], ['DOOR_SL', 'Set-up door L', 0, 400], ['DOOR_SR', 'Set-up door R', 0, 400], ['ATCDOOR', 'ATC shutter', 0, 335], ['MAG', 'Magazine', 0, 360],
    ['SETUP', 'Set-up pallet', 0, 360], ['TSET', 'Tool setter', 0, 120], ['DOOR_ATC', 'Tool load door', 0, 95], ['TANK', 'Coolant tank', 0, 1300]];
  $('jogList').innerHTML = JOG.map(([g, n, a, b]) => `<div class="jog"><span>${n}</span><input type="range" data-g="${g}" min="${a}" max="${b}" step="${b - a > 400 ? 1 : 0.5}" value="${a}"><output></output></div>`).join('') +
    '<div class="row"><button id="jogHome">Home (G28)</button><button id="jogTc">Tool change position (G30)</button></div>';
  function syncJog() { $('jogList').querySelectorAll('input').forEach(i => { const g = i.dataset.g; if (g in M.axes) { i.value = g === 'B' ? ((M.axes.B % 360) + 360) % 360 : M.axes[g]; } i.nextElementSibling.textContent = (+i.value).toFixed(1); }); }
  $('jogList').querySelectorAll('input').forEach(i => i.oninput = () => {
    stopPlay(); S.manual = true; const g = i.dataset.g, v = +i.value;
    if (g in M.axes) { M.setAxes({ [g]: v }); jogReadout(); } else M.setGroup(g, v);
    i.nextElementSibling.textContent = v.toFixed(1);
  });
  function jogReadout() { const a = M.axes; S.pos = [a.X, a.Y, a.Z, a.B]; const inch = $('unitSel').value === 'inch', u = inch ? IN : 1; $('mX').textContent = (a.X / u).toFixed(4); $('mY').textContent = (a.Y / u).toFixed(4); $('mZ').textContent = (a.Z / u).toFixed(4); $('mB').textContent = a.B.toFixed(3); }
  $('jogHome').onclick = () => { stopPlay(); M.setAxes({ X: REF.home[0], Y: REF.home[1], Z: REF.home[2], B: 0 }); syncJog(); jogReadout(); };
  $('jogTc').onclick = () => { stopPlay(); M.setAxes({ X: REF.toolChange[0], Y: REF.toolChange[1], Z: REF.toolChange[2] }); syncJog(); jogReadout(); };
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'jog') syncJog();
  });
  $('gl').addEventListener('click', e => {
    if (M.orbit.moved > 4) return;
    const h = M.pick(e.clientX, e.clientY), box = $('pickInfo');
    if (!h) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = `<b>${esc(h.part)}</b>${esc(h.desc).slice(0, 420)}<br><small>moves with: ${h.group === 'fixed' ? 'nothing (fixed)' : h.group}</small>`;
  });

  // ------------------------------------------------------------------ fixtures on the pallets
  function addBlock(pallet, wIn, dIn, hIn, label, kind) {
    const w = wIn * IN, d = dIn * IN, h = hIn * IN;
    const mesh = new T.Mesh(new T.BoxGeometry(d, w, h), new T.MeshStandardMaterial({ color: kind === 'stock' ? 0x4f8fd8 : 0x7d8791, metalness: 0.4, roughness: 0.5 }));
    mesh.position.set(XT, 0, ZP + h / 2); mesh.userData.fixture = { label, kind: kind || 'fixture' }; M.addEdges(mesh);
    M.payload[pallet].add(mesh); S.fixtures[pallet].push(mesh); fixturesChanged();
  }
  function fixturesChanged() {
    $('fixList').innerHTML = [0, 1].map(p => S.fixtures[p].map((m, i) => `<div class="fix"><span>Pallet ${p + 1}: ${esc(m.userData.fixture.label)} <small style="color:var(--dim)">${m.userData.fixture.kind}</small></span><button data-p="${p}" data-i="${i}">Remove</button></div>`).join('')).join('') || '<p class="hint">Nothing on the pallets yet.</p>';
    $('fixList').querySelectorAll('button').forEach(b => b.onclick = () => { const p = +b.dataset.p, m = S.fixtures[p].splice(+b.dataset.i, 1)[0]; M.payload[p].remove(m); fixturesChanged(); });
    if (S.sets) S.sets.pal = [null, null]; M.dirty = true; S.checked = false;
  }
  $('fixAdd').onclick = () => {
    let v = $('fixPreset').value;
    if (v === 'custom') { v = prompt('Block size in inches: width across (machine X), depth (machine Z), height', '10, 10, 12'); if (!v) return; }
    const [w, d, h] = v.split(/[,x×\s]+/).map(Number); if (!(w > 0 && d > 0 && h > 0)) return;
    addBlock(+$('fixPallet').value, w, d, h, `${w} × ${d} × ${h} block`, 'fixture');
  };
  window.SIM.addBlock = addBlock;
  // a block given on a tombstone face: b = the machine B at which that face looks at the spindle, u = distance from the
  // B axis toward the spindle, v = across (machine +X), z = height above the pallet top; all mm
  function placeFaceBox(mesh) {
    const f = mesh.userData.face, uc = (f.u[0] + f.u[1]) / 2, vc = (f.v[0] + f.v[1]) / 2, zc = (f.z[0] + f.z[1]) / 2;
    const a = -BSIGN * f.b * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    mesh.position.set(XT + c * uc - s * vc, s * uc + c * vc, ZP + zc); mesh.rotation.set(0, 0, a); mesh.updateMatrixWorld(true);
  }
  function addFaceBox(pallet, f) {
    const mesh = new T.Mesh(new T.BoxGeometry(f.u[1] - f.u[0], f.v[1] - f.v[0], f.z[1] - f.z[0]),
      new T.MeshStandardMaterial({ color: f.color ? parseInt(f.color.replace('#', ''), 16) : (f.kind === 'stock' ? 0x4f8fd8 : 0x7d8791), metalness: 0.4, roughness: 0.5 }));
    mesh.userData.fixture = { label: f.label, kind: f.kind || 'fixture' }; mesh.userData.face = f; placeFaceBox(mesh); M.addEdges(mesh);
    M.payload[pallet].add(mesh); S.fixtures[pallet].push(mesh);
  }
  /** Put a set-up (list of face blocks, see samples/demo_setup.json) on the given pallets. */
  async function loadSetup(url, pallets) {
    const set = typeof url === 'string' ? await (await fetch(url)).json() : url;
    for (const p of pallets) for (const f of set.blocks) addFaceBox(p, f);
    fixturesChanged(); return set;
  }
  window.SIM.loadSetup = loadSetup;
  /** Real set-up read out of a Mastercam file (fixtures\*.json): bodies in the program coordinates (inches) of one work
   *  offset `wo` of the program file matching `file`, placed with the offset values in force when that program used it. */
  function offsetFrame(fileRe, woName) {
    if (!S.res) return null;
    const names = new Map(S.res.offsetsUsed.map(o => [o.idx, o.name.replace(/\s+/g, '')]));
    const mv = S.res.moves.find(m => m.wv && names.get(m.wo) === woName && (!fileRe || fileRe.test(S.files[m.file] ? S.files[m.file].name : '')));
    if (!mv) return null;
    const v = mv.wv, s = IN;
    const A = new T.Matrix4().set(0, 0, s, v[2] + REF.gaugeToCentreAtZ0, s, 0, 0, v[0] - REF.tableCentreMachineX, 0, s, 0, v[1] + REF.spindleAbovePalletAtY0, 0, 0, 0, 1);
    const R = new T.Matrix4().makeRotationZ(-BSIGN * v[3] * Math.PI / 180), O = new T.Matrix4().makeTranslation(XT, 0, ZP);
    return { m: O.multiply(R).multiply(A), pal: (mv.pal || 1) - 1 };
  }
  async function loadRealSetup(url) {
    const set = typeof url === 'string' ? await (await fetch(url)).json() : url;
    const fr = offsetFrame(set.file ? new RegExp(set.file, 'i') : null, set.wo);
    if (!fr) { $('status').textContent = `Set-up "${set.name}": the program does not use ${set.wo}${set.file ? ' in ' + set.file : ''}.`; return null; }
    for (const b of set.bodies) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(b.v), 3)); g.setIndex(b.f);
      g.applyMatrix4(fr.m); g.computeVertexNormals();
      const col = b.color ? parseInt(b.color.replace('#', ''), 16) : (b.kind === 'stock' ? 0x4f8fd8 : b.kind === 'part' ? 0xc8a050 : 0x7d8791);
      const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ color: col, metalness: 0.4, roughness: 0.5, side: T.DoubleSide, transparent: b.kind === 'part', opacity: b.kind === 'part' ? 0.45 : 1 }));
      mesh.userData.fixture = { label: b.label + ' (' + set.name + ')', kind: b.kind === 'part' ? 'stock' : (b.kind || 'fixture') }; M.addEdges(mesh, 25);
      M.payload[fr.pal].add(mesh); S.fixtures[fr.pal].push(mesh);
    }
    fixturesChanged(); return set;
  }
  window.SIM.loadRealSetup = loadRealSetup;
  /** Real set-up in face frames (fixtures\pallet_one.json, made by fixtures\make_tombstone.py): groups of bodies given as
   *  u (mm from the B axis toward the spindle), v (across, machine +X), z (above the pallet top) on the face that looks at
   *  the spindle at machine B = b. A group with `align` is moved so the work offset's origin as the program sets it lands
   *  on `ref`; groups with `follow` take the average height shift (whatever stands under the tombstone). */
  async function loadFaceSetup(url) {
    const set = await (await fetch(url)).json(), report = [];
    const toFace = (p, b) => { const a = -BSIGN * b * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = p.x - XT, y = p.y; return [c * x + s * y, -s * x + c * y, p.z - ZP]; };
    let pal = 0; const dzs = [];
    for (const g of set.groups) {
      g.shift = [0, 0, 0];
      if (!g.align) continue;
      const fr = offsetFrame(new RegExp(g.align.file, 'i'), g.align.wo); if (!fr) { report.push(g.name + ': ' + g.align.wo + ' not used'); continue; }
      const p = new T.Vector3(0, 0, 0).applyMatrix4(fr.m), f = toFace(p, g.b); pal = fr.pal;
      g.shift = f.map((x, i) => x - g.align.ref[i]); dzs.push(g.shift[2]);
      report.push(`${g.name}: moved ${g.shift.map(x => (x >= 0 ? '+' : '') + x.toFixed(1)).join(' / ')} mm (u / v / z) to meet ${g.align.wo}`);
    }
    const dz = dzs.length ? dzs.reduce((a, b) => a + b, 0) / dzs.length : 0;
    for (const g of set.groups) {
      if (g.follow) g.shift = [0, 0, dz];
      const a = -BSIGN * g.b * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      for (const b of g.bodies) {
        const src = b.v, pos = new Float32Array(src.length);
        for (let i = 0; i < src.length; i += 3) { const u = src[i] + g.shift[0], v = src[i + 1] + g.shift[1]; pos[i] = XT + c * u - s * v; pos[i + 1] = s * u + c * v; pos[i + 2] = ZP + src[i + 2] + g.shift[2]; }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setIndex(b.f); geo.computeVertexNormals();
        const stock = b.kind === 'stock', col = stock ? 0x4f8fd8 : /tombstone|face plate/.test(b.label) ? 0x7d8791 : /jig|sub plate|fixture plate/.test(b.label) ? 0x9aa3ab : 0xc9a54c;
        const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: col, metalness: 0.4, roughness: 0.5, side: T.DoubleSide, transparent: stock, opacity: stock ? 0.5 : 1, flatShading: true }));
        mesh.userData.fixture = { label: b.label + ' - ' + g.name, kind: stock ? 'stock' : 'fixture' }; M.addEdges(mesh, 25);
        M.payload[pal].add(mesh); S.fixtures[pal].push(mesh);
      }
    }
    if (dz > 1) {   // the model's tombstone base stands on the pallet; the offsets put everything higher: a riser / sub-pallet
      // shown only: its size is unknown, so it is left out of the collision check
      addFaceBox(pal, { label: `riser under the tombstone ${(dz / 25.4).toFixed(2)}" (inferred from the offsets, not in the Mastercam file; not collision-checked)`, b: 60, u: [-177.8, 177.8], v: [-177.8, 177.8], z: [0, dz], color: '#5d656d' });
      S.fixtures[pal][S.fixtures[pal].length - 1].userData.fixture.noCollide = true;
      report.push(`tombstone raised ${dz.toFixed(1)} mm onto an inferred riser`);
    }
    fixturesChanged(); console.log('[setup] ' + report.join(' | ')); return { name: set.name, report, stock: set.stock };
  }
  window.SIM.loadFaceSetup = loadFaceSetup;
  /** Real stock sizes from a set-up file (`stock`: [{file, wo?, op, lo/hi or z (program inch), T (op 2 thickness, inch), why}]):
   *  waits for the op 1 / op 2 work in progress, then sets the matching blocks.  Returns what was changed. */
  async function applyStockHints(hints) {
    for (let i = 0; i < 600 && S.opsBusy; i++) await new Promise(r => setTimeout(r, 250));
    const defs = S.stocks.map(defOf), done = [];
    for (const h of hints || []) for (const d of defs) {
      const prog = d.label.split(' ')[0];
      if (!new RegExp(h.file, 'i').test(prog) || (h.wo && !d.label.includes(' ' + h.wo + ' ')) || (h.op && (d.op || 0) !== h.op)) continue;
      if (h.T && d.op2) { d.op2.T = h.T * IN; d.op2.auto = false; }
      if (h.lo) d.lo = h.lo.map(x => x * IN);
      if (h.hi) d.hi = h.hi.map(x => x * IN);
      if (h.z) { d.lo[2] = h.z[0] * IN; d.hi[2] = h.z[1] * IN; }
      done.push(`${d.label}: ${h.why}`);
    }
    if (done.length) setStocks(defs);
    return done;
  }
  window.SIM.applyStockHints = applyStockHints;

  // ------------------------------------------------------------------ stock and material removal (js/stock.js)
  // A stock block is given in the program coordinates of the work offset it is machined in (that offset's values at the
  // time, because jobs reuse G54.. for the next part).  Every cutting or rapid move on its pallet cuts it, whatever offset
  // the move uses, so side operations from another face cut the same block.
  const STOCK_COLOR = new T.Color(0x9fb4c8), CUT_PLAIN = new T.Color(0xdfe4e9);
  const STOCK_MAT = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.5, side: T.DoubleSide });
  const toolColor = t => new T.Color().setHSL((t * 0.618034) % 1, 0.62, 0.55);
  const STOCK_RES = { coarse: 2e6, normal: 6e6, fine: 16e6 };
  S.stocks = []; S.st = { i: 0, f: 0, target: [0, 0] }; S.stockHits = []; S.profiles = {}; S.stockSeen = new Set();
  /** program coordinates (mm) of a work offset with values wv -> pallet frame */
  function offsetMatrix(wv) {
    const A = new T.Matrix4().set(0, 0, 1, wv[2] + REF.gaugeToCentreAtZ0, 1, 0, 0, wv[0] - REF.tableCentreMachineX, 0, 1, 0, wv[1] + REF.spindleAbovePalletAtY0, 0, 0, 0, 1);
    const R = new T.Matrix4().makeRotationZ(-BSIGN * wv[3] * Math.PI / 180), O = new T.Matrix4().makeTranslation(XT, 0, ZP);
    return O.multiply(R).multiply(A);
  }
  /** tool tip (pallet frame) and shank direction for a machine position and a tool length */
  function tipAndAxis(m, L, tip, axis) {
    const sx = (m[2] - L) + REF.gaugeToCentreAtZ0, sy = m[0] - REF.tableCentreMachineX, sz = m[1] + REF.spindleAbovePalletAtY0;
    const a = -BSIGN * m[3] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    tip[0] = XT + c * sx - s * sy; tip[1] = s * sx + c * sy; tip[2] = ZP + sz;
    axis[0] = c; axis[1] = s; axis[2] = 0;
  }
  function stockStep(lo, hi) { const V = (hi[0] - lo[0] + 2) * (hi[1] - lo[1] + 2) * (hi[2] - lo[2] + 2); return Math.max(0.15, Math.cbrt(V / STOCK_RES[$('stockRes').value])); }
  function placeStock(sk) {
    sk.mat = offsetMatrix(sk.wv); sk.inv = sk.mat.clone().invert();
    sk.rot = new T.Matrix3().setFromMatrix4(sk.inv);
    sk.group.matrixAutoUpdate = false; sk.group.matrix.copy(sk.mat); sk.group.matrixWorldNeedsUpdate = true;
  }
  function makeStock(d) {
    const sk = Object.assign({}, d);
    sk.lo = d.lo.slice(); sk.hi = d.hi.slice(); if (d.op2) sk.op2 = Object.assign({}, d.op2);
    sk.st = new NHPStock.Stock(sk.lo, sk.hi, stockStep(sk.lo, sk.hi));
    sk.group = new T.Group(); sk.group.userData.stockGroup = true; sk.meshes = new Map();
    sk.v0 = sk.st.volume();
    // an op 2 block waits (not shown, not cut) until its material has been made from op 1
    sk.pending = !!sk.op2;
    placeStock(sk); M.payload[sk.pal].add(sk.group); sk.group.visible = $('stockShow').checked && !sk.pending;
    return sk;
  }
  function dropStock(sk) { M.payload[sk.pal].remove(sk.group); for (const m of sk.meshes.values()) m.geometry.dispose(); }
  const stockKey = () => 'nhp5000.stock.' + (S.files.map(f => f.name).sort().join('|') || 'none');
  /** what is saved / passed around for a block */
  const defOf = s => { const d = { label: s.label, wo: s.wo, wv: s.wv, pal: s.pal, lo: s.lo.slice(), hi: s.hi.slice(), key: s.key, op: s.op };
    if (s.op2) { d.op2 = {}; for (const k of ['of', 'm', 'th', 'tx', 'ty', 'T', 'd1', 'd2', 'holes', 'allow', 'hit', 'score', 'alt', 'island', 'err', 'nHoles', 'auto']) if (s.op2[k] !== undefined) d.op2[k] = s.op2[k]; }
    return d; };
  function saveStocks() { localStorage.setItem(stockKey(), JSON.stringify(S.stocks.map(defOf))); }
  function setStocks(defs) {
    S.stocks.forEach(dropStock); S.stocks = defs.map(makeStock);
    stockReset(); renderStocks(); saveStocks(); M.dirty = true;
    if (S.stocks.some(s => s.op2)) buildOp2();
  }
  function stockReset() {
    for (const sk of S.stocks) sk.st.reset();
    S.st.i = 0; S.st.f = 0; S.stockHits = []; S.stockSeen = new Set(); S.profiles = {};
    S.st.snaps = []; S.st.nextSnap = snapGap();
  }
  // copies of the material every so many moves, so stepping back only re-cuts from the copy before it
  const snapGap = () => Math.max(1500, Math.ceil((S.res ? S.res.moves.length : 0) / 14));
  function takeSnap() {
    S.st.snaps.push({ i: S.st.i, data: S.stocks.map(s => s.st.snapshot()), hits: S.stockHits.length, seen: new Set(S.stockSeen) });
    S.st.nextSnap = S.st.i + snapGap();
  }
  function rewind(i) {
    const snaps = S.st.snaps || []; let k = snaps.length - 1; while (k >= 0 && snaps[k].i > i) k--;
    if (k < 0) { stockReset(); return; }
    const sn = snaps[k]; S.stocks.forEach((s, j) => s.st.restore(sn.data[j]));
    S.st.snaps = snaps.slice(0, k + 1); S.st.i = sn.i; S.st.f = 0; S.st.nextSnap = sn.i + snapGap();
    S.stockHits.length = sn.hits; S.stockSeen = new Set(sn.seen);
  }
  function profileOf(t) {
    if (S.profiles[t]) return S.profiles[t];
    const x = S.tools[t]; if (!x) return null;
    return (S.profiles[t] = NHPStock.profileFromDesc(x.desc, x.dia, Math.max(x.dia, x.length - x.holderLength)));
  }
  // one move, from fraction f0 to f1 of it
  const _p0 = [0, 0, 0], _p1 = [0, 0, 0], _ax = [0, 0, 0], _ax1 = [0, 0, 0], _mm = [0, 0, 0, 0], _v = new T.Vector3();
  function cutMove(k, f0, f1) {
    const mv = S.res.moves[k];
    if ((mv.k !== 'R' && mv.k !== 'F') || !mv.a || !mv.t) return;
    const pal = (mv.pal || 1) - 1, list = S.stocks.filter(s => s.pal === pal && !s.pending); if (!list.length) return;
    const { cut, deep, hold } = cutInto(list, mv, f0, f1, true);
    const flag = (code, text) => { const key = code + k; if (S.stockSeen.has(key)) return; S.stockSeen.add(key); S.stockHits.push({ sev: 'hit', code, text, file: mv.file, li: mv.li, move: k, f: f1 }); };
    if (hold) flag('HOLDER INTO STOCK', `T${mv.t} ${hold.what} goes into material (${hold.d.toFixed(1)}+ mm) (above the cutting length)`);
    if (!cut) return;
    if (mv.k === 'R' && deep > 2) flag('RAPID INTO STOCK', `T${mv.t} rapids through material (G0 removed ${cut} grid points of stock)`);
    else if (mv.k === 'F' && !mv.s && deep > 2) flag('SPINDLE OFF', `T${mv.t} feeds into material with the spindle stopped`);
  }
  /** cut part of a move into blocks given as { st, inv, rot } */
  /** the non-cutting part of a tool above its cutting length: shank at the tool Ø, then the holder (tool table), from the tip (mm) */
  function holderSegs(x, prof) {
    if (x.holderDia > 0 && x.holderLength > 0 && x.length > 0) {
      const hs = Math.max(prof.L, x.length - x.holderLength);
      return [{ s0: prof.L, s1: hs, r: x.dia / 2, what: 'shank' }, { s0: hs, s1: Math.max(hs, x.length), r: x.holderDia / 2, what: 'holder' }];
    }
    const hs = prof.L + 25.4;   // no holder data: shank 1" above the flutes, then a 2.5" holder
    return [{ s0: prof.L, s1: hs, r: x.dia / 2, what: 'shank' }, { s0: hs, s1: hs + 76.2, r: 31.75, what: 'holder' }];
  }
  function cutInto(list, mv, f0, f1, checkHolder) {
    const prof = profileOf(mv.t), x = S.tools[mv.t]; if (!prof) return { cut: 0, deep: 0 };
    const segs = checkHolder ? holderSegs(x, prof) : null; let hold = null;
    const n = Math.max(1, Math.ceil(Math.abs(mv.m[3] - mv.a[3]) * (f1 - f0) / 3));
    let cut = 0, deep = 0;
    for (let s = 0; s < n; s++) {
      const fa = f0 + (f1 - f0) * s / n, fb = f0 + (f1 - f0) * (s + 1) / n;
      for (let q = 0; q < 4; q++) _mm[q] = mv.a[q] + (mv.m[q] - mv.a[q]) * fa; tipAndAxis(_mm, x.length, _p0, _ax);
      for (let q = 0; q < 4; q++) _mm[q] = mv.a[q] + (mv.m[q] - mv.a[q]) * fb; tipAndAxis(_mm, x.length, _p1, _ax1);
      for (const sk of list) {
        const a = _v.set(_p0[0], _p0[1], _p0[2]).applyMatrix4(sk.inv).toArray(), b = _v.set(_p1[0], _p1[1], _p1[2]).applyMatrix4(sk.inv).toArray();
        const ax = _v.set(_ax[0], _ax[1], _ax[2]).applyMatrix3(sk.rot).normalize().toArray();
        const r = sk.st.cut(a, b, ax, prof, mv.t); cut += r.cut; deep += r.deep;
        if (segs && !hold && sk.st.holderHit) {   // after the flutes have cut: what is left must clear the shank / holder
          for (const g of segs) { const d = sk.st.holderHit(a, b, ax, [g]); if (d) { hold = { d, what: g.what }; break; } }
        }
      }
    }
    return { cut, deep, hold };
  }

  // ---- op 1 / op 2 (js/ops.js): op 2 starts from the op 1 part, turned over, instead of a raw block
  function opsSets() {
    if (!S.opsSets || S.opsSets.res !== S.res) { S.opsSets = NHPOps.collect(S.res.moves, t => S.tools[t], h => S.res.H[h] || 0); S.opsSets.res = S.res; }
    return S.opsSets;
  }
  /** op 1 block cut by the whole program (kept while the block and the tools stay the same) */
  async function op1Field(sk, token, what) {
    // a field cut from a deeper block serves a shallower one too (op 2 material is clipped at the op 1 bottom)
    const ck = sk.key + '|' + sk.lo[0] + ',' + sk.lo[1] + '|' + sk.hi.join(',') + '|' + S.toolRev + '|' + BSIGN + '|' + S.res.moves.length;
    S.opField = S.opField || new Map();
    const have = S.opField.get(ck); if (have && have.min[2] <= sk.lo[2] + 1e-6) return have;
    const st = new NHPStock.Stock(sk.lo, sk.hi, sk.st.h), tgt = [{ st, inv: sk.inv, rot: sk.rot }], mv = S.res.moves;
    let slice = performance.now();
    for (let k = 0; k < mv.length; k++) {
      const m = mv[k];
      if ((m.k === 'R' || m.k === 'F') && m.a && m.t && (m.pal || 1) - 1 === sk.pal) cutInto(tgt, m, 0, 1);
      if (performance.now() - slice > 40) { $('status').textContent = `${what}: cutting op 1 (${sk.label}) ${Math.round(100 * k / mv.length)} %`; await breathe(); slice = performance.now(); if (S.opsToken !== token) return null; }
    }
    // keep the fields of the last few op 1 blocks (a few MB each)
    S.opField.set(ck, st); while (S.opField.size > 3) S.opField.delete(S.opField.keys().next().value);
    return st;
  }
  const wayOf = o => { const c = Object.assign({}, o); c.cs = Math.cos(o.th); c.sn = Math.sin(o.th); return c; };
  /** Make the material of every waiting op 2 block from its op 1 block. */
  async function buildOp2() {
    const token = S.opsToken = {}; S.opsBusy = true;
    try {
      const sets = opsSets();
      const byOp1 = new Map(); for (const sk of S.stocks) if (sk.op2) { if (!byOp1.has(sk.op2.of)) byOp1.set(sk.op2.of, []); byOp1.get(sk.op2.of).push(sk); }
      for (const [of, list] of byOp1) {
        const sk1 = S.stocks.find(s => s.key === of), A = sets.get(of);
        if (!sk1 || !A) { list.forEach(s => { s.pending = true; s.group.visible = false; s.op2.missing = true; }); continue; }
        const field = await op1Field(sk1, token, 'Op 2 stock'); if (!field) return;
        for (const sk of list) {
          const B = sets.get(sk.key); if (!B) { sk.op2.missing = true; continue; }
          const m2 = NHPOps.op2Material(field, wayOf(sk.op2), A, B, sk.op2.T, sk.op2.d1, sk1.lo[2]);
          for (const m of sk.meshes.values()) { sk.group.remove(m); m.geometry.dispose(); } sk.meshes.clear();
          sk.lo = m2.lo; sk.hi = m2.hi; sk.op2.island = m2.island;
          sk.st = new NHPStock.Stock(sk.lo, sk.hi, stockStep(sk.lo, sk.hi)); sk.st.setInitial(m2.fn, m2.toolFn);
          sk.v0 = sk.st.volume(); sk.pending = false; sk.op2.missing = false; sk.group.visible = $('stockShow').checked;
        }
      }
      if (S.opsToken !== token) return;
      stockReset(); renderStocks(); saveStocks(); M.dirty = true;
      if (/^(Op 2 stock|Finding op)/.test($('status').textContent)) $('status').textContent = 'Op 2 stock made from the op 1 parts.';
      if (S.res) stockTarget(S.idx, 1);
    } finally { if (S.opsToken === token) S.opsBusy = false; }
  }
  /**
   * Find op 1 / op 2 among the suggested blocks, choose how each op 2 part sits on its op 1 part, and work out the
   * thickness.  Returns lines for the report.
   */
  async function planOps(defs) {
    const sets = opsSets(), pairs = NHPOps.pairs(sets), lines = [];
    if (!pairs.length) return { defs, lines };
    const byKey = new Map(defs.map(d => [d.key, d]));
    const name = key => { const d = byKey.get(key); return d ? d.label : key; };
    // op 1 blocks first, alone, to cut them and see where op 2's cutters run
    const token = S.opsToken = {}; S.opsBusy = true;
    try {
      for (const op1 of new Set(pairs.map(p => p.op1))) {
        const d1 = byKey.get(op1); if (!d1) continue;
        const mine = pairs.filter(p => p.op2 !== op1 && byKey.has(p.op2) && p.op1 === op1); if (!mine.length) continue;
        const tmp = makeStock(d1); M.payload[tmp.pal].remove(tmp.group);
        const field = await op1Field(tmp, token, 'Finding op 1 / op 2'); if (!field) return { defs, lines, cancelled: true };
        const air = NHPOps.airDepthOn(field, d1.hi[2]), A = sets.get(op1), used = new Set();
        let deepest = 0;
        d1.op = 1; d1.label = d1.label.replace(/ · op \d.*$/, '') + ' · op 1';
        for (const p of mine) {
          const B = sets.get(p.op2), d2 = byKey.get(p.op2);
          for (const c of p.cands) { const f = NHPOps.fit(B, c, air); c.score = f.score; c.d1 = f.d1; }
          const order = p.cands.slice().sort((a, b) => (b.score - a.score) || (b.m - a.m));
          const part = c => c.hit.slice().sort().join();
          const best = order.find(c => !used.has(part(c))) || order[0]; used.add(part(best));
          const alt = order.find(c => c !== best && c.m !== best.m);
          const th = NHPOps.thickness(A, B, best, best.d1);
          d2.op = 2; d2.label = d2.label.replace(/ · op \d.*$/, '') + ' · op 2';
          d2.op2 = { of: op1, m: best.m, th: best.th, tx: best.tx, ty: best.ty, T: th.T, d1: best.d1, d2: th.d2, holes: th.holes, allow: th.allow,
            hit: best.hit, score: best.score, alt: alt ? alt.score : null, err: best.err, nHoles: B.feats.length, auto: true };
          deepest = Math.max(deepest, th.T + (best.m ? th.allow : 0));
          const f3 = v => (v / IN).toFixed(3);
          lines.push(`<b>${esc(d2.label.replace(/ · op 2$/, ''))}</b> is op 2 of <b>${esc(d1.label.replace(/ · op 1$/, ''))}</b>: ` +
            `its ${B.feats.length} holes land on op 1 holes to ${best.err.toFixed(3)} mm, with the part ${best.m ? '<b>turned over</b>' : 'the same side up'}` +
            ` (op 2's outline cutters run over op 1's cut-away ${Math.round(100 * best.score)} % of the time` + (alt ? `, ${best.m ? 'same side up' : 'turned over'}: ${Math.round(100 * alt.score)} %` : '') + `). ` +
            `Finished thickness ${f3(th.T)}" = ` + (th.holes != null && Math.abs(th.T - th.holes) < 0.01 ? `the depth op 1 bored its holes (op 1 outline ${f3(best.d1)} + op 2 outline ${f3(th.d2)} would be ${f3(best.d1 + th.d2)})` : `op 1 outline depth ${f3(best.d1)} + op 2 outline depth ${f3(th.d2)}`) +
            `; op 2 faces ${f3(th.allow)}" off.`);
        }
        // op 1 stock: as thick as the finished part plus what op 2 faces off
        if (deepest > 0) d1.lo[2] = Math.max(d1.lo[2], -deepest);
        dropStock(tmp);
      }
    } finally { if (S.opsToken === token) S.opsBusy = false; }
    return { defs, lines };
  }
  /** Bring the stock up to move i, fraction f (cuts forward; starts again from the raw stock when going back). */
  function stockTarget(i, f) {
    if (!S.stocks.length) return;
    if (i < S.st.i || (i === S.st.i && f < S.st.f - 1e-9)) rewind(i);
    S.st.target = [i, f];
    stockWork(14);
  }
  function stockBehind() { const [ti, tf] = S.st.target; return S.st.i < ti || (S.st.i === ti && S.st.f < tf - 1e-9); }
  function stockWork(budget) {
    if (!S.stocks.length || !S.res) return;
    const t0 = performance.now(), [ti, tf] = S.st.target;
    while (stockBehind() && performance.now() - t0 < budget) {
      const fEnd = S.st.i < ti ? 1 : tf;
      if (fEnd > S.st.f) cutMove(S.st.i, S.st.f, fEnd);
      if (S.st.i < ti) { S.st.i++; S.st.f = 0; if (S.st.i >= S.st.nextSnap) takeSnap(); } else S.st.f = fEnd;
    }
    if (stockBehind()) $('status').textContent = `Cutting stock… ${Math.round(100 * S.st.i / Math.max(1, ti))} %`;
    else if (/^Cutting stock/.test($('status').textContent)) $('status').textContent = 'Stock up to date.';
    remesh(Math.max(6, budget - (performance.now() - t0)));
  }
  function remesh(budget) {
    const t0 = performance.now();
    for (const sk of S.stocks) {
      if (!sk.st.dirty.size) continue;
      for (const key of [...sk.st.dirty]) {
        sk.st.dirty.delete(key); chunkMesh(sk, key); M.dirty = true;
        if (performance.now() - t0 > budget) return;
      }
    }
  }
  function chunkMesh(sk, key) {
    const [a, b, c] = key.split(',').map(Number), m = sk.st.mesh(a, b, c);
    const old = sk.meshes.get(key); if (old) { sk.group.remove(old); old.geometry.dispose(); sk.meshes.delete(key); }
    if (!m) return;
    const g = new T.BufferGeometry(), col = new Float32Array(m.tool.length * 3), byTool = $('stockColor').checked, cache = {};
    for (let i = 0; i < m.tool.length; i++) {
      const t = m.tool[i], cl = !t ? STOCK_COLOR : !byTool ? CUT_PLAIN : (cache[t] || (cache[t] = toolColor(t)));
      col[i * 3] = cl.r; col[i * 3 + 1] = cl.g; col[i * 3 + 2] = cl.b;
    }
    g.setAttribute('position', new T.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(m.nrm, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(new T.BufferAttribute(m.idx, 1));
    const mesh = new T.Mesh(g, STOCK_MAT); mesh.raycast = () => {}; mesh.userData.stockChunk = true;
    sk.group.add(mesh); sk.meshes.set(key, mesh);
  }
  function remeshAll() { for (const sk of S.stocks) for (let a = 0; a < sk.st.nc[0]; a++) for (let b = 0; b < sk.st.nc[1]; b++) for (let c = 0; c < sk.st.nc[2]; c++) sk.st.dirty.add(a + ',' + b + ',' + c); }

  /** One block per part: where the program cuts with B at the offset's own angle, grouped by offset values. */
  function suggestStock() {
    if (!S.res) return [];
    const sets = new Map(), tip = [0, 0, 0], ax = [0, 0, 0];
    for (const mv of S.res.moves) {
      if (mv.k !== 'F' || !mv.a || !mv.t || !mv.wv) continue;
      let db = ((mv.m[3] - mv.wv[3]) % 360 + 360) % 360; if (db > 180) db -= 360; if (Math.abs(db) > 1) continue;      // cut on another face
      const key = NHPOps.keyOf(mv);
      let s = sets.get(key);
      // XY from the tool centre of the cutters (a contour's centre runs one radius outside the part, about what stock has
      // over the finished size); face mills overhang the part by far more, so they only count for depth
      if (!s) { s = { key, wo: mv.wo, wv: mv.wv, pal: (mv.pal || 1) - 1, n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], flo: [1e9, 1e9], fhi: [-1e9, -1e9], file: mv.file, inv: offsetMatrix(mv.wv).invert() }; sets.set(key, s); }
      const x = S.tools[mv.t]; if (!x) continue;
      const big = x.dia > 30;
      for (const p of [mv.a, mv.m]) {
        tipAndAxis(p, x.length, tip, ax); const l = _v.set(tip[0], tip[1], tip[2]).applyMatrix4(s.inv);
        s.lo[2] = Math.min(s.lo[2], l.z);
        const lo = big ? s.flo : s.lo, hi = big ? s.fhi : s.hi;
        lo[0] = Math.min(lo[0], l.x); lo[1] = Math.min(lo[1], l.y); hi[0] = Math.max(hi[0], l.x); hi[1] = Math.max(hi[1], l.y);
      }
      s.n++;
    }
    return [...sets.values()].filter(s => s.n >= 10).map(s => {
      if (s.hi[0] < s.lo[0]) { s.lo[0] = s.flo[0]; s.lo[1] = s.flo[1]; s.hi[0] = s.fhi[0]; s.hi[1] = s.fhi[1]; }
      return s;
    }).filter(s => s.hi[0] - s.lo[0] > 5 && s.hi[1] - s.lo[1] > 5).map(s => {
      const prog = S.files[s.file] ? S.files[s.file].name.replace(/\.[^.]+$/, '') : '';
      // top 0.5 mm over Z0 (the shop zeroes on the finished top, so the face mill has a skim to take), bottom 1/4" under the deepest cut
      return { label: `${prog} ${S.ctl.woName(s.wo)}`, key: s.key, wo: s.wo, wv: s.wv.slice(), pal: s.pal,
        lo: [s.lo[0], s.lo[1], s.lo[2] - 6.35], hi: [s.hi[0], s.hi[1], 0.5] };
    });
  }
  function renderStocks() {
    const u = IN, f = x => (x / u).toFixed(3);
    if (!S.stocks.length) { $('stockList').innerHTML = '<p class="hint">No stock yet.</p>'; return; }
    let h = '<table class="grid"><tr><th>Block</th><th>X from</th><th>to</th><th>Y from</th><th>to</th><th>Z from</th><th>to</th><th></th></tr>';
    S.stocks.forEach((s, i) => {
      const inp = (k, j) => `<td><input data-s="${i}" data-k="${k}" data-j="${j}" value="${f(s[k][j])}"></td>`;
      const tip = `pallet ${s.pal + 1}, grid ${s.st.h.toFixed(2)} mm, ${(s.st.count / 1e6).toFixed(1)} M points`;
      if (s.op2) {
        // op 2: the op 1 part turned over; its size follows from op 1, only the thickness is typed
        const of = S.stocks.find(x => x.key === s.op2.of), ro = k => `<td class="ro">${f(s[k[0]][k[1]])}</td>`;
        const state = s.op2.missing ? ' <span style="color:var(--warn)">op 1 block missing</span>' : s.pending ? ' (making…)' : '';
        h += `<tr><td class="desc" title="${tip}">${esc(s.label)}${state}<br><small>op 1 part ${s.op2.m ? 'turned over' : 'same side up'}${of ? ' from ' + esc(of.label.replace(/ · op 1$/, '')) : ''}${s.op2.island === false ? ', cut out by box (op 1 did not separate it)' : ''}</small></td>` +
          `${ro(['lo', 0])}${ro(['hi', 0])}${ro(['lo', 1])}${ro(['hi', 1])}<td colspan="2" title="Finished part thickness: where op 2's Z0 is on the op 1 part">thick <input data-s="${i}" data-t="1" value="${f(s.op2.T)}"></td><td><button data-del="${i}">×</button></td></tr>`;
      } else h += `<tr><td class="desc" title="${tip}">${esc(s.label)}</td>${inp('lo', 0)}${inp('hi', 0)}${inp('lo', 1)}${inp('hi', 1)}${inp('lo', 2)}${inp('hi', 2)}<td><button data-del="${i}">×</button></td></tr>`;
    });
    $('stockList').innerHTML = h + '</table>';
    $('stockList').querySelectorAll('input').forEach(el => el.onchange = () => {
      const v = parseFloat(el.value); if (!isFinite(v)) { renderStocks(); return; }
      const defs = S.stocks.map(defOf), d = defs[+el.dataset.s];
      if (el.dataset.t) { if (v <= 0) { renderStocks(); return; } d.op2.T = v * u; d.op2.auto = false; setStocks(defs); return; }
      d[el.dataset.k][+el.dataset.j] = v * u;
      if (d.hi[0] - d.lo[0] < 0.5 || d.hi[1] - d.lo[1] < 0.5 || d.hi[2] - d.lo[2] < 0.5) { renderStocks(); return; }
      setStocks(defs); stockTarget(S.idx, 1);
    });
    $('stockList').querySelectorAll('button[data-del]').forEach(b => b.onclick = () => {
      const defs = S.stocks.map(defOf), gone = defs.splice(+b.dataset.del, 1)[0];
      // an op 2 block without its op 1 block becomes a plain block of its current size
      for (const d of defs) if (d.op2 && d.op2.of === gone.key) { delete d.op2; d.op = 0; d.label = d.label.replace(/ · op \d.*$/, ''); }
      setStocks(defs);
    });
  }
  $('stockSuggest').onclick = async () => {
    if (S.opsBusy) return;
    let d = suggestStock(); if (!d.length) { $('stockReport').textContent = 'Nothing to suggest: run a program first.'; return; }
    $('stockReport').textContent = 'Looking for op 1 / op 2…';
    const plan = await planOps(d); if (plan.cancelled) return;
    setStocks(plan.defs); stockTarget(S.idx, 1);
    $('stockReport').innerHTML = `${d.length} blocks suggested from the program's cuts: check the sizes against the real stock.` +
      (plan.lines.length ? '<br><br>Op 1 / op 2, found from where the holes are:<br>' + plan.lines.join('<br>') +
        '<br>Op 2 starts from the op 1 part (on the pallet, op 2 holds the op 1 parts of the cycle before). Type the real thickness over it if it differs.'
        : '<br>No op 2 found: no work offset cuts holes that land on another one\'s holes.');
  };
  $('stockClear').onclick = () => { setStocks([]); $('stockReport').textContent = ''; };
  $('stockAdd').onclick = () => {
    if (!S.res) return;
    const used = S.res.offsetsUsed; if (!used.length) return;
    const name = prompt('Block in the coordinates of which work offset (as the program last set it)?\n' + used.map(o => o.name).join(', '), used[0].name); if (!name) return;
    const o = used.find(x => x.name.replace(/\s+/g, '') === name.replace(/\s+/g, '').toUpperCase()); if (!o) return;
    const v = prompt('Block in inches: X from, X to, Y from, Y to, Z from, Z to (Z0 = part top, Z+ toward the spindle)', '-1, 5, -1, 1, -1, 0.02'); if (!v) return;
    const n = v.split(/[,\s]+/).map(Number); if (n.length < 6 || n.some(x => !isFinite(x))) return;
    const pal = (S.res.moves.find(m => m.wo === o.idx) || { pal: 1 }).pal - 1;
    setStocks(S.stocks.map(defOf).concat([{ label: 'Block at ' + o.name, wo: o.idx, wv: o.v.slice(), pal,
      lo: [Math.min(n[0], n[1]) * IN, Math.min(n[2], n[3]) * IN, Math.min(n[4], n[5]) * IN], hi: [Math.max(n[0], n[1]) * IN, Math.max(n[2], n[3]) * IN, Math.max(n[4], n[5]) * IN] }]));
    stockTarget(S.idx, 1);
  };
  $('stockRes').onchange = () => { setStocks(S.stocks.map(defOf)); stockTarget(S.idx, 1); };
  $('stockColor').onchange = () => { remeshAll(); };
  $('stockShow').onchange = () => { for (const s of S.stocks) s.group.visible = $('stockShow').checked; M.dirty = true; };
  $('stockRun').onclick = async () => {
    if (!S.res || !S.stocks.length) { $('stockReport').textContent = 'Add stock first (Suggest stock from the program).'; return; }
    stopPlay();
    while (S.opsBusy) await breathe();                 // op 2 material still being made
    const t0 = performance.now(); S.stockBusy = true;
    try {
      stockReset(); S.st.target = [S.res.moves.length - 1, 1];
      while (stockBehind()) { stockWork(60); await breathe(); }
      remeshAll(); while (S.stocks.some(s => s.st.dirty.size)) { remesh(60); await breathe(); }
    } finally { S.stockBusy = false; }
    const rows = S.stocks.map(s => { const v = s.st.volume(); return `<tr><td class="desc">${esc(s.label)}</td><td>${(s.v0 / IN ** 3).toFixed(2)}</td><td>${(v / IN ** 3).toFixed(2)}</td><td>${(100 * (s.v0 - v) / s.v0).toFixed(1)} %</td></tr>`; }).join('');
    const nR = S.stockHits.filter(h => h.code === 'RAPID INTO STOCK').length, nS = S.stockHits.filter(h => h.code === 'SPINDLE OFF').length, nH = S.stockHits.filter(h => h.code === 'HOLDER INTO STOCK').length;
    $('stockReport').innerHTML = `Whole program cut in ${((performance.now() - t0) / 1000).toFixed(1)} s.  ` +
      `<b>${nR ? nR + ' rapid' + (nR > 1 ? 's' : '') + ' into stock' : 'No rapid into stock'}</b>${nH ? `, <b>${nH} holder${nH > 1 ? 's' : ''} into stock</b>` : ''}${nS ? `, <b>${nS} feed${nS > 1 ? 's' : ''} with the spindle stopped</b>` : ''} (Messages tab).` +
      `<table class="grid"><tr><th>Block</th><th>Stock in³</th><th>Left in³</th><th>Removed</th></tr>${rows}</table>`;
    renderMessages();
    const k = S.res.moves.length - 1; S.time = S.res.time; setTime(S.res.time);
  };
  window.SIM.stock = { suggestStock, setStocks, stockTarget, stockWork, remeshAll, get list() { return S.stocks; } };
  $('fixStl').onclick = () => $('stlInput').click();
  $('stlInput').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !S.res) return;
    const used = S.res.offsetsUsed; if (!used.length) { alert('Run a program first: the STL is placed at one of its work offsets.'); return; }
    const name = prompt('The STL is in the coordinates of which work offset?\n' + used.map(o => o.name).join(', '), used[0].name); if (!name) return;
    const o = used.find(x => x.name.replace(/\s+/g, '') === name.replace(/\s+/g, '').toUpperCase()); if (!o) { alert('That offset is not used by the program.'); return; }
    const inch = confirm('Is the STL in inches?  OK = inches, Cancel = millimetres'), stock = confirm('Is it the part / stock (the cutter may cut it)?  OK = part, Cancel = fixture');
    const geo = parseSTL(await f.arrayBuffer()); const s = inch ? IN : 1;
    // program (x, y, z) -> table frame: along spindle = z, across = x, up = y, then turned back by the offset's B
    const A = new T.Matrix4().set(0, 0, s, o.v[2] + REF.gaugeToCentreAtZ0, s, 0, 0, o.v[0] - REF.tableCentreMachineX, 0, s, 0, o.v[1] + REF.spindleAbovePalletAtY0, 0, 0, 0, 1);
    const R = new T.Matrix4().makeRotationZ(-BSIGN * o.v[3] * Math.PI / 180), O = new T.Matrix4().makeTranslation(XT, 0, ZP);
    geo.applyMatrix4(O.multiply(R).multiply(A)); geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: stock ? 0x4f8fd8 : 0x7d8791, metalness: 0.4, roughness: 0.5, side: T.DoubleSide }));
    mesh.userData.fixture = { label: f.name + ' @ ' + o.name, kind: stock ? 'stock' : 'fixture' }; M.addEdges(mesh, 25);
    const p = (S.res.moves.find(m => m.wo === o.idx) || { pal: 1 }).pal - 1; M.payload[p].add(mesh); S.fixtures[p].push(mesh); fixturesChanged();
  };
  function parseSTL(buf) {
    const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
    let pos;
    if (buf.byteLength === 84 + n * 50) { pos = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pos[i * 9 + k] = dv.getFloat32(84 + i * 50 + 12 + k * 4, true); }
    else { const txt = new TextDecoder().decode(buf), arr = []; for (const m of txt.matchAll(/vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g)) arr.push(+m[1], +m[2], +m[3]); pos = new Float32Array(arr); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); return g;
  }

  // ------------------------------------------------------------------ collisions
  function metaOf(mesh) { const b = mesh.userData.batch, arr = new Int32Array(b.tri); for (const [ci, first, n] of b.ranges) arr.fill(ci, first, first + n); return t => arr[t]; }
  const byGroup = (groups, layers) => M.meshes.filter(m => groups.includes(m.userData.batch.group) && (!layers || layers.includes(m.userData.batch.layer))).map(m => ({ mesh: m, meta: metaOf(m) }));
  function buildSets() {
    S.sets = {
      head: new NHP.TriSet('spindle head', M.nodes.Y, byGroup(['Y', 'SP'])),
      column: new NHP.TriSet('column', M.nodes.X, byGroup(['X'])),
      table: new NHP.TriSet('rotary table', M.nodes.B, byGroup(['B'])),
      saddle: new NHP.TriSet('table saddle', M.nodes.Z, byGroup(['Z', 'TSET'])),
      // fixed parts the tool or a fixture could reach: only what lies in the work zone (the tool changer area is left out,
      // the tool goes there on purpose)
      fixed: new NHP.TriSet('machine', M.root, byGroup(['fixed'], ['machine', 'covers', 'apc']).concat(byGroup(['APC'])), [XT - 520, -470, ZP - 60, REF.gauge[0] + 320, 470, ZP + 1150]),
      pal: [null, null], fix: [null, null], tool: null,
    };
  }
  function palSet(i) {
    const s = S.sets; if (s.pal[i]) return s.pal[i];
    const items = [];
    for (const o of M.payload[i].children) { if (o.userData.batch) items.push({ mesh: o, meta: metaOf(o) }); else if (o.userData.fixture && !o.userData.fixture.noCollide) items.push({ mesh: o, meta: -1000 - S.fixtures[i].indexOf(o) - (o.userData.fixture.kind === 'stock' ? 100000 : 0) }); }
    s.fix[i] = new NHP.TriSet('fixtures ' + (i + 1), M.payload[i], items.filter(it => typeof it.meta === 'number'));
    return (s.pal[i] = new NHP.TriSet('pallet ' + (i + 1), M.payload[i], items));
  }
  function toolSets() {
    const s = S.sets; if (s.tool) return s.tool; if (!M.toolNode) return (s.tool = { holder: null, cutter: null });
    const hold = [], cut = [];
    M.toolNode.children.forEach(m => (m.userData.cutter ? cut : hold).push({ mesh: m, meta: m.userData.cutter ? -2 : -1 }));
    return (s.tool = { holder: new NHP.TriSet('holder', M.toolNode, hold), cutter: new NHP.TriSet('cutter', M.toolNode, cut) });
  }
  function nameOf(id, pal) {
    if (id === -1) return 'tool holder'; if (id === -2) return 'cutter';
    if (id <= -1000) { const stock = id <= -101000, k = -(id + (stock ? 100000 : 0)) - 1000; const f = S.fixtures[pal][k]; return f ? f.userData.fixture.label : 'fixture'; }
    return def.parts[def.comps[id][0]].name;
  }
  /** All collisions at the pose the scene is in now.  feed: true while cutting (the cutter may be inside the part). */
  function checkPose(feed, collectBaseline) {
    if (!S.sets) buildSets();
    M.updateChain();
    const s = S.sets, pi = M.palletOnTable < 0 ? 0 : M.palletOnTable, pal = palSet(pi), fix = s.fix[pi], tl = toolSets(), out = [];
    const test = (a, b, an, bn, rule) => {
      if (!a || !b) return;
      const h = NHP.hit(a, b, (ia, ib) => {
        if (ia >= 0 && ib >= 0) { const key = def.comps[ia][0] + '|' + def.comps[ib][0]; if (collectBaseline) { S.ignore.add(key); return false; } if (S.ignore.has(key)) return false; }
        return rule ? rule(ia, ib) : true;
      });
      if (h) out.push({ text: `${nameOf(h.a, pi)}  ×  ${nameOf(h.b, pi)}`, a: an, b: bn });
    };
    const notStockWhileCutting = (ia, ib) => !(feed && ib <= -101000);
    test(tl.holder, s.table, 'holder', 'table'); test(tl.holder, pal, 'holder', 'pallet'); test(tl.holder, s.saddle, 'holder', 'saddle'); test(tl.holder, s.fixed, 'holder', 'machine');
    test(tl.cutter, s.table, 'cutter', 'table'); test(tl.cutter, pal, 'cutter', 'pallet', notStockWhileCutting); test(tl.cutter, s.saddle, 'cutter', 'saddle'); test(tl.cutter, s.fixed, 'cutter', 'machine');
    test(s.head, s.table, 'head', 'table'); test(s.head, pal, 'head', 'pallet'); test(s.head, s.saddle, 'head', 'saddle');
    test(s.column, s.table, 'column', 'table'); test(s.column, pal, 'column', 'pallet');
    // fixtures against the fixed machine only change when the table moves (Z, B): cache per table position (0.5 mm / 0.1°)
    const fk = pi + '|' + Math.round(M.axes.Z * 2) + '|' + Math.round(M.axes.B * 10), fc = s.fixCache || (s.fixCache = new Map());
    if (fc.has(fk)) { const r = fc.get(fk); if (r) out.push({ ...r }); }
    else { const n0 = out.length; test(fix, s.fixed, 'fixture', 'machine'); fc.set(fk, out.length > n0 ? { ...out[out.length - 1] } : null); if (fc.size > 200000) fc.clear(); }
    test(fix, s.column, 'fixture', 'column');
    return out;
  }
  /** Near miss (09-nearmiss): smallest gap < clr between tool / holder and table, pallet, fixtures, saddle, machine (stock left out). Call after checkPose. */
  function nearPose(clr) {
    const s = S.sets, pi = M.palletOnTable < 0 ? 0 : M.palletOnTable, pal = s.pal[pi], tl = s.tool; let best = null;
    if (!tl) return null;
    for (const t of [tl.holder, tl.cutter]) for (const o of [s.table, pal, s.saddle, s.fixed]) {
      const r = t && o ? NHP.near(t, o, best ? best.d : clr, (ia, ib) => ib > -101000 && !(ib >= 0 && ia >= 0)) : null;
      if (r) best = { d: r.d, text: `${nameOf(r.a, pi)}  ↔  ${nameOf(r.b, pi)}` };
    }
    return best;
  }
  function baseline() {
    // overlaps that exist in the model itself at harmless positions are not collisions
    if (!S.sets) buildSets();
    const keep = { ...M.axes }, tool = S.toolShown; showTool(0);
    for (const p of [[REF.home[0], REF.home[1], REF.home[2], 0], [365, 365, 880, 0], [365, 730, 0, 0], [365, 365, 440, 90], REF.toolChange.concat([0])]) { M.setAxes({ X: p[0], Y: p[1], Z: p[2], B: p[3] }); checkPose(false, true); }
    M.setAxes(keep); S.toolShown = null; showTool(tool);
    S.baselineDone = true;
  }
  function liveCheck(mv) {
    if (!S.baselineDone || S.checking) return;
    const hits = (mv.k === 'TC' || mv.k === 'PC') ? [] : checkPose(mv.k === 'F');
    const box = $('alarm');
    if (hits.length) { box.hidden = false; box.textContent = 'COLLISION  ' + hits[0].text + (hits.length > 1 ? `  (+${hits.length - 1} more)` : ''); if (S.playing) stopPlay(); }
    else box.hidden = true;
  }
  // let the page breathe during long work; a message channel is not slowed down when the window is in the background
  const _mc = new MessageChannel(); let _res = null; _mc.port1.onmessage = () => { const r = _res; _res = null; if (r) r(); };
  const breathe = () => new Promise(r => { _res = r; _mc.port2.postMessage(0); });
  $('btnCheck').onclick = () => { if (S.checking) { S.checking = false; return; } checkProgram(); };
  async function checkProgram() {
    if (!S.res) return; stopPlay(); if (!S.baselineDone) baseline();
    S.checking = true; S.hits = []; $('btnCheck').textContent = 'Stop check'; $('alarm').hidden = true;
    const moves = S.res.moves, seen = new Set(), t0 = performance.now(); let slice = performance.now(), steps = 0;
    const clr = Math.max(0, +(($('nearClr') || {}).value) || 0), nearAt = new Map(); S.near = [];
    const STEP = 4.0, STEP_B = 3.0;
    for (let i = 0; i < moves.length && S.checking; i++) {
      const mv = moves[i];
      if ((mv.k !== 'R' && mv.k !== 'F') || !mv.a) continue;
      showTool(mv.t); M.setPalletOnTable((mv.pal || 1) - 1); M.setGroup('TSET', mv.ts ? 120 : 0);
      const d = Math.max(Math.abs(mv.m[0] - mv.a[0]), Math.abs(mv.m[1] - mv.a[1]), Math.abs(mv.m[2] - mv.a[2])), n = Math.max(1, Math.ceil(d / STEP), Math.ceil(Math.abs(mv.m[3] - mv.a[3]) / STEP_B));
      for (let k = 1; k <= n; k++) {
        const f = k / n; M.setAxesFast(mv.a[0] + (mv.m[0] - mv.a[0]) * f, mv.a[1] + (mv.m[1] - mv.a[1]) * f, mv.a[2] + (mv.m[2] - mv.a[2]) * f, mv.a[3] + (mv.m[3] - mv.a[3]) * f);
        steps++;
        for (const h of checkPose(mv.k === 'F')) {
          const key = mv.file + ':' + mv.li + ':' + h.text; if (seen.has(key)) continue; seen.add(key);
          S.hits.push({ sev: 'hit', code: 'COLLISION', text: h.text + (mv.k === 'R' ? '  (in rapid)' : ''), file: mv.file, li: mv.li, move: i, f });
        }
        if (mv.k === 'R' && clr > 0) { const nm = nearPose(clr), key = mv.file + ':' + mv.li; if (nm && (!nearAt.has(key) || nm.d < nearAt.get(key).d)) { const w = { sev: 'warn', code: 'NEAR MISS ' + nm.d.toFixed(1) + ' mm', text: nm.text + '  (rapid, clearance ' + clr + ' mm)', file: mv.file, li: mv.li, move: i, f, d: nm.d }; if (nearAt.has(key)) S.near[S.near.indexOf(nearAt.get(key))] = w; else S.near.push(w); nearAt.set(key, w); } }
      }
      if (performance.now() - slice > 40) { $('status').textContent = `Checking… ${Math.round(100 * i / moves.length)} %  (${S.hits.length} collisions so far)`; await breathe(); slice = performance.now(); }
      if (S.hits.length > 300) { S.hits.push({ sev: 'hit', code: 'COLLISION', text: 'More than 300 collisions - check stopped', move: i, file: mv.file, li: mv.li }); break; }
    }
    const done = S.checking; S.checking = false; S.checked = done; $('btnCheck').textContent = 'Check for collisions';
    $('status').textContent = `${done ? 'Checked' : 'Check stopped:'} ${steps.toLocaleString()} positions in ${((performance.now() - t0) / 1000).toFixed(1)} s - ${S.hits.length} collision${S.hits.length === 1 ? '' : 's'}`;
    renderMessages(); document.querySelector('#tabs button[data-tab=msgs]').click();
    S.toolShown = null; setTime(S.hits.length ? S.res.moves[S.hits[0].move].t0 + (S.res.moves[S.hits[0].move].d || 0) * (S.hits[0].f || 1) : S.time);
  }
  /** Save the 3D view as a PNG in the simulator's shots folder (w x h pixels). */
  window.SIM.savePicture = async function (name, w, h) {
    const c = M.canvas, cw = c.width, ch = c.height, pr = M.renderer.getPixelRatio();
    if (w && h) { M.holdSize = true; M.renderer.setPixelRatio(1); M.renderer.setSize(w, h, false); M.orbit.setAspect(w / h); }
    M.render(true);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (w && h) { M.holdSize = false; M.renderer.setPixelRatio(pr); M.renderer.setSize(cw / pr, ch / pr, false); M.orbit.setAspect(cw / ch); M.render(true); }
    // the simulator's own server (serve.py) writes it to its shots folder; inside Anvil there is none: download it
    // (the Anvil program asks where to save it)
    try { const r = await fetch('/save-shot/' + encodeURIComponent(name), { method: 'POST', body: blob }); if (r.ok) return await r.text(); } catch (e) { }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.png'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return name + '.png (downloaded)';
  };
  $('btnShot').onclick = async () => { const n = 'view_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14); $('status').textContent = 'Picture saved: ' + await window.SIM.savePicture(n, 2400, 1500); };
  window.SIM.checkProgram = checkProgram; window.SIM.checkPose = checkPose; window.SIM.setTime = setTime; window.SIM.run = run; window.SIM.setView = setView;
  setTimeout(() => { const r0 = M.canvas.getBoundingClientRect(); M.pointUnder(r0.left + 4, r0.top + 4);      // warm up the pick so the first zoom has no hitch
    baseline(); $('status').textContent = $('status').textContent || 'Ready - open the NC files of a job.'; }, 50);
  jogReadout(); fixturesChanged();
})();
