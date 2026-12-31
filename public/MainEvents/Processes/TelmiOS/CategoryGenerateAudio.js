import { getProcessParams } from '../Helpers/ProcessParams.js'
import { getTelmiSyncParams } from '../Helpers/TelmiSyncParams.js'
import { initTmpPath } from '../Helpers/AppPaths.js'
import { createPathDirectories } from '../../Helpers/Files.js'
import { piperTTS } from '../BinFiles/PiperTTSCommand.js'
import { convertAudioToMp3 } from '../BinFiles/FFmpegCommand.js'
import * as fs from 'fs'
import * as path from 'path'

function formatError (e, fallback) {
  if (e === undefined || e === null) {
    return fallback
  }
  const msg = e instanceof Error ? (e.message || e.toString()) : String(e)
  return msg.trim() || fallback
}

process.on('uncaughtException', (e) => {
  process.stderr.write(formatError(e, 'telmios-category-audio-error'))
  process.exit(1)
})

async function main (drive, categoryName, categoryDir) {
  process.stdout.write('*initialize*0*1*')

  const
    params = getTelmiSyncParams(),
    voice = (params && params.piper && params.piper.voice) || 'fr_FR-beatrice',
    speaker = (params && params.piper && typeof params.piper.speaker === 'number') ? params.piper.speaker : 0,
    dstDir = path.join(drive, 'Categories', categoryDir),
    dstMp3 = path.join(dstDir, 'title.mp3'),
    ttsDir = initTmpPath(path.join('pipertts-category', Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6))),
    jsonPath = path.join(ttsDir, 'tts.json'),
    wavPath = path.join(ttsDir, 'title.wav')

  createPathDirectories(dstDir)
  fs.writeFileSync(jsonPath, JSON.stringify({text: categoryName, output_file: wavPath}))

  process.stdout.write('*tts-converting*0*2*')
  try {
    await piperTTS(jsonPath, voice, speaker)
  } catch (e) {
    throw new Error(formatError(e, 'Piper TTS failed for ' + categoryName))
  }
  if (!fs.existsSync(wavPath)) {
    throw new Error('Piper TTS did not create ' + wavPath)
  }

  process.stdout.write('*tts-converting*1*2*')
  try {
    await convertAudioToMp3(wavPath, dstMp3, true, false)
  } catch (e) {
    throw new Error(formatError(e, 'FFmpeg MP3 conversion failed for ' + dstMp3))
  }
  if (!fs.existsSync(dstMp3)) {
    throw new Error('FFmpeg MP3 conversion did not create ' + dstMp3)
  }

  process.stdout.write('*tts-converting*2*2*success')
}

const _params_ = getProcessParams()

if (_params_.length < 3) {
  process.stderr.write('category-audio-invalid-params')
  process.exit(1)
} else {
  main(_params_[0], _params_[1], _params_[2]).catch((e) => {
    process.stderr.write(formatError(e, 'telmios-category-audio-error'))
    process.exit(1)
  })
}
