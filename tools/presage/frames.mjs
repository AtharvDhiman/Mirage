// Each local packet is a little-endian <QII header followed by packed BGR.
// A complete payload can be consumed synchronously from the incoming chunk.
// For fragmented payloads, allocate once and copy each byte directly into place.
export function frameReader(onFrame) {
  const header = Buffer.alloc(16)
  let headerBytes = 0
  let width, height, us, size
  let body = null
  let bodyBytes = 0
  let failed = false

  return function push(chunk) {
    if (failed) throw new Error('Invalid frame header')
    let offset = 0
    while (offset < chunk.length) {
      if (headerBytes < header.length) {
        const count = chunk.copy(header, headerBytes, offset)
        headerBytes += count
        offset += count
        if (headerBytes < header.length) return
        us = Number(header.readBigUInt64LE(0))
        width = header.readUInt32LE(8)
        height = header.readUInt32LE(12)
        if (
          !Number.isSafeInteger(us) ||
          us <= 0 ||
          width < 320 ||
          width > 1280 ||
          width % 2 ||
          height < 240 ||
          height > 720 ||
          height % 2
        ) {
          // There is no sync marker for safely recovering packet boundaries.
          failed = true
          throw new Error('Invalid frame header')
        }
        size = width * height * 3
        if (offset === chunk.length) return
      }

      let frame
      if (!body && chunk.length - offset >= size) {
        frame = chunk.subarray(offset, offset + size)
        offset += size
      } else {
        body ??= Buffer.allocUnsafe(size)
        const count = chunk.copy(body, bodyBytes, offset)
        offset += count
        bodyBytes += count
        if (bodyBytes < size) return
        frame = body
        body = null
        bodyBytes = 0
      }
      headerBytes = 0
      onFrame(frame, width, height, us)
    }
  }
}
