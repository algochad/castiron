#!/usr/bin/env node
/**
 * Pi Desktop postinstall — patches a dependency and verifies that Electron's
 * binary was actually placed on disk.
 *
 * Steps:
 *   0. Patch parakeet.js's tokenizer so voice dictation keeps spaces before
 *      non-Latin words (see scripts/patch-parakeet-tokenizer.js).
 *   1. Verify the Electron binary was actually placed in
 *      node_modules/electron/dist. If the download was silently skipped,
 *      automatically re-run Electron's own install.js. If that still
 *      doesn't work, surface a clear error with next steps.
 */

const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const { patchParakeetTokenizer } = require('./patch-parakeet-tokenizer')

const ROOT = path.resolve(__dirname, '..')

function log(msg) {
  console.log(`[postinstall] ${msg}`)
}

function verifyElectronBinary() {
  const pathTxt = path.join(ROOT, 'node_modules', 'electron', 'path.txt')
  const distDir = path.join(ROOT, 'node_modules', 'electron', 'dist')

  if (fs.existsSync(pathTxt) && fs.existsSync(distDir)) {
    log('electron binary present')
    return
  }

  log('electron binary missing — re-running electron/install.js')
  const installJs = path.join(ROOT, 'node_modules', 'electron', 'install.js')
  if (!fs.existsSync(installJs)) {
    console.error('[postinstall] electron package not installed at all; run `npm install electron` and retry')
    process.exit(1)
  }

  const result = spawnSync(process.execPath, [installJs], {
    cwd: path.dirname(installJs),
    stdio: 'inherit',
  })

  if (result.status !== 0 || !fs.existsSync(pathTxt)) {
    console.error('')
    console.error('[postinstall] electron binary still missing after install.js retry.')
    console.error('Common causes:')
    console.error('  - Antivirus blocking the extraction (add the repo and ~/AppData/Local/electron to exclusions)')
    console.error('  - Corporate proxy blocking github.com (set ELECTRON_MIRROR to your internal mirror)')
    console.error('  - Disk space or permission issues')
    console.error('')
    console.error('Manual recovery:')
    console.error('  cd node_modules/electron && node install.js')
    process.exit(1)
  }

  log('electron binary downloaded and extracted')
}

patchParakeetTokenizer(ROOT, log)
verifyElectronBinary()
