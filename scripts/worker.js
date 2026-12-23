const scope=self.registration.scope
const prefix='pig-farm-shell:'+scope+':'
const version=prefix+'__VERSION__'
const urls=new Set(__PRECACHE__.map(path=>new URL(path,scope).href))
const index=new URL('./index.html',scope).href

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(cache=>cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})))))
})
self.addEventListener('message',event=>{
  if(event.data==='ACTIVATE') event.waitUntil(self.skipWaiting())
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) if(key.startsWith(prefix)&&key!==version) await caches.delete(key)
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return
  const url=new URL(event.request.url)
  url.search=''
  url.hash=''
  const key=url.href===scope&&event.request.mode==='navigate'?index:url.href
  if(!urls.has(key)) return
  event.respondWith(caches.open(version).then(cache=>cache.match(key)).then(hit=>hit||fetch(event.request)))
})
