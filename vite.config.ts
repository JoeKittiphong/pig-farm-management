import { defineConfig } from 'vite'
export default defineConfig(({mode})=>({
  base:'./',
  publicDir:mode==='server'?false:'public',
  build:{outDir:mode==='server'?'dist':'dist-pwa',emptyOutDir:true},
  plugins:mode==='server'?[]:[{
    name:'phone-manifest',
    transformIndexHtml(html:string) {
      return html.replace('</head>',`
        <link rel="manifest" href="./manifest.webmanifest">
        <link rel="apple-touch-icon" href="./apple-touch-icon.png">
        <link rel="icon" href="./icon-192.png">
        <meta name="apple-mobile-web-app-title" content="ฟาร์มหมู">
        <meta name="mobile-web-app-capable" content="yes">
      </head>`)
    },
  }],
  cacheDir: '.vite',
  server: {
    proxy: mode==='server'?{ '/api': 'http://127.0.0.1:4174' }:undefined,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,pfx}', '**/.git/**','**/data/**','**/*.sqlite*','**/test-results/**'] },
  },
}))

