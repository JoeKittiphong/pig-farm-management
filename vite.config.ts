import { defineConfig } from 'vite'
export default defineConfig({
  cacheDir: '.vite',
  server: {
    proxy: { '/api': 'http://127.0.0.1:4174' },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,pfx}', '**/.git/**','**/data/**','**/*.sqlite*','**/test-results/**'] },
  },
})

