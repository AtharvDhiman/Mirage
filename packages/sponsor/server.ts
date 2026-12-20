import {createServer} from 'node:http'
import {unavailable, type Shock} from './history.ts'

export function createRelay(getContext: () => Promise<Shock>) {
  const server = createServer({requestTimeout: 10_000, headersTimeout: 5_000}, async (req, res) => {
    const origin = req.headers.origin
    const host = '127.0.0.1:' + req.socket.localPort
    if (!origin || !/^http:\/\/(localhost|127\.0\.0\.1):(5173|4173)$/.test(origin) ||
        req.headers.host !== host || req.url !== '/v1/shock') {
      res.writeHead(403).end()
      return
    }
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Cache-Control','no-store')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET',
        'Access-Control-Allow-Headers': 'X-Mirage-Context',
      }).end()
      return
    }
    if (req.method !== 'GET' || req.headers['x-mirage-context'] !== 'v1') {
      res.writeHead(403).end()
      return
    }
    const result = await getContext().catch(() => unavailable('Relay could not read context.'))
    const body = JSON.stringify(result)
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': Buffer.byteLength(body),
    }).end(body)
  })
  server.maxConnections = 16
  return server
}
