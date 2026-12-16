import { createServer } from 'node:http'
import { createServer as https } from 'node:https'
import { readFileSync, mkdirSync, createReadStream, existsSync, statSync } from 'node:fs'
import { resolve, sep, extname, basename, dirname } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { apply, dayOf, seed } from './src/farm.ts'
import { snapshot, fullCopy } from './backup.mjs'
import { repository,transaction } from './store.mjs'
import { access,allowed,project } from './access.mjs'

mkdirSync('data', { recursive:true })
const live=process.argv.includes('--live')
const empty=live||process.env.FARM_EMPTY==='1'
const path=process.env.FARM_DB_PATH||(live?'data/farm-live.sqlite':empty?'data/farm-empty.sqlite':'data/farm.sqlite')
const port=Number(process.env.FARM_PORT||4174)
const host=process.env.FARM_HOST||'127.0.0.1'
const secure=Boolean(process.env.FARM_CERT && process.env.FARM_KEY)
const localOnly=host==='127.0.0.1'
if(!localOnly && (!secure || !process.env.FARM_ORIGIN)) throw Error('ตั้ง FARM_CERT, FARM_KEY และ FARM_ORIGIN ก่อนเปิดให้เครื่องอื่น')
const origins=new Set(localOnly?['127.0.0.1','localhost'].flatMap(h=>[port,5173].map(p=>(secure?'https':'http')+'://'+h+':'+p)):[new URL(process.env.FARM_ORIGIN).origin])
const db=new DatabaseSync(path)
const auth=access(db,secure)
if(!localOnly && auth.setup()) throw Error('ตั้งบัญชีเจ้าของบน 127.0.0.1 ก่อนเปิดเครือข่าย')
const store=repository(db,path,empty?{barns:[],pens:[],pigs:[],feeds:[],entries:[]}:seed())
let backupDay=''
const backupDir=process.env.FARM_BACKUP_DIR || resolve(dirname(path),'backups',basename(path))
let backupError=''
function backupNow(manual=false) {
  const today=dayOf()
  const file=resolve(backupDir,today+(manual?'-'+randomUUID():'')+'.sqlite')
  if(manual||!existsSync(file)) fullCopy(path,file)
  backupError=''
  return file
}
function scheduledCopy() {
  if(path===':memory:'||auth.setup()) return
  try { backupNow() } catch(e) {
    console.error(e.message)
    backupError='สำรองฐานรายวันไม่สำเร็จ ตรวจพื้นที่และสิทธิ์เขียนโฟลเดอร์'
  }
}
scheduledCopy()
setInterval(scheduledCopy,60000).unref()
const dist=resolve('dist')
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}
function json(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  res.end(JSON.stringify(data))
}
function fail(status,message) { throw Object.assign(Error(message),{status}) }
async function body(req,max=128000) {
  const chunks=[]
  let size=0
  for await (const chunk of req) {
    if((size+=chunk.length)>max) fail(413,'รายการใหญ่เกินกำหนด')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
function record(a,user) {
  if(!allowed(user,a)) fail(403,'ไม่มีสิทธิ์ทำรายการนี้')
  a.operator=user.name
  if(a.type==='receive' && (!a.source?.trim()||!['paid','unpaid'].includes(a.payment))) throw Error('ระบุผู้ขายและสถานะการชำระเงิน')
  if((a.type==='receive'||(a.type==='adjust'&&a.direction==='in'))&&(!a.lot?.trim()||!a.expiry)) throw Error('ระบุล็อตและวันหมดอายุ')
  if(a.type==='issue'&&!a.round) throw Error('เลือกรอบให้อาหาร')
  const hash=createHash('sha256').update(JSON.stringify(Object.keys(a).sort().filter(k=>k!=='revision').map(k=>[k,a[k]]))).digest('hex')
  return transaction(db,()=>{
    const farm=store.load()
    if(a.farmId && a.farmId!==farm.farmId) fail(409,'ข้อมูลมาจากคนละฐานฟาร์ม')
    const prior=db.prepare('SELECT fingerprint FROM events WHERE id=?').get(a.id||'')
    if(prior) {
      if(prior.fingerprint!==hash) fail(409,'รหัสรายการซ้ำแต่ข้อมูลแตกต่าง')
      return farm
    }
    if(a.revision!==String(farm.entries.length)) fail(409,'มีรายการใหม่จากเครื่องอื่น กรุณาตรวจข้อมูลล่าสุดก่อนบันทึกซ้ำ')
    const next=apply(farm,a)
    const today=dayOf()
    if(path!==':memory:'&&backupDay!==today) {
      snapshot(path,today,JSON.stringify(farm))
      backupDay=today
    }
    store.persist(next,farm,hash)
    auth.audit(user.name,a.type,a.id)
    return next
  })
}

async function api(req,res) {
  const route=req.url
  const write=req.method==='POST'
  if(!write&&req.method!=='GET') fail(405,'Method not allowed')
  const doc=route.match(/^\/api\/documents\/([a-zA-Z0-9_-]+)$/)
  let a
  if(write && !doc) {
    if(req.headers['content-type']?.split(';')[0]!=='application/json') fail(415,'Expected JSON')
    a=JSON.parse((await body(req)).toString())
    if(!a||typeof a!=='object'||Array.isArray(a)||Object.values(a).some(v=>typeof v!=='string')) fail(400,'ข้อมูลไม่ถูกต้อง')
  }
  if(route==='/api/login'&&write) return json(res,200,auth.login(req,res,a,localOnly))
  const user=auth.current(req)
  if(route==='/api/session'&&!write) return json(res,200,{user,setup:auth.setup()})
  if(!user) fail(401,'กรุณาเข้าสู่ระบบ')
  if(!write&&route==='/api/revision') return json(res,200,{
    user:user.id,revision:db.prepare('SELECT count(*) AS n FROM events').get().n,
    farmId:db.prepare("SELECT json_extract(state,'$.farmId') AS id FROM farm WHERE id=1").get().id
  })
  if(write&&req.headers['x-profile']!==user.id) fail(403,'บัญชีเปลี่ยน โปรดโหลดหน้าใหม่')
  if(route==='/api/logout'&&write) {auth.logout(req,res);return json(res,200,{})}
  if(route==='/api/farm') {
    res.setHeader('X-Farm-Mode',process.env.FARM_DB_PATH?'custom':live?'live':empty?'empty':'original')
    res.setHeader('X-Profile',user.id)
    const farm=write?record(a,user):store.load()
    return json(res,200,project(farm,user))
  }
  if(user.role!=='owner') fail(403,'เฉพาะเจ้าของฟาร์ม')
  if(route==='/api/backup'&&path!==':memory:') {
    if(write) {
      const file=backupNow(true)
      auth.audit(user.name,'backup',basename(file))
      return json(res,200,{message:'สำรองฐานข้อมูลแล้วที่ '+file})
    }
    return json(res,200,{message:backupError||'โฟลเดอร์สำรองฐานข้อมูลรายวัน '+backupDir})
  }
  if(route==='/api/users') return json(res,200,auth.admin(user,a))
  if(doc) {
    if(!write) {
      const file=db.prepare('SELECT * FROM documents WHERE id=?').get(doc[1])
      if(!file) fail(404,'ไม่พบเอกสาร')
      res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name)})
      return res.end(file.data)
    }
    const data=await body(req,3*1024*1024)
    const name=decodeURIComponent(req.headers['x-file']||'')
    if(auth.current(req)?.id!==user.id) fail(401,'เข้าสู่ระบบใหม่')
    if(!data.length||name.length>120||!(/\.pdf$/i.test(name)&&data.subarray(0,5).toString()==='%PDF-'||
      /\.png$/i.test(name)&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'||
      /\.jpe?g$/i.test(name)&&data.subarray(0,3).toString('hex')==='ffd8ff')) fail(400,'เลือก PDF, JPG หรือ PNG สูงสุด 3 MB')
    db.prepare('INSERT INTO documents VALUES(?,?,?,?,?,?)').run(randomUUID(),doc[1],name,data,user.name,new Date().toISOString())
    auth.audit(user.name,'document',doc[1])
    return json(res,200,{})
  }
  fail(404,'ไม่พบรายการ')
}
async function handler(req,res) {
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
  const origin=(secure?'https://':'http://')+req.headers.host
  if(!origins.has(origin)||(req.headers.origin && req.headers.origin!==origin)) return json(res,403,{error:'ตรวจที่อยู่เซิร์ฟเวอร์'})
  if(req.url.startsWith('/api/')) {
    try {return await api(req,res)} catch(error) {
      if(error.code) console.error(error.message)
      return json(res,error.status||400,{error:error.code?'บันทึกไม่ได้ ตรวจฐานข้อมูลและพื้นที่สำรอง':error.message})
    }
  }
  if (!['GET','HEAD'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' })
  let file
  try {
    file = resolve(dist, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname))
  } catch {
    return json(res, 400, { error: 'Invalid URL' })
  }
  if (file !== dist && !file.startsWith(dist + sep)) return json(res, 404, { error: 'Not found' })
  if (!existsSync(file) || !statSync(file).isFile()) file = resolve(dist, 'index.html')
  if (!existsSync(file)) return json(res, 404, { error: 'Build the app first' })
  res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' })
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).pipe(res)
}
const server=secure?https({cert:readFileSync(process.env.FARM_CERT),key:readFileSync(process.env.FARM_KEY)},handler):createServer(handler)
server.listen(port,host,()=>{
  console.log([...origins][0],path)
  process.send?.({ready:true})
})



