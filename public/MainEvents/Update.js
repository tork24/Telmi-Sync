import { app, ipcMain } from 'electron'
import { getLatestRelease, TELMI_SYNC_REPOSITORY } from './Helpers/Releases.js'
import { isNewerVersion } from './Helpers/Version.js'

function mainEventUpdate (mainWindow) {
  ipcMain.on('app-version-get', () => {
    mainWindow.webContents.send('app-version', app.getVersion())
  })

  ipcMain.on(
    'check-update',
    async () => {
      const lts = await getLatestRelease(TELMI_SYNC_REPOSITORY)
      if (lts === null || !isNewerVersion(app.getVersion(), lts.tag_name)) {
        return
      }
      mainWindow.webContents.send('check-update-data', lts.html_url)
    }
  )
}

export default mainEventUpdate
