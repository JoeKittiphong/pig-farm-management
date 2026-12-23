import type { Evidence, Snapshot } from './device'
import type { Farm } from './farm'
import { inventory } from './farm'
import { feedLots, validDate, subjects } from './operations'
import { medicines, outstanding } from './production'
import { layoutError } from './layout'
import { titles } from './journal'

function check(ok:unknown):asserts ok {
  if(!ok) throw Error('ข้อมูลในไฟล์สำรองไม่ครบหรือไม่ถูกต้อง ไม่มีการเปลี่ยนข้อมูลบนเครื่อง')
}
const isText=(x:unknown)=>typeof x==='string'&&x.trim().length>0
const safeId=(x:string)=>isText(x)&&/^[\w:-]{1,160}$/.test(x)&&!(x in Object.prototype)
const dictionary=(x:unknown)=>!!x&&typeof x==='object'&&!Array.isArray(x)
function validateFarm(f:Farm) {
  check(dictionary(f))
  for(const rows of [f.barns,f.pens,f.feeds,f.pigs,f.entries]) {
    check(Array.isArray(rows)&&rows.every(v=>v&&safeId(v.id)))
    check(new Set(rows.map(r=>r.id)).size===rows.length)
  }
  const barns=new Set(f.barns.map(b=>b.id)),pens=new Set(f.pens.map(p=>p.id))
  const feeds=new Set(f.feeds.map(p=>p.id)),pigs=new Set(f.pigs.map(p=>p.id))
  check([...f.barns,...f.pens,...f.feeds].every(p=>isText(p.name)))
  check(f.pens.every(p=>barns.has(p.barn)))
  check(new Set(f.pigs.map(p=>p.tag)).size===pigs.size)
  check(f.pigs.every(p=>isText(p.tag)&&isText(p.batch)&&pens.has(p.pen)&&['active','sold','dead'].includes(p.status)))
  if(f.layouts!==undefined) {
    check(dictionary(f.layouts))
    for(const [scope,items] of Object.entries(f.layouts)){
      check((scope==='farm'||barns.has(scope))&&dictionary(items))
      for(const [id,pos] of Object.entries(items)){
        check(scope==='farm'?barns.has(id)||id==='warehouse':f.pens.some(p=>p.barn===scope&&p.id===id))
        check(pos&&!layoutError(scope,pos,[]))
      }
    }
  }
  const known=new Map<string,string>()
  for(const e of f.entries){
    check(Object.hasOwn(titles,e.type)&&validDate(e.day)&&typeof e.note==='string')
    if(e.type==='register') check(e.pen&&subjects(e).length)
    if(e.type==='plan'||e.type==='handover') check(e.due)
    if(e.type==='issue'||e.type==='check'||e.type==='ration') check(e.pen)
    if(e.type==='income'||e.type==='expense') check(Number.isFinite(e.cash)&&isText(e.category))
    for(const [name,value] of Object.entries(e)) {
      if(['members','lots'].includes(name)) continue
      if(['kg','cost','cash','price','bill','weight','qty','medCost','targetKg','liters','age','wasteKg','leftover','closeCost'].includes(name)) check(Number.isFinite(value))
      else check(typeof value==='string')
    }
    for(const date of [e.expiry,e.release,e.due]) if(date!==undefined) check(validDate(date))
    if(e.type==='vaccine'||e.type==='treat') check(e.release && e.release>=e.day && e.expiry && e.expiry>=e.day)
    if(e.pen) check(pens.has(e.pen))
    if(e.destination) check(pens.has(e.destination))
    if(e.feed) check(feeds.has(e.feed))
    if(e.members!==undefined) check(Array.isArray(e.members))
    check(subjects(e).every(id=>pigs.has(id)))
    if(e.pig) check(pigs.has(e.pig))
    if(e.medicine) check(known.get(e.medicine)==='medicine')
    for(const id of [e.link,e.completed,e.correction,e.invoice,e.targetLot,e.reversal]) if(id) check(known.has(id))
    if(e.lots!==undefined) check(Array.isArray(e.lots)&&e.lots.every(l=>known.has(l.id)&&isText(l.lot)&&Number.isFinite(l.kg)&&l.kg>0))
    if(e.type==='issue'||e.type==='receive'||e.type==='adjust') check(e.feed&&e.kg&&Number.isFinite(e.cost))
    if(e.type==='medicine'||e.medicine) check(e.qty&&e.qty>0&&isText(e.product)&&e.expiry)
    known.set(e.id,e.type)
  }
  for(const id of feeds){
    const kg=inventory(f,id).kg
    check(kg>=0&&Math.round(kg*100)===feedLots(f,id).reduce((sum,l)=>sum+l.units,0))
  }
  check(medicines(f).every(m=>m.remaining>=0))
  check(outstanding(f).every(b=>Number.isFinite(b.balance)))
  const {barns:b,pens:p,feeds:food,pigs:herd,entries,layouts}=f
  return {barns:b,pens:p,feeds:food,pigs:herd,entries,layouts}
}

async function digest(data:ArrayBuffer) {
  const hash=await crypto.subtle.digest('SHA-256',data)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

export async function checkAttachment(file:Blob,name:string){
  const signature=Array.from(new Uint8Array(await file.slice(0,8).arrayBuffer())).map(n=>n.toString(16).padStart(2,'0')).join('')
  if(!name||name.length>150||file.size>3145728||
    !(/\.pdf$/i.test(name)&&signature.startsWith('255044462d')||
      /\.png$/i.test(name)&&signature==='89504e470d0a1a0a'||
      /\.jpe?g$/i.test(name)&&signature.startsWith('ffd8ff'))) throw Error('ใช้ PDF, JPG หรือ PNG ขนาดไม่เกิน 3 MB ต่อไฟล์')
}

// Binary attachments follow the JSON header. Do not base64-expand all photos in phone memory.
export async function pack({farm,files}:Snapshot) {
  const documents=[]
  for(const {blob,...metadata} of files) documents.push({...metadata,size:blob.size,hash:await digest(await blob.arrayBuffer())})
  const header=new Blob([JSON.stringify({farm,documents,created:new Date().toISOString()})])
  const prefix='PIGFARM1 '+header.size+' '+await digest(await header.arrayBuffer())+'\n'
  return new Blob([prefix,header,...files.map(f=>f.blob)],{type:'application/octet-stream'})
}

export async function unpack(file:Blob):Promise<Snapshot> {
  try {
    const start=await file.slice(0,128).text()
    if(start.trimStart().startsWith('{')) {
      const farm=validateFarm(JSON.parse(await file.text()))
      return {farm,files:[]}
    }
    const parts=/^PIGFARM1 (\d+) ([a-f0-9]{64})\n/.exec(start)
    check(parts)
    const offset=parts[0].length
    let cursor=offset+Number(parts[1])
    check(cursor<=file.size)
    const header=await file.slice(offset,cursor).arrayBuffer()
    check(await digest(header)===parts[2])
    const content=JSON.parse(new TextDecoder().decode(header))
    const farm=validateFarm(content.farm)
    const files:Evidence[]=[]
    check(Array.isArray(content.documents))
    const ids=new Set<string>()
    for(const item of content.documents) {
      const {id,event,name,created,size,hash}=item
      check(safeId(id)&&!ids.has(id)&&farm.entries.some(e=>e.id===event)&&isText(name)&&isText(created))
      check(Number.isInteger(size)&&size>0&&size<=3145728&&cursor+size<=file.size)
      const blob=file.slice(cursor,cursor+size,'application/octet-stream')
      await checkAttachment(blob,name)
      check(await digest(await blob.arrayBuffer())===hash)
      files.push({id,event,name,created,blob})
      ids.add(id)
      cursor+=size
    }
    check(cursor===file.size)
    return {farm,files}
  } catch {
    throw Error('อ่านไฟล์สำรองไม่ได้ กรุณาเลือกไฟล์ .pigfarm หรือ JSON จากระบบฟาร์ม ข้อมูลเดิมยังอยู่')
  }
}
