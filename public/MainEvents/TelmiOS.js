import {dialog, ipcMain} from 'electron'
import * as drivelist from 'drivelist'
import {parseTelmiOSAutorun} from './Helpers/InfFiles.js'
import {readTelmiOSParameters, saveTelmiOSParameters} from './Helpers/TelmiOS.js'
import {getLatestRelease, TELMI_OS_REPOSITORY} from './Helpers/Releases.js'
import {isFlamVersion, isNewerVersion, versionObjectToString} from './Helpers/Version.js'
import {readTelmiOSCategories, saveTelmiOSCategories, deleteTelmiOSCategory, categoryNameToDir} from './Helpers/TelmiOSCategories.js'
import {readStories} from './Helpers/Stories.js'
import {getTelmiOSStoriesPath} from './Helpers/TelmiOSPath.js'
import runProcess from './Processes/RunProcess.js'
import * as path from 'path'
import * as fs from 'fs'

// Replaces the `diskusage` native module: fs.statfs ships with Node since 18.15
// and returns the same figures, with nothing to compile against the ABI.
function checkDiskUsage(drive) {
  const {bsize, blocks, bfree, bavail} = fs.statfsSync(drive)
  return {total: blocks * bsize, free: bfree * bsize, available: bavail * bsize}
}

function mainEventTelmiOS(mainWindow) {
  const checkUsbDevices = async () => {
    const drives = (await drivelist.list()).reduce((acc, d) => [...acc, ...d.mountpoints.map((p) => p.path)], [])

    for (const drive of drives) {
      const telmiOS = parseTelmiOSAutorun(drive)
      if (telmiOS !== null) {
        mainWindow.webContents.send('telmios-data', readTelmiOSParameters({drive, telmiOS}))
        return
      }
    }

    mainWindow.webContents.send('telmios-data', null)
  }

  setInterval(checkUsbDevices, 5000)
  setTimeout(checkUsbDevices, 500)

  ipcMain.on(
    'telmios-disklist',
    async (event) => {
      mainWindow.webContents.send(
        'telmios-disklist-data',
        (await drivelist.list())
          .filter((d) => d.isRemovable && d.partitionTableType !== null)
          .reduce((acc, d) => [...acc, ...d.mountpoints.map((p) => ({name: d.description, drive: p.path, size: d.size}))], [])
      )
    }
  )

  ipcMain.on(
    'telmios-diskusage',
    async (event, telmiDevice) => mainWindow.webContents.send('telmios-diskusage-data', telmiDevice !== null ? checkDiskUsage(telmiDevice.drive) : null)
  )

  ipcMain.on('telmios-save-parameters', async (event, telmiDevice) => saveTelmiOSParameters(telmiDevice))

  ipcMain.on(
    'telmios-check-update',
    async (event, telmiDevice) => {
      if (!telmiDevice || !telmiDevice.drive) {
        return
      }
      try {
        const lts = await getLatestRelease(TELMI_OS_REPOSITORY)
        if (lts === null) {
          mainWindow.webContents.send('telmios-check-update-data', {hasUpdate: false})
          return
        }
        const
          currentObj = telmiDevice.telmiOS.version,
          hasUpdate = isNewerVersion(currentObj, lts.tag_name),
          isFlamMigration = !isFlamVersion(currentObj) && isFlamVersion(lts.tag_name)

        mainWindow.webContents.send('telmios-check-update-data', {
          hasUpdate,
          isFlamMigration,
          currentVersion: versionObjectToString(currentObj),
          latestVersion: versionObjectToString(lts.tag_name)
        })
      } catch (e) {
        mainWindow.webContents.send('telmios-check-update-data', {hasUpdate: false})
      }
    }
  )

  const sendTelmiOSCategories = (telmiDevice) => {
    if (!telmiDevice || !telmiDevice.drive) {
      mainWindow.webContents.send('telmios-categories-data', [])
      return
    }
    const list = readStories(getTelmiOSStoriesPath(telmiDevice.drive))
    const storyCategories = list.stories.map((s) => s.category).filter(Boolean)
    mainWindow.webContents.send('telmios-categories-data', readTelmiOSCategories(telmiDevice.drive, storyCategories))
  }

  ipcMain.on(
    'telmios-categories-get',
    async (event, telmiDevice) => sendTelmiOSCategories(telmiDevice)
  )

  ipcMain.on(
    'telmios-categories-save',
    async (event, telmiDevice, categoriesList, changedName) => {
      if (!telmiDevice || !telmiDevice.drive || !Array.isArray(categoriesList)) {
        return
      }
      try {
        saveTelmiOSCategories(telmiDevice.drive, categoriesList)
        mainWindow.webContents.send('telmios-category-action-status', {
          type: 'save',
          status: 'success',
          categoryName: changedName || ''
        })
      } catch (e) {
        const msg = (e && e.message) ? e.message : 'telmios-category-save-error'
        mainWindow.webContents.send('telmios-category-action-status', {
          type: 'save',
          status: 'error',
          categoryName: changedName || '',
          message: msg
        })
      }
    }
  )

  ipcMain.on(
    'telmios-category-delete',
    async (event, telmiDevice, category) => {
      if (!telmiDevice || !telmiDevice.drive || !category || !category.name) {
        return
      }
      const list = readStories(getTelmiOSStoriesPath(telmiDevice.drive))
      if (list.stories.some((s) => s.category === category.name)) {
        mainWindow.webContents.send('telmios-category-action-status', {
          type: 'delete',
          status: 'error',
          categoryName: category.name,
          message: 'telmios-category-delete-error'
        })
        return
      }
      try {
        deleteTelmiOSCategory(telmiDevice.drive, category.name)
        sendTelmiOSCategories(telmiDevice)
        mainWindow.webContents.send('telmios-category-action-status', {
          type: 'delete',
          status: 'success',
          categoryName: category.name
        })
      } catch (e) {
        const msg = (e && e.message) ? e.message : 'telmios-category-delete-error'
        mainWindow.webContents.send('telmios-category-action-status', {
          type: 'delete',
          status: 'error',
          categoryName: category.name,
          message: msg
        })
      }
    }
  )

  ipcMain.on(
    'telmios-category-set-image',
    async (event, telmiDevice, category) => {
      if (!telmiDevice || !telmiDevice.drive || !category) {
        return
      }
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: [{name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp']}]
      })
      if (result.canceled || !result.filePaths.length) {
        return
      }
      const
        dir = category.dir || categoryNameToDir(category.name),
        errorKey = 'telmios-category-image-error'
      let succeeded = false
      let errored = false

      mainWindow.webContents.send('telmios-category-action-status', {
        type: 'image',
        status: 'running',
        categoryName: category.name
      })

      runProcess(
        mainWindow,
        path.join('TelmiOS', 'CategorySetImage.js'),
        [telmiDevice.drive, dir, result.filePaths[0]],
        () => {
          succeeded = true
          sendTelmiOSCategories(telmiDevice)
          mainWindow.webContents.send('telmios-category-action-status', {
            type: 'image',
            status: 'success',
            categoryName: category.name
          })
        },
        () => {},
        (error) => {
          errored = true
          const msg = (error && String(error).trim()) || errorKey
          mainWindow.webContents.send('telmios-category-action-status', {
            type: 'image',
            status: 'error',
            categoryName: category.name,
            message: msg
          })
          mainWindow.webContents.send('error-warning', {title: errorKey, message: msg})
        },
        () => {
          if (!succeeded && !errored) {
            mainWindow.webContents.send('telmios-category-action-status', {
              type: 'image',
              status: 'error',
              categoryName: category.name,
              message: 'telmios-category-process-stopped'
            })
            mainWindow.webContents.send('error-warning', {title: errorKey, message: 'telmios-category-process-stopped'})
          }
          sendTelmiOSCategories(telmiDevice)
        }
      )
    }
  )

  ipcMain.on(
    'telmios-category-set-audio',
    async (event, telmiDevice, category) => {
      if (!telmiDevice || !telmiDevice.drive || !category) {
        return
      }
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: [{name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a']}]
      })
      if (result.canceled || !result.filePaths.length) {
        return
      }
      const
        dir = category.dir || categoryNameToDir(category.name),
        errorKey = 'telmios-category-audio-error'
      let succeeded = false
      let errored = false

      mainWindow.webContents.send('telmios-category-action-status', {
        type: 'audio',
        status: 'running',
        categoryName: category.name
      })

      runProcess(
        mainWindow,
        path.join('TelmiOS', 'CategorySetAudio.js'),
        [telmiDevice.drive, dir, result.filePaths[0]],
        () => {
          succeeded = true
          sendTelmiOSCategories(telmiDevice)
          mainWindow.webContents.send('telmios-category-action-status', {
            type: 'audio',
            status: 'success',
            categoryName: category.name
          })
        },
        () => {},
        (error) => {
          errored = true
          const msg = (error && String(error).trim()) || errorKey
          mainWindow.webContents.send('telmios-category-action-status', {
            type: 'audio',
            status: 'error',
            categoryName: category.name,
            message: msg
          })
          mainWindow.webContents.send('error-warning', {title: errorKey, message: msg})
        },
        () => {
          if (!succeeded && !errored) {
            mainWindow.webContents.send('telmios-category-action-status', {
              type: 'audio',
              status: 'error',
              categoryName: category.name,
              message: 'telmios-category-process-stopped'
            })
            mainWindow.webContents.send('error-warning', {title: errorKey, message: 'telmios-category-process-stopped'})
          }
          sendTelmiOSCategories(telmiDevice)
        }
      )
    }
  )

  ipcMain.on(
    'telmios-category-generate-audio',
    async (event, telmiDevice, category) => {
      if (!telmiDevice || !telmiDevice.drive || !category) {
        return
      }
      const
        dir = category.dir || categoryNameToDir(category.name),
        spokenText = (typeof category.label === 'string' && category.label.trim() !== '') ? category.label.trim() : category.name,
        errorKey = 'telmios-category-audio-error'
      let succeeded = false
      let errored = false

      mainWindow.webContents.send('telmios-category-action-status', {
        type: 'audio',
        status: 'running',
        categoryName: category.name
      })

      runProcess(
        mainWindow,
        path.join('TelmiOS', 'CategoryGenerateAudio.js'),
        [telmiDevice.drive, spokenText, dir],
        () => {
          succeeded = true
          sendTelmiOSCategories(telmiDevice)
          mainWindow.webContents.send('telmios-category-action-status', {
            type: 'audio',
            status: 'success',
            categoryName: category.name
          })
        },
        () => {},
        (error) => {
          errored = true
          const msg = (error && String(error).trim()) || errorKey
          mainWindow.webContents.send('telmios-category-action-status', {
            type: 'audio',
            status: 'error',
            categoryName: category.name,
            message: msg
          })
          mainWindow.webContents.send('error-warning', {title: errorKey, message: msg})
        },
        () => {
          if (!succeeded && !errored) {
            mainWindow.webContents.send('telmios-category-action-status', {
              type: 'audio',
              status: 'error',
              categoryName: category.name,
              message: 'telmios-category-process-stopped'
            })
            mainWindow.webContents.send('error-warning', {title: errorKey, message: 'telmios-category-process-stopped'})
          }
          sendTelmiOSCategories(telmiDevice)
        }
      )
    }
  )

  ipcMain.on(
    'telmios-update',
    async (event, telmiDevice) => {
      if (telmiDevice === undefined || telmiDevice === null) {
        return
      }

      runProcess(
        mainWindow,
        path.join('TelmiOS', 'Update.js'),
        [telmiDevice.drive],
        () => {},
        (message, current, total) => {
          mainWindow.webContents.send('telmios-update-task', 'telmios-update', message, current, total)
        },
        (error) => {
          mainWindow.webContents.send('telmios-update-error', 'telmios-update', error)
        },
        () => {
          mainWindow.webContents.send('telmios-update-task', '', '', 0, 0)
          checkUsbDevices()
        }
      )
    }
  )

  ipcMain.on(
    'telmios-eject',
    async (event, telmiDevice) => {
      if (telmiDevice === undefined || telmiDevice === null) {
        return
      }
      runProcess(
        mainWindow,
        path.join('TelmiOS', 'Eject.js'),
        [telmiDevice.drive],
        () => {},
        (message, current, total) => {
          mainWindow.webContents.send('telmios-eject-task', 'telmios-eject', message, current, total)
        },
        (error) => {
          mainWindow.webContents.send('telmios-eject-error', 'telmios-eject', error)
        },
        () => {
          mainWindow.webContents.send('telmios-eject-task', '', '', 0, 0)
          checkUsbDevices()
        }
      )
    }
  )

  ipcMain.on(
    'telmios-cardmaker',
    async (event, drive) => {
      if (drive === undefined || drive === null) {
        return
      }
      runProcess(
        mainWindow,
        path.join('TelmiOS', 'CardMaker.js'),
        [drive.drive],
        () => {},
        (message, current, total) => {
          mainWindow.webContents.send('telmios-cardmaker-task', 'telmios-cardmaker', message, current, total)
        },
        (error) => {
          mainWindow.webContents.send('telmios-cardmaker-error', 'telmios-cardmaker', error)
        },
        () => {
          mainWindow.webContents.send('telmios-cardmaker-task', '', '', 0, 0)
          checkUsbDevices()
        }
      )
    }
  )
}

export default mainEventTelmiOS
