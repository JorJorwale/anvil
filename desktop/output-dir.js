// output-dir.js — where Anvil's own Desktop folder is on this PC: %USERPROFILE%\Desktop\Anvil (the shop PC), else the Anvil
// folder of a Desktop that Windows keeps in OneDrive (%OneDrive%\Desktop\Anvil, the home PC). The build scripts (release.js,
// stage.js, native/collect.js, native/electron-check.js) and anvil/headless/occt.js put and look for the releases (Releases)
// and the native engine (Native) under it. The app itself (main.js) asks Windows for the Desktop instead.
// Until 2026-12-02 these were Desktop\Output\Anvil Releases and Desktop\Output\Anvil Native.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
module.exports = function outputDir() {
  const h = os.homedir();
  const c = [path.join(h, 'Desktop'), process.env.OneDrive && path.join(process.env.OneDrive, 'Desktop'), path.join(h, 'OneDrive', 'Desktop')]
    .filter(Boolean).map((d) => path.join(d, 'Anvil'));
  return c.find((d) => fs.existsSync(d)) || c[0];
};
