import * as zlib from 'zlib'

// LIFF (Lunii Image File Format, used by the Flam): QOI derivative working on RGB565 + 8 bits alpha.
//   header : "liff" + width u32 BE + height u32 BE + channels u8
//   chunks : QOI ops
//   end    : 7 x 0x00 + 0x01

const
  OP_RGB = 0xFE,
  OP_RGBA = 0xFF,
  OP_INDEX = 0x00,
  OP_DIFF = 0x40,
  OP_LUMA = 0x80,
  MASK2 = 0xC0,
  END_LENGTH = 8,

  isLif = (buffer) => buffer.length > 13 && buffer.toString('latin1', 0, 4) === 'liff',

  // returns {width, height, data: Buffer RGBA}
  decodeLif = (buffer) => {
    if (!isLif(buffer)) {
      throw new Error('lif-invalid')
    }
    const
      width = buffer.readUInt32BE(4),
      height = buffer.readUInt32BE(8),
      total = width * height,
      data = Buffer.alloc(total * 4),
      index = new Array(64).fill(null).map(() => [0, 0, 0, 0]),
      end = buffer.length - END_LENGTH

    let
      pos = 13,
      r = 0, g = 0, b = 0, a = 255,
      run = 0

    for (let p = 0; p < total; p++) {
      if (run > 0) {
        run--
      } else if (pos < end) {
        const op = buffer[pos++]
        if (op === OP_RGB) {
          const v = buffer[pos] | (buffer[pos + 1] << 8)
          r = (v >> 11) & 0x1F
          g = (v >> 5) & 0x3F
          b = v & 0x1F
          pos += 2
        } else if (op === OP_RGBA) {
          const v = buffer[pos] | (buffer[pos + 1] << 8)
          r = (v >> 11) & 0x1F
          g = (v >> 5) & 0x3F
          b = v & 0x1F
          a = buffer[pos + 2]
          pos += 3
        } else if ((op & MASK2) === OP_INDEX) {
          [r, g, b, a] = index[op]
        } else if ((op & MASK2) === OP_DIFF) {
          r = (r + (op & 3) - 2) & 0x1F
          g = (g + ((op >> 2) & 3) - 2) & 0x3F
          b = (b + ((op >> 4) & 3) - 2) & 0x1F
        } else if ((op & MASK2) === OP_LUMA) {
          const
            b2 = buffer[pos++],
            dg = (op & 0x3F) - 32
          r = (r + dg + (b2 & 0x0F) - 8) & 0x1F
          g = (g + dg) & 0x3F
          b = (b + dg + (b2 >> 4) - 8) & 0x1F
        } else {
          run = op & 0x3F
        }
        const entry = index[(r * 7 + g * 5 + b * 3) % 64]
        entry[0] = r
        entry[1] = g
        entry[2] = b
        entry[3] = a
      }
      const o = p * 4
      data[o] = (r << 3) | (r >> 2)
      data[o + 1] = (g << 2) | (g >> 4)
      data[o + 2] = (b << 3) | (b >> 2)
      data[o + 3] = a
    }

    return {width, height, data}
  },

  // CRC32 for the PNG chunks
  crcTable = (() => {
    const table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
      }
      table[n] = c
    }
    return table
  })(),

  crc32 = (buffers) => {
    let c = -1
    for (const buffer of buffers) {
      for (let i = 0; i < buffer.length; i++) {
        c = crcTable[(c ^ buffer[i]) & 0xFF] ^ (c >>> 8)
      }
    }
    return (c ^ -1) >>> 0
  },

  pngChunk = (type, content) => {
    const
      length = Buffer.alloc(4),
      typeBuffer = Buffer.from(type, 'latin1'),
      crc = Buffer.alloc(4)
    length.writeUInt32BE(content.length)
    crc.writeUInt32BE(crc32([typeBuffer, content]))
    return Buffer.concat([length, typeBuffer, content, crc])
  },

  // image: {width, height, data: Buffer RGBA}. Opaque images are written as RGB.
  encodePng = (image) => {
    const {width, height, data} = image
    let opaque = true
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 255) {
        opaque = false
        break
      }
    }
    const
      channels = opaque ? 3 : 4,
      stride = width * channels + 1,
      raw = Buffer.alloc(stride * height),
      header = Buffer.alloc(13)

    for (let y = 0; y < height; y++) {
      raw[y * stride] = 0
      for (let x = 0; x < width; x++) {
        const
          src = (y * width + x) * 4,
          dst = y * stride + 1 + x * channels
        raw[dst] = data[src]
        raw[dst + 1] = data[src + 1]
        raw[dst + 2] = data[src + 2]
        if (channels === 4) {
          raw[dst + 3] = data[src + 3]
        }
      }
    }

    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    header[8] = 8
    header[9] = opaque ? 2 : 6
    header[10] = 0
    header[11] = 0
    header[12] = 0

    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
      pngChunk('IHDR', header),
      pngChunk('IDAT', zlib.deflateSync(raw, {level: 9})),
      pngChunk('IEND', Buffer.alloc(0))
    ])
  },

  // bilinear resize of a RGBA image
  resizeImage = (image, width, height) => {
    const
      data = Buffer.alloc(width * height * 4),
      sx = image.width / width,
      sy = image.height / height
    for (let y = 0; y < height; y++) {
      const
        fy = Math.max(0, (y + 0.5) * sy - 0.5),
        y0 = Math.min(image.height - 1, Math.floor(fy)),
        y1 = Math.min(image.height - 1, y0 + 1),
        wy = fy - y0
      for (let x = 0; x < width; x++) {
        const
          fx = Math.max(0, (x + 0.5) * sx - 0.5),
          x0 = Math.min(image.width - 1, Math.floor(fx)),
          x1 = Math.min(image.width - 1, x0 + 1),
          wx = fx - x0,
          o = (y * width + x) * 4
        for (let c = 0; c < 4; c++) {
          const
            p00 = image.data[(y0 * image.width + x0) * 4 + c],
            p01 = image.data[(y0 * image.width + x1) * 4 + c],
            p10 = image.data[(y1 * image.width + x0) * 4 + c],
            p11 = image.data[(y1 * image.width + x1) * 4 + c]
          data[o + c] = Math.round(
            p00 * (1 - wx) * (1 - wy) + p01 * wx * (1 - wy) + p10 * (1 - wx) * wy + p11 * wx * wy
          )
        }
      }
    }
    return {width, height, data}
  },

  // draws `image` centered in a black canvas, scaled to fit it
  composeImage = (image, width, height) => {
    const
      ratio = Math.min(width / image.width, height / image.height),
      w = Math.max(1, Math.round(image.width * ratio)),
      h = Math.max(1, Math.round(image.height * ratio)),
      resized = resizeImage(image, w, h),
      data = Buffer.alloc(width * height * 4),
      ox = Math.floor((width - w) / 2),
      oy = Math.floor((height - h) / 2)

    for (let i = 3; i < data.length; i += 4) {
      data[i] = 255
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const
          src = (y * w + x) * 4,
          dst = ((y + oy) * width + x + ox) * 4,
          alpha = resized.data[src + 3] / 255
        data[dst] = Math.round(resized.data[src] * alpha)
        data[dst + 1] = Math.round(resized.data[src + 1] * alpha)
        data[dst + 2] = Math.round(resized.data[src + 2] * alpha)
      }
    }
    return {width, height, data}
  }

export {isLif, decodeLif, encodePng, resizeImage, composeImage}
