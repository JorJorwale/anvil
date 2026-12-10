// Runs every regression check in this folder:   node tests\run_all.js
// Each test_*.js runs in its own node process; PASS = exit code 0. Prints PASS/FAIL per file, exits 1 if any failed.
// Add a file to the list below (or name it test_*.js - those are picked up automatically).
// Use  node tests\run_all.js -v  to see every file's own output, not only the failing ones.
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const dir = __dirname, verbose = process.argv.includes('-v');
const files = fs.readdirSync(dir).filter(f => /^test_.*\.js$/i.test(f)).sort();
let failed = 0; const t0 = Date.now();
for (const f of files) {
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: dir, encoding: 'utf8', timeout: 300000 });
  const pass = r.status === 0 && !r.error;
  if (!pass) failed++;
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  const last = out.split(/\r?\n/).filter(Boolean).pop() || '';
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${f.padEnd(24)} ${((Date.now() - t) / 1000).toFixed(1).padStart(6)} s   ${last.slice(0, 90)}`);
  if (!pass || verbose) {
    const lines = out.split(/\r?\n/);
    const show = verbose ? lines : lines.filter(l => /FAIL|Error|error|at .*\.js:\d+/.test(l)).slice(0, 40);
    for (const l of show) console.log('        ' + l);
    if (r.error) console.log('        ' + r.error.message);
  }
}
console.log(`\n${files.length - failed} of ${files.length} files passed  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
