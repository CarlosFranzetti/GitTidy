/**
 * A minimal ZIP writer (stored, no compression).
 *
 * The TidyPack download bundles a repo's old and new assets. PNGs are already
 * compressed and the text files are tiny, so deflate would buy almost nothing,
 * and writing the container by hand avoids adding a dependency.
 */

export type ZipEntry = { path: string; data: Uint8Array }

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Keeps entries inside the archive: no absolute paths, no `..`, no backslashes. */
export function safeZipPath(path: string): string {
  const parts = path
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
  return parts.join('/') || 'file'
}

/** DOS date and time, which is all the ZIP format can store. */
function dosStamp(date: Date): { time: number; day: number } {
  const year = Math.max(1980, date.getFullYear())
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

export function createZip(entries: ZipEntry[], now = new Date()): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const { time, day } = dosStamp(now)
  const seen = new Set<string>()
  const prepared = entries.map((entry) => {
    let path = safeZipPath(entry.path)
    // Two entries with one name would silently shadow each other on extract.
    for (let copy = 2; seen.has(path); copy += 1) {
      path = safeZipPath(entry.path).replace(/(\.[^./]+)?$/, `-${copy}$1`)
    }
    seen.add(path)
    return { name: encoder.encode(path), data: entry.data, crc: crc32(entry.data) }
  })

  const localSize = prepared.reduce((sum, e) => sum + 30 + e.name.length + e.data.length, 0)
  const centralSize = prepared.reduce((sum, e) => sum + 46 + e.name.length, 0)
  const out = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(out.buffer)
  const offsets: number[] = []
  let at = 0

  for (const entry of prepared) {
    offsets.push(at)
    view.setUint32(at, 0x04034b50, true)
    view.setUint16(at + 4, 20, true)
    view.setUint16(at + 6, 0x0800, true) // UTF-8 names
    view.setUint16(at + 8, 0, true) // stored
    view.setUint16(at + 10, time, true)
    view.setUint16(at + 12, day, true)
    view.setUint32(at + 14, entry.crc, true)
    view.setUint32(at + 18, entry.data.length, true)
    view.setUint32(at + 22, entry.data.length, true)
    view.setUint16(at + 26, entry.name.length, true)
    view.setUint16(at + 28, 0, true)
    out.set(entry.name, at + 30)
    out.set(entry.data, at + 30 + entry.name.length)
    at += 30 + entry.name.length + entry.data.length
  }

  const centralStart = at
  prepared.forEach((entry, index) => {
    view.setUint32(at, 0x02014b50, true)
    view.setUint16(at + 4, 20, true)
    view.setUint16(at + 6, 20, true)
    view.setUint16(at + 8, 0x0800, true)
    view.setUint16(at + 10, 0, true)
    view.setUint16(at + 12, time, true)
    view.setUint16(at + 14, day, true)
    view.setUint32(at + 16, entry.crc, true)
    view.setUint32(at + 20, entry.data.length, true)
    view.setUint32(at + 24, entry.data.length, true)
    view.setUint16(at + 28, entry.name.length, true)
    view.setUint32(at + 42, offsets[index], true)
    out.set(entry.name, at + 46)
    at += 46 + entry.name.length
  })

  view.setUint32(at, 0x06054b50, true)
  view.setUint16(at + 8, prepared.length, true)
  view.setUint16(at + 10, prepared.length, true)
  view.setUint32(at + 12, at - centralStart, true)
  view.setUint32(at + 16, centralStart, true)

  return out
}
