import * as path from 'path'
import { createPathDirectories } from './Files.js'

const
  getTelmiOSStoriesPath = (usbPath) => {
    const storiesPath = path.join(usbPath, 'Stories')
    createPathDirectories(storiesPath)
    return storiesPath
  },
  getTelmiOSMusicPath = (usbPath) => {
    const musicPath = path.join(usbPath, 'Music')
    createPathDirectories(musicPath)
    return musicPath
  },
  getTelmiOSCategoriesPath = (usbPath) => {
    const categoriesPath = path.join(usbPath, 'Categories')
    createPathDirectories(categoriesPath)
    return categoriesPath
  }

export { getTelmiOSMusicPath, getTelmiOSStoriesPath, getTelmiOSCategoriesPath }
