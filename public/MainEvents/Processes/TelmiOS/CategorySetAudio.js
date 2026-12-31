import { getProcessParams } from '../Helpers/ProcessParams.js'
import { createPathDirectories } from '../../Helpers/Files.js'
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

async function main (drive, categoryDir, srcAudioPath) {
  process.stdout.write('*initialize*0*1*')

  const
    dstDir = path.join(drive, 'Categories', categoryDir),
    dstMp3 = path.join(dstDir, 'title.mp3')

  createPathDirectories(dstDir)
  process.stdout.write('*converting-audio*0*1*')
  try {
    await convertAudioToMp3(srcAudioPath, dstMp3, false, false)
  } catch (e) {
    throw new Error(formatError(e, 'FFmpeg MP3 conversion failed for ' + dstMp3))
  }
  if (!fs.existsSync(dstMp3)) {
    throw new Error('FFmpeg MP3 conversion did not create ' + dstMp3)
  }

  process.stdout.write('*converting-audio*1*1*success')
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
