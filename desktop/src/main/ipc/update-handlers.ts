import { ipcMain, app } from 'electron'
import type { UpdateCheckResult } from '../../shared/ipc-contracts'
import { IPC_CHANNELS } from '../../shared/ipc-contracts'

// CastIron Desktop does not publish its own release feed yet. Never point the
// updater at upstream Pi Desktop releases: those are a different application.

/** Check GitHub releases (including prereleases) for a version newer than this build. */
async function checkForUpdate(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  return { updateAvailable: false, currentVersion, latestVersion: currentVersion, url: '' }
}

export function registerUpdateHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.UPDATE_CHECK, async (): Promise<UpdateCheckResult> => {
    return checkForUpdate()
  })
}
