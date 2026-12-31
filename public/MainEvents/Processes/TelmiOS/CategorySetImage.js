import { getProcessParams } from '../Helpers/ProcessParams.js'
import { createPathDirectories } from '../../Helpers/Files.js'
import { convertImageToPng } from '../BinFiles/FFmpegCommand.js'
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
  process.stderr.write(formatError(e, 'telmios-category-image-error'))
  process.exit(1)
})

async function main (drive, categoryDir, srcImagePath) {
  process.stdout.write('*initialize*0*1*')

  const
    dstDir = path.join(drive, 'Categories', categoryDir),
    dstPng = path.join(dstDir, 'title.png')

  createPathDirectories(dstDir)
  process.stdout.write('*converting-images*0*1*')
  try {
    await convertImageToPng(srcImagePath, dstPng, 640, 480)
  } catch (e) {
    throw new Error(formatError(e, 'FFmpeg PNG conversion failed for ' + dstPng))
  }
  if (!fs.existsSync(dstPng)) {
    throw new Error('FFmpeg PNG conversion did not create ' + dstPng)
  }

  process.stdout.write('*converting-images*1*1*success')
}

const _params_ = getProcessParams()

if (_params_.length < 3) {
  process.stderr.write('category-image-invalid-params')
  process.exit(1)
} else {
  main(_params_[0], _params_[1], _params_[2]).catch((e) => {
    process.stderr.write(formatError(e, 'telmios-category-image-error'))
    process.exit(1)
  })
}
