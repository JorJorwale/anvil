# Machine simulator (DN Solutions NHP 5000 horizontal)

Opened from **Tools ▸ Machine Simulator ▸ DN NHP 5000…** (its own window in the Anvil program, its own tab in the
browser). It reads the Fanuc programs of a pallet job (main program and every sub it calls), plays them on a 3D model
of the machine, cuts the stock, finds op 1 / op 2, and checks for collisions with the machine, the tombstone and the
fixtures. The page and scripts here are standalone: they share only `../vendor/three.min.js` with Anvil.

- `index.html`, `css/`, `js/` - the page. `js/fanuc.js` is the interpreter (also runs in Node), `stock.js` the material
  removal, `ops.js` op 1 / op 2, `collide.js` the collision test, `scene.js` the machine model, `app.js` the UI,
  `report.js` the pre-run report.
- `machine/`, `samples/`, `fixtures/` - data, **not in git** (built from the shop's own files and the machine manual).
  Fetch them once with `powershell -ExecutionPolicy Bypass -File anvil\simulator\get-data.ps1`; the installer
  (`desktop/stage.js`) bundles them when they are here. Without `machine/` the page says the machine data is missing.
- `tests/` - `node anvil/simulator/tests/run_all.js` (interpreter, cutter comp, stock, op 1 / op 2, holder check;
  `test_ops` needs `samples/`).

How it is used, its limits, and how the machine data is rebuilt from the SolidWorks model: the README of the source
project (`Desktop\Output\Simulators\DN NHP5000 HMC\README.md`), where the build tools (`tools\`, `fixtures\`) stay.
