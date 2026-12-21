import { readFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import type { Connect } from 'vite'
import { append, idSchema, signedSchema, verifySigned } from '../../packages/arena/index.ts'
import { roomSchema } from '../../packages/arena/receipt.ts'
const directory = '.tmp/arena-local'
const read = (id: string) => {
  const path = directory + '/' + idSchema.parse(id) + '.json'
  return existsSync(path) ? roomSchema.parse(JSON.parse(readFileSync(path, 'utf8'))) : undefined
}
export const localServer: Connect.NextHandleFunction = async (req, res, next) => {
  const path = req.url?.split('?')[0]
  if (path === '/mirage_arena.json') {
    const idl = 'solana/idl/mirage_arena.json'
    if (existsSync(idl))
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(readFileSync(idl))
  }
  if (!path?.startsWith('/arena-api/')) return next()
  const respond = (status: number, data: unknown) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': 'http://' + req.headers.host,
    })
    res.end(JSON.stringify(data))
  }
  if (
    !/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '') ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return respond(403, { error: 'Loopback requests only.' })
  try {
    const id = path.slice('/arena-api/'.length)
    if (req.method === 'GET' && id === 'status') return respond(200, { local: true })
    if (!idSchema.safeParse(id).success) return respond(400, { error: 'Invalid room ID.' })
    if (req.method === 'GET') {
      const room = read(id)
      return room
        ? respond(200, { ...room, now: Date.now() })
        : respond(404, { error: 'Room not found. Check the invite.' })
    }
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json' ||
      !req.headers.origin
    )
      return respond(405, { error: 'Use same-origin JSON.' })
    let body = ''
    for await (const part of req) {
      body += part
      if (body.length > 1600) return respond(413, { error: 'Request too large.' })
    }
    const signed = signedSchema.parse(JSON.parse(body))
    if (id !== signed.command.room) throw Error()
    await verifySigned(signed)
    // Signature checks can overlap. From here through rename, each room write
    // is serialized by this single local Node event loop, including a fresh read.
    const old = read(id)
    let room
    try {
      room = append(old, signed, Date.now())
    } catch (error) {
      return respond(409, { error: error instanceof Error ? error.message : 'Refresh the room.' })
    }
    if (room !== old) {
      mkdirSync(directory, { recursive: true })
      const file = directory + '/' + id + '.json'
      writeFileSync(file + '.tmp', JSON.stringify(room))
      renameSync(file + '.tmp', file)
    }
    return respond(200, { ...room, now: Date.now() })
  } catch {
    return respond(400, { error: 'Invalid room data or signature.' })
  }
}
