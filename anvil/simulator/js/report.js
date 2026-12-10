/* Pre-run report: one printable page for the machinist, opened in a new tab from a Blob URL.
   Reads only what app.js already keeps in window.SIM.S (files, res, tools, hits, stockHits, stocks). */
(function () {
  'use strict';
  const IN = 25.4;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtT = s => { s = Math.max(0, s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = Math.floor(s % 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

  function build() {
    const SIM = window.SIM, S = SIM && SIM.S;
    if (!S || !S.res) return null;
    const r = S.res, inch = (document.getElementById('unitSel') || {}).value === 'inch', u = inch ? IN : 1, un = inch ? 'in' : 'mm', dp = inch ? 4 : 3;
    const where = m => (m.file != null && m.file >= 0 && S.files[m.file]) ? `${S.files[m.file].name} line ${m.li + 1}` : '';
    const all = r.messages.concat(S.hits || [], S.stockHits || [], S.near || []);
    const order = { hit: 0, alarm: 1, warn: 2, info: 3 };
    all.sort((a, b) => ((order[a.sev] ?? 9) - (order[b.sev] ?? 9)) || (a.move - b.move));
    const isNear = m => /^NEAR MISS/i.test(m.code || '');
    const bad = all.filter(m => !isNear(m) && (m.sev === 'hit' || m.sev === 'alarm' || /RAPID INTO STOCK|HOLDER INTO STOCK|COLLISION|OVER.?TRAVEL/i.test(m.code || '')));
    const warns = all.filter(m => !bad.includes(m) && (m.sev === 'warn' || isNear(m)));
    const nNear = warns.filter(isNear).length;
    const used = [...r.toolsUsed.keys()].sort((a, b) => a - b);
    const assumed = used.filter(t => S.tools[t] && S.tools[t].lenAssumed);
    const why = [];
    let verdict = 'PASS';
    if (bad.length) { verdict = 'FAIL'; why.push(`${bad.length} collision / alarm / rapid- or holder-into-stock message${bad.length > 1 ? 's' : ''}`); }
    else {
      if (warns.length) { verdict = 'CHECK'; why.push(`${warns.length} warning${warns.length > 1 ? 's' : ''}` + (nNear ? ` (${nNear} near miss${nNear > 1 ? 'es' : ''})` : '')); }
      if (assumed.length) { verdict = 'CHECK'; why.push(`gauge length assumed for T${assumed.join(', T')}`); }
      if (!S.checked) { verdict = 'CHECK'; why.push('collision check has not been run'); }
    }
    if (verdict === 'PASS') why.push('no alarms, collisions or warnings; all gauge lengths real' + (S.checked ? '; collision check run' : ''));

    const main = r.main ? `O${String(r.main.o || 0).padStart(4, '0')} ${r.main.title || ''}` : '(none)';
    const progs = (S.ctl && S.ctl.programs || []).map(p => `O${String(p.o || 0).padStart(4, '0')} ${esc(p.title || '')}${S.files[p.file] ? ' <small>(' + esc(S.files[p.file].name) + ')</small>' : ''}`);
    const toolRows = used.map(t => {
      const x = S.tools[t] || {};
      return `<tr><td>T${t}</td><td class="l">${esc(x.desc || '')}</td><td>${x.dia != null ? (x.dia / u).toFixed(dp) : ''}${x.diaAssumed ? ' <i>assumed</i>' : ''}</td>` +
        `<td>${x.length != null ? (x.length / u).toFixed(dp) : ''}</td><td class="${x.lenAssumed ? 'warn' : ''}">${x.lenAssumed ? 'ASSUMED' : 'real'}</td></tr>`;
    }).join('');
    const byProg = new Set(r.offsetsSetByProgram || []);
    const offRows = (r.offsetsUsed || []).slice().sort((a, b) => a.idx - b.idx).map(o =>
      `<tr><td>${esc(o.name)}</td>${[0, 1, 2].map(k => `<td>${(o.v[k] / u).toFixed(dp)}</td>`).join('')}<td>${(+o.v[3]).toFixed(3)}</td><td class="l">${byProg.has(o.name) ? 'set in program' : S.setup.length ? 'from control file / typed' : 'typed in simulator'}</td></tr>`).join('');
    const msgRows = bad.concat(warns).map(m => `<tr class="${m.sev}"><td>${esc(m.sev.toUpperCase())}</td><td>${esc(m.code)}</td><td class="l">${esc(m.text)}</td><td class="l">${esc(where(m))}</td></tr>`).join('');
    let stock = '';
    const cut = (S.stocks || []).some(s => { try { return s.st.volume() < s.v0 - 1e-6; } catch (e) { return false; } });
    if (cut || (S.stockHits || []).length) {
      const rows = S.stocks.map(s => { let v = null; try { v = s.st.volume(); } catch (e) { /* not cut */ } return `<tr><td class="l">${esc(s.label)}</td><td>${(s.v0 / IN ** 3).toFixed(2)}</td><td>${v != null ? (v / IN ** 3).toFixed(2) : ''}</td><td>${v != null && s.v0 ? (100 * (s.v0 - v) / s.v0).toFixed(1) + ' %' : ''}</td></tr>`; }).join('');
      const nR = (S.stockHits || []).filter(h => h.code === 'RAPID INTO STOCK').length, nH = (S.stockHits || []).filter(h => h.code === 'HOLDER INTO STOCK').length;
      stock = `<h2>Stock</h2><p>${nR ? `<b class="bad">${nR} rapid${nR > 1 ? 's' : ''} into stock</b>` : 'No rapid into stock found'}${nH ? `, <b class="bad">${nH} holder${nH > 1 ? 's' : ''} into stock</b>` : ', no holder into stock'} (stock cut to the end of the program only if "Cut whole program" was run).</p>` +
        `<table><tr><th class="l">Block</th><th>Stock in³</th><th>Left in³</th><th>Removed</th></tr>${rows}</table>`;
    }
    const col = { PASS: '#1a7f37', CHECK: '#b07800', FAIL: '#c62828' }[verdict];
    const now = new Date();
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pre-run report ${esc(main)}</title><style>
body{font:13px/1.4 Segoe UI,Arial,sans-serif;margin:24px;color:#111}h1{margin:0 0 4px;font-size:20px}h2{font-size:15px;margin:18px 0 6px;border-bottom:1px solid #999}
.v{font-size:34px;font-weight:700;color:#fff;background:${col};padding:6px 16px;display:inline-block;border-radius:4px}.why{margin:6px 0 0}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:3px 6px;text-align:right;vertical-align:top}th{background:#eee}.l{text-align:left}
tr.hit td,tr.alarm td{background:#fde2e2}tr.warn td,td.warn{background:#fff4cc}.bad{color:#c62828}small{color:#555}.meta td{border:none;text-align:left;padding:1px 8px 1px 0}
@media print{button{display:none}body{margin:10mm}}</style></head><body>
<button onclick="print()" style="float:right">Print</button>
<h1>NHP 5000 pre-run report</h1><div class="v">${verdict}</div><p class="why">${esc(why.join('; '))}.</p>
<table class="meta"><tr><td><b>Main program</b></td><td>${esc(main)}</td></tr><tr><td><b>Cycle time</b></td><td>${fmtT(r.time)} (simulated)</td></tr>
<tr><td><b>Moves</b></td><td>${r.moves.length.toLocaleString()}</td></tr><tr><td><b>Collision check</b></td><td>${S.checked ? 'run' : '<b class="bad">not run</b>'}</td></tr>
<tr><td><b>Files</b></td><td>${S.files.map(f => esc(f.name)).join(', ')}${S.setup.length ? ' &nbsp;<small>set-up: ' + S.setup.map(f => esc(f.name)).join(', ') + '</small>' : ''}</td></tr>
<tr><td><b>Programs loaded</b></td><td>${progs.join('<br>') || '-'}</td></tr><tr><td><b>Made</b></td><td>${now.toLocaleString()}</td></tr></table>
<h2>Tools used (${used.length})</h2><table><tr><th>T</th><th class="l">Description</th><th>Dia ${un}</th><th>Gauge length ${un}</th><th>Length</th></tr>${toolRows || '<tr><td colspan="5" class="l">none</td></tr>'}</table>
<h2>Work offsets used</h2><table><tr><th>Offset</th><th>X ${un}</th><th>Y ${un}</th><th>Z ${un}</th><th>B deg</th><th class="l">Source</th></tr>${offRows || '<tr><td colspan="6" class="l">The program has not selected a work offset.</td></tr>'}</table>
<h2>Alarms, collisions, stock hits, warnings (${bad.length + warns.length})</h2><table><tr><th>Level</th><th>Code</th><th class="l">Message</th><th class="l">Where</th></tr>${msgRows || '<tr><td colspan="4" class="l">None.</td></tr>'}</table>
${stock}
<p><small>Simulator result only: prove out at the machine with single block and reduced rapid.</small></p></body></html>`;
  }

  function open() {
    const html = build();
    if (!html) { alert('Load and run a program first.'); return; }
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  window.SIMReport = { build, open };
  const b = document.getElementById('btnReport');
  if (b) b.onclick = open;
})();
