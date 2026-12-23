import { spawn } from 'node:child_process'
const children = [
  spawn(process.execPath, ['server.mjs'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--mode', 'server', '--host', '127.0.0.1'], { stdio: 'inherit' }),
]
function stop(code) {
  for (const child of children) child.kill()
  process.exitCode = code
}
for (const child of children) child.on('exit', code => stop(code ?? 0))
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
