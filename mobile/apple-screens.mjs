// simctl produces non-interlaced RGBA PNGs even when every pixel is opaque.
// A PNG row filter predicts each channel only from that channel in adjacent
// pixels. Removing a verified opaque alpha sample leaves all RGB bytes intact.
import { readFileSync, writeFileSync } from 'node:fs'
import { inflateSync, deflateSync, crc32 } from 'node:zlib'
import assert from 'node:assert/strict'
import { checkPNG } from './store-shots/gallery.mjs'

function chunk(name, data) {
  const packet = Buffer.alloc(data.length + 12)
  packet.writeUInt32BE(data.length)
  packet.write(name, 4, 'ascii')
  packet.set(data, 8)
  packet.writeUInt32BE(crc32(packet.subarray(4, -4)), packet.length - 4)
  return packet
}

function opaqueRGB(bytes) {
  if (bytes[25] === 2) return bytes
  assert.deepEqual([...bytes.subarray(24, 29)], [8, 6, 0, 0, 0], 'Unexpected simctl PNG format')
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
  const header = Buffer.from(bytes.subarray(16, 29))
  header[9] = 2
  const parts = [bytes.subarray(0, 8), chunk('IHDR', header)]
  const data = []
  for (let i = 8; i < bytes.length; ) {
    const end = i + 12 + bytes.readUInt32BE(i)
    const type = bytes.toString('ascii', i + 4, i + 8)
    assert.equal(crc32(bytes.subarray(i + 4, end - 4)), bytes.readUInt32BE(end - 4))
    if (type === 'IDAT') data.push(bytes.subarray(i + 8, end - 4))
    if (['sRGB', 'iCCP', 'gAMA', 'cHRM', 'cICP'].includes(type)) parts.push(bytes.subarray(i, end))
    i = end
  }
  const raw = inflateSync(Buffer.concat(data))
  assert.equal(raw.length, (width * 4 + 1) * height)
  const rgb = Buffer.alloc((width * 3 + 1) * height)
  let i = 0, j = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[i++]
    rgb[j++] = filter
    for (let x = 0; x < width; x++) {
      rgb[j++] = raw[i++]
      rgb[j++] = raw[i++]
      rgb[j++] = raw[i++]
      const left = x ? 255 : 0, up = y ? 255 : 0
      const predictor = [0, left, up, (left + up) >> 1, left || up][filter]
      if (raw[i++] !== 255 - predictor) throw Error('Unexpected transparency in simulator PNG')
    }
  }
  return Buffer.concat([...parts, chunk('IDAT', deflateSync(rgb)), chunk('IEND', Buffer.alloc(0))])
}

const [device, input, output] = process.argv.slice(2)
const png = opaqueRGB(readFileSync(input))
checkPNG(png, device)
writeFileSync(output, png, {flag:'wx'})
