import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
const check = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12500,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return 'Unavailable'
  }
}
const bins = 'tools/arena/versions.sh'
const shell =
  process.platform === 'win32'
    ? check('wsl', ['-d', 'Ubuntu', '--', 'bash', bins])
    : check('bash', [bins])
const ports = await Promise.all(
  [4208, 4209].map(
    (port) =>
      new Promise<string>((resolve) => {
        const server = createServer()
        server.once('error', () => resolve(port + ' in use'))
        server.listen(port, '127.0.0.1', () => server.close(() => resolve(port + ' available')))
      }),
  ),
)
const files = [
  'apps/web/arena.html',
  'solana/idl/mirage_arena.json',
  'apps/web/src/arena/Network.tsx',
  'dist-arena/arena.html',
]
const idl = existsSync(files[1]) ? JSON.parse(readFileSync(files[1], 'utf8')) : null
const output = {
  utc: new Date().toISOString(),
  node: process.version,
  revision: check('git', ['rev-parse', 'HEAD']),
  tools: shell.split(/\r?\n/),
  ports,
  files: Object.fromEntries(files.map((f) => [f, existsSync(f)])),
  program: idl?.address ?? null,
}
console.log(JSON.stringify(output, null, 2))
if (!/^v(22|24)\./.test(process.version) || !existsSync(files[0])) process.exitCode = 1
