import * as path from 'path'
import * as fs from 'fs'
import { getTelmiOSCategoriesPath } from './TelmiOSPath.js'
import { createPathDirectories, rmDirectory } from './Files.js'
import { stringNormalizeFileName } from './Strings.js'

const
  getCategoriesConfigPath = (drive) => path.join(getTelmiOSCategoriesPath(drive), 'config.json'),

  categoryNameToDir = (categoryName) => {
    const normalized = stringNormalizeFileName(categoryName || '').trim().replace(/\s+/g, '_')
    return (normalized || 'category').substring(0, 48)
  },

  readRawCategoriesConfig = (drive) => {
    const cfgPath = getCategoriesConfigPath(drive)
    if (!fs.existsSync(cfgPath)) {
      return {}
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath).toString('utf8'))
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch (e) {
      return {}
    }
  },

  readTelmiOSCategories = (drive, storyCategories = []) => {
    const
      catRoot = getTelmiOSCategoriesPath(drive),
      config = readRawCategoriesConfig(drive),
      counts = {}

    for (const c of storyCategories) {
      if (typeof c === 'string' && c.trim() !== '') {
        counts[c] = (counts[c] || 0) + 1
      }
    }

    const allNames = Array.from(new Set([...Object.keys(config), ...Object.keys(counts)]))
      .sort((a, b) => a.localeCompare(b, 'fr'))

    return allNames.map((name) => {
      const
        entry = config[name] && typeof config[name] === 'object' ? config[name] : {},
        dir = typeof entry.dir === 'string' && entry.dir.trim() !== '' ? entry.dir : categoryNameToDir(name),
        catDir = path.join(catRoot, dir),
        imgPath = path.join(catDir, 'title.png'),
        audioPath = path.join(catDir, 'title.mp3'),
        hasImage = fs.existsSync(imgPath),
        hasAudio = fs.existsSync(audioPath)

      return {
        name,
        dir,
        label: typeof entry.label === 'string' ? entry.label : '',
        grouped: Boolean(entry.grouped),
        count: counts[name] || 0,
        hasImage,
        image: hasImage ? 'file://' + imgPath.replaceAll('\\', '/') + '?t=' + fs.statSync(imgPath).mtimeMs : null,
        hasAudio,
        audio: hasAudio ? 'file://' + audioPath.replaceAll('\\', '/') + '?t=' + fs.statSync(audioPath).mtimeMs : null
      }
    })
  },

  saveTelmiOSCategories = (drive, categoriesList) => {
    const
      cfgPath = getCategoriesConfigPath(drive),
      nextConfig = {}

    for (const item of categoriesList) {
      if (!item || typeof item.name !== 'string' || item.name.trim() === '') {
        continue
      }
      const dir = typeof item.dir === 'string' && item.dir.trim() !== '' ? item.dir : categoryNameToDir(item.name)
      const label = typeof item.label === 'string' ? item.label.trim() : ''
      nextConfig[item.name] = {
        grouped: Boolean(item.grouped),
        dir,
        ...(label !== '' ? {label} : {})
      }
      if (item.grouped) {
        createPathDirectories(path.join(getTelmiOSCategoriesPath(drive), dir))
      }
    }

    fs.writeFileSync(cfgPath, JSON.stringify(nextConfig, null, 2))
    return nextConfig
  },

  deleteTelmiOSCategory = (drive, categoryName) => {
    const
      cfgPath = getCategoriesConfigPath(drive),
      config = readRawCategoriesConfig(drive),
      entry = config[categoryName] && typeof config[categoryName] === 'object' ? config[categoryName] : null,
      dir = entry && typeof entry.dir === 'string' && entry.dir.trim() !== '' ? entry.dir : categoryNameToDir(categoryName)

    if (Object.prototype.hasOwnProperty.call(config, categoryName)) {
      delete config[categoryName]
      fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2))
    }

    const
      isSafeSegment = Boolean(dir) && dir !== '.' && dir !== '..' && !dir.includes('/') && !dir.includes('\\') && !dir.includes('..'),
      isStillReferenced = Object.values(config).some((c) => c && typeof c === 'object' && c.dir === dir)

    if (isSafeSegment && !isStillReferenced) {
      rmDirectory(path.join(getTelmiOSCategoriesPath(drive), dir))
    }

    return config
  }

export {
  getCategoriesConfigPath,
  categoryNameToDir,
  readRawCategoriesConfig,
  readTelmiOSCategories,
  saveTelmiOSCategories,
  deleteTelmiOSCategory
}
