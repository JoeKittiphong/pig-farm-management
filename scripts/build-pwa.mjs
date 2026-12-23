import {createHash} from 'node:crypto'
import {join,relative} from 'node:path'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'

const folder='dist-pwa/'
const paths=readdirSync(folder,{recursive:true,withFileTypes:true})
  .filter(e=>e.isFile()).map(e=>relative(folder,join(e.parentPath,e.name)).replaceAll('\\','/')).sort()
const cache=[]
const page=readFileSync(folder+'index.html','utf8')
const worker=readFileSync('scripts/worker.js','utf8')
const hash=createHash('sha256').update(worker)
for(const path of paths){
  if(path==='_headers'||path==='sw.js') continue
  if(path.startsWith('assets/')&&!page.includes('"./'+path+'"')) continue
  if(!/^(index\.html|manifest\.webmanifest|(?:apple-touch-icon|icon-(?:192|512|maskable))\.png|assets\/[\w-]+\.(?:css|js))$/.test(path))
    throw Error('Unexpected public file '+path)
  cache.push('./'+path)
  hash.update(path).update(readFileSync(folder+path))
}
writeFileSync(folder+'sw.js',worker.replace('__VERSION__',hash.digest('hex').slice(0,20)).replace('__PRECACHE__',JSON.stringify(cache)))
console.log('Offline files:',cache.length)
