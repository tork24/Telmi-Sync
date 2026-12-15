import * as fs from 'fs'
import * as path from 'path'
import {createPathDirectories, isDirectory, rmDirectory} from '../../Helpers/Files.js'
import {getStoriesPath, initTmpPath} from '../Helpers/AppPaths.js'
import {getTelmiSyncParams} from '../Helpers/TelmiSyncParams.js'
import {piperTTS} from '../BinFiles/PiperTTSCommand.js'
import {convertAudioToMp3} from '../BinFiles/FFmpegCommand.js'
import {createMetadataFile, generateDirNameStory} from '../../Helpers/Stories.js'
import {composeImage, decodeLif, encodePng, resizeImage} from './Helpers/LifFile.js'

// Lunii Flam stories (decrypted packs: main.lua, script/*.lua, img/*.lif, sounds/*.mp3, info.plain, uuid.bin).
// The Lua scripts are run as they are by Telmi OS (flam_reader.h + .tmp_update/res/flam/*.lua):
//   flam/main.lua, flam/script/*.lua : story scripts
//   images/**.png                    : img/**.lif converted to png (Flam resolution: 320x240)
//   audios/**.mp3                    : sounds/**.mp3
// title.png (Flam library cover), title.mp3 (title spoken by Piper), metadata.json and a minimal nodes.json
// are generated for the Telmi stories list.

const
  FLAM_CATEGORY = 'Flam',
  MAX_IMAGE_WIDTH = 640,
  MAX_IMAGE_HEIGHT = 480,

  listFiles = (dir) => {
    if (!fs.existsSync(dir)) {
      return []
    }
    return fs.readdirSync(dir, {encoding: 'utf8', recursive: true})
      .filter((f) => !isDirectory(path.join(dir, f)))
      .map((f) => f.replaceAll('\\', '/'))
  },

  stripNul = (buffer) => {
    let end = buffer.length
    while (end > 0 && buffer[end - 1] === 0) {
      end--
    }
    return buffer.subarray(0, end)
  },

  isValidUtf8 = (buffer) => {
    try {
      new TextDecoder('utf-8', {fatal: true}).decode(buffer)
      return true
    } catch (e) {
      return false
    }
  },

  // the Flam scripts are UTF-8 or Latin-1
  readText = (filePath) => {
    if (!fs.existsSync(filePath)) {
      return ''
    }
    const buffer = stripNul(fs.readFileSync(filePath))
    return isValidUtf8(buffer) ? buffer.toString('utf8') : buffer.toString('latin1')
  },

  readInfo = (srcPath, storyName) => {
    const lines = readText(path.join(srcPath, 'info.plain'))
      .split('\n')
      .map((l) => l.replaceAll('\0', '').trim())
    return {
      title: lines[0] || lines[1] || storyName || path.basename(srcPath),
      author: lines[3] || ''
    }
  },

  readUuid = (srcPath, title) => {
    const uuidPath = path.join(srcPath, 'uuid.bin')
    if (fs.existsSync(uuidPath)) {
      const hex = fs.readFileSync(uuidPath).toString('hex')
      if (hex.length === 32) {
        return [hex.substring(0, 8), hex.substring(8, 12), hex.substring(12, 16), hex.substring(16, 20), hex.substring(20)].join('-')
      }
      if (hex.length > 0) {
        return hex.substring(0, 36)
      }
    }
    return 'flam-' + Buffer.from(title).toString('hex').substring(0, 31)
  },

  // first "title-card" of the story: its image and its audio are used for the Telmi stories list
  findTitleCard = (srcPath) => {
    const
      scripts = [path.join(srcPath, 'main.lua'), ...listFiles(path.join(srcPath, 'script'))
        .filter((f) => /^branch_\d+\.lua$/.test(f))
        .sort()
        .map((f) => path.join(srcPath, 'script', f))],
      result = {img: null, audio: null}

    for (const script of scripts) {
      const
        content = readText(script),
        regexp = /load_module\(\s*["']title-card["']/g
      let match
      while ((match = regexp.exec(content)) !== null) {
        const
          segment = content.substring(match.index, match.index + 800),
          img = segment.match(/img\s*=\s*["']([^"']+)["']/),
          audio = segment.match(/audio\s*=\s*["']([^"']+)["']/)
        if (result.img === null && img !== null) {
          result.img = img[1]
        }
        if (result.audio === null && audio !== null && !/silence/i.test(audio[1])) {
          result.audio = audio[1]
        }
        if (result.img !== null && result.audio !== null) {
          return result
        }
      }
    }
    return result
  },

  // the cover of the Flam library (not used by the scripts): the album cover (512px, then high definition),
  // else the library thumbnail, else the title card image
  findCover = (lifFiles, titleCardImg) => {
    const
      rootFiles = lifFiles.filter((f) => !f.includes('/') && !/player_cover/i.test(f)),
      cover = [
        /512px/i,
        /couverture|cover_img|album|[-_]HD[-_.]/i,
        /^thumbnail(_v\d+)?\.lif$/i,
        /cover/i
      ].reduce((acc, regexp) => acc || rootFiles.find((f) => regexp.test(f)), undefined)
    if (cover !== undefined) {
      return cover
    }
    if (titleCardImg !== null && lifFiles.includes(titleCardImg)) {
      return titleCardImg
    }
    return null
  },

  // the name of the story spoken by the Telmi Sync voice (Piper): the Flam stories have no spoken title,
  // their title card sound is often a short jingle
  speakTitle = async (title, dstMp3) => {
    const
      params = getTelmiSyncParams(),
      ttsPath = initTmpPath('pipertts-flam'),
      jsonPath = path.join(ttsPath, 'tts.json'),
      wavPath = path.join(ttsPath, 'title.wav')
    fs.writeFileSync(jsonPath, JSON.stringify({text: title, output_file: wavPath}))
    await piperTTS(jsonPath, params.piper.voice, params.piper.speaker)
    await convertAudioToMp3(wavPath, dstMp3, true, false)
  },

  nextTick = () => new Promise((resolve) => setImmediate(resolve))

async function convert (srcPath, storyName) {
  process.stdout.write('*initialize*0*1*')

  const
    info = readInfo(srcPath, storyName),
    uuid = readUuid(srcPath, info.title),
    titleCard = findTitleCard(srcPath),
    srcImagesPath = path.join(srcPath, 'img'),
    srcSoundsPath = path.join(srcPath, 'sounds'),
    srcScriptPath = path.join(srcPath, 'script'),
    lifFiles = listFiles(srcImagesPath).filter((f) => f.toLowerCase().endsWith('.lif')),
    soundFiles = listFiles(srcSoundsPath),
    scriptFiles = listFiles(srcScriptPath).filter((f) => f.toLowerCase().endsWith('.lua')),
    coverFile = findCover(lifFiles, titleCard.img),
    dstPath = getStoriesPath(generateDirNameStory(info.title, uuid, undefined, FLAM_CATEGORY)),
    dstImagesPath = path.join(dstPath, 'images'),
    dstAudiosPath = path.join(dstPath, 'audios'),
    dstFlamPath = path.join(dstPath, 'flam'),
    total = lifFiles.length + soundFiles.length + scriptFiles.length + 2

  let index = 0

  rmDirectory(dstPath)
  createPathDirectories(dstImagesPath)
  createPathDirectories(dstAudiosPath)
  createPathDirectories(path.join(dstFlamPath, 'script'))

  // scripts (without the NUL padding of the decryption)
  for (const file of ['main.lua', 'info.plain']) {
    const srcFile = path.join(srcPath, file)
    if (fs.existsSync(srcFile)) {
      fs.writeFileSync(path.join(dstFlamPath, file), stripNul(fs.readFileSync(srcFile)))
    }
  }
  for (const file of scriptFiles) {
    process.stdout.write('*transferring-files*' + (index++) + '*' + total + '*')
    const dstFile = path.join(dstFlamPath, 'script', file)
    createPathDirectories(path.dirname(dstFile))
    fs.writeFileSync(dstFile, stripNul(fs.readFileSync(path.join(srcScriptPath, file))))
  }

  // audios
  for (const file of soundFiles) {
    process.stdout.write('*transferring-files*' + (index++) + '*' + total + '*')
    const dstFile = path.join(dstAudiosPath, file)
    createPathDirectories(path.dirname(dstFile))
    fs.copyFileSync(path.join(srcSoundsPath, file), dstFile)
  }

  // images
  let coverImage = null
  for (const file of lifFiles) {
    process.stdout.write('*converting-images*' + (index++) + '*' + total + '*')
    await nextTick()
    try {
      let image = decodeLif(fs.readFileSync(path.join(srcImagesPath, file)))
      if (file === coverFile) {
        coverImage = image
      }
      if (image.width > MAX_IMAGE_WIDTH || image.height > MAX_IMAGE_HEIGHT) {
        // big images (covers...) are not displayed at this size by the stories
        const ratio = Math.min(MAX_IMAGE_WIDTH / image.width, MAX_IMAGE_HEIGHT / image.height)
        image = resizeImage(image, Math.round(image.width * ratio), Math.round(image.height * ratio))
      }
      const dstFile = path.join(dstImagesPath, file.substring(0, file.length - 4) + '.png')
      createPathDirectories(path.dirname(dstFile))
      fs.writeFileSync(dstFile, encodePng(image))
    } catch (e) {
      process.stdout.write('*error-warning*' + file + '*' + e.toString().replaceAll('*', '') + '*')
    }
  }

  // Telmi stories list: title image and audio
  process.stdout.write('*story-converting*' + (index++) + '*' + total + '*')
  await nextTick()
  if (coverImage === null) {
    coverImage = {width: 1, height: 1, data: Buffer.from([0, 0, 0, 255])}
  }
  fs.writeFileSync(path.join(dstPath, 'title.png'), encodePng(composeImage(coverImage, 640, 480)))

  const titleAudio = titleCard.audio !== null && soundFiles.includes(titleCard.audio) ?
    titleCard.audio :
    soundFiles.find((f) => f.toLowerCase().endsWith('.mp3'))
  if (titleAudio === undefined) {
    throw new Error('story-flam-format-invalid')
  }
  try {
    await speakTitle(info.title, path.join(dstPath, 'title.mp3'))
  } catch (e) {
    // no voice: sound of the title card
    process.stdout.write('*error-warning*title.mp3*' + String(e || 'piper').replaceAll('*', '') + '*')
    fs.copyFileSync(path.join(srcSoundsPath, titleAudio), path.join(dstPath, 'title.mp3'))
  }

  // minimal Telmi graph (the story is played by the Flam reader of Telmi OS)
  fs.writeFileSync(path.join(dstPath, 'nodes.json'), JSON.stringify({
    startAction: {action: 'a0', index: 0},
    stages: {
      s0: {
        image: null,
        audio: titleAudio,
        ok: null,
        home: null,
        control: {ok: false, home: true, autoplay: false}
      }
    },
    actions: {a0: [{stage: 's0'}]}
  }))

  createMetadataFile(
    path.join(dstPath, 'metadata.json'),
    {
      title: info.title,
      uuid,
      version: 0,
      category: FLAM_CATEGORY,
      description: info.author !== '' ? info.author : undefined
    },
    'title.png'
  )

  process.stdout.write('*story-converting*' + total + '*' + total + '*')
  process.stdout.write('success')
}

function convertFolderFlam (srcPath, storyName) {
  convert(srcPath, storyName).catch((e) => {
    process.stderr.write(e.toString())
    process.stderr.write('story-flam-format-invalid')
  })
}

export default convertFolderFlam
