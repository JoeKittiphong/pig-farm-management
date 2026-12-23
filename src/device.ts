import { apply } from './farm'
import type { Farm, Action } from './farm'

export const PHONE = import.meta.env.MODE !== 'server'
export const localUser = { name:'เจ้าของฟาร์ม', id:'device',role:'owner' } as const
export type Evidence = { id:string; event:string; name:string; created:string; blob:Blob }
export type Snapshot = { farm:Farm; files:Evidence[] }
const changed = 'pig-farm:change'
const channel = PHONE && typeof BroadcastChannel==='function' ? new BroadcastChannel(changed) : null

export function watchDevice(callback:()=>void) {
  const focus=()=>{if(!document.hidden) callback()}
  channel?.addEventListener('message',callback)
  document.addEventListener('visibilitychange',focus)
  window.addEventListener('pageshow',focus)
  return ()=>{
    channel?.removeEventListener('message',callback)
    document.removeEventListener('visibilitychange',focus)
    window.removeEventListener('pageshow',focus)
  }
}

function openDB():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    if(!window.isSecureContext||!crypto.randomUUID) return reject(Error('เปิดแอปผ่าน HTTPS หรือ localhost ก่อนใช้งาน'))
    const req=indexedDB.open('pig-farm-personal',1)
    req.onupgradeneeded=()=>{
      const db=req.result
      db.createObjectStore('state')
      db.createObjectStore('documents',{keyPath:'id'})
    }
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(Error('เปิดพื้นที่เก็บข้อมูลไม่ได้ ตรวจสิทธิ์ของเบราว์เซอร์'))
    req.onblocked=()=>reject(Error('ปิดแท็บฟาร์มอื่นแล้วลองใหม่'))
  })
}

export function deviceError(error:unknown) {
  if(error instanceof DOMException) return error.name==='QuotaExceededError'
    ?'พื้นที่ในเครื่องไม่เพียงพอ สำรองข้อมูลและเพิ่มพื้นที่ว่างก่อนลองใหม่'
    :'อ่านหรือเขียนข้อมูลในเครื่องไม่ได้ ตรวจสิทธิ์และพื้นที่ว่าง'
  return error instanceof Error ? error.message : 'ไม่สามารถบันทึกข้อมูลได้'
}

// Check the current revision and commit in the same IndexedDB transaction, including across tabs.
async function access<T>(mode:IDBTransactionMode,includeFiles:boolean,
  run:(current:Snapshot|undefined,store:IDBObjectStore,docs:IDBObjectStore)=>T):Promise<T> {
  const db=await openDB()
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(['state','documents'],mode)
      const state=tx.objectStore('state'), docs=tx.objectStore('documents')
      const data=state.get('current')
      const files=includeFiles?docs.getAll():null
      let result:T
      let cause:unknown
      const ready=files||data
      ready.onsuccess=()=>{
        try {
          result=run(data.result?{farm:data.result,files:files?.result||[]}:undefined,state,docs)
        } catch(e){cause=e;tx.abort()}
      }
      tx.onabort=()=>reject(cause||tx.error||Error('บันทึกไม่สำเร็จ'))
      tx.oncomplete=()=>resolve(result)
    })
  } finally {db.close()}
}

function ensure(current:Snapshot|undefined,shown:Farm):asserts current is Snapshot {
  if(!current||current.farm.farmId!==shown.farmId||current.farm.revision!==shown.revision)
    throw Error('ข้อมูลในเครื่องเปลี่ยนแล้ว กรุณาเปิดข้อมูลล่าสุดก่อนบันทึกอีกครั้ง')
}

export function loadDevice() {
  return access('readwrite',false,(current,state)=>{
    if(current) return current.farm
    const farm:Farm={farmId:crypto.randomUUID(),revision:0,barns:[],pens:[],feeds:[],pigs:[],entries:[]}
    state.add(farm,'current')
    return farm
  })
}

export function deviceSnapshot(shown:Farm) {
  return access('readonly',true,current=>{ensure(current,shown);return current})
}

export async function saveDevice(shown:Farm,action:Action) {
  const farm=await access('readwrite',false,(current,state)=>{
    ensure(current,shown)
    if(action.type==='receive'&&(!action.source?.trim()||!['paid','unpaid'].includes(action.payment))) throw Error('ระบุผู้ขายและสถานะการชำระเงิน')
    if((action.type==='receive'||(action.type==='adjust'&&action.direction==='in'))&&(!action.lot?.trim()||!action.expiry)) throw Error('ระบุล็อตและวันหมดอายุ')
    if(action.type==='issue'&&!action.round) throw Error('เลือกรอบให้อาหาร')
    const updated=apply(current.farm,{...action,operator:localUser.name})
    if(updated===current.farm) return updated
    updated.revision=(current.farm.revision||0)+1
    state.put(updated,'current')
    return updated
  })
  channel?.postMessage('saved')
  return farm
}

export async function addEvidence(shown:Farm,file:Evidence) {
  const farm=await access('readwrite',false,(current,state,docs)=>{
    ensure(current,shown)
    if(!current.farm.entries.some(e=>e.id===file.event)) throw Error('ไม่พบรายการต้นทาง')
    docs.add(file)
    const updated={...current.farm,revision:(shown.revision||0)+1}
    state.put(updated,'current')
    return updated
  })
  channel?.postMessage('saved')
  return farm
}

export async function replaceDevice(shown:Farm,replacement:Snapshot) {
  const farm=await access('readwrite',true,(current,state,docs)=>{
    ensure(current,shown)
    // A failed import rolls back the data, files and recovery copy together.
    if(current.farm.entries.length||current.farm.barns.length||current.farm.feeds.length||current.files.length)
      state.put(current,'previous')
    const updated={...replacement.farm,farmId:crypto.randomUUID(),revision:0}
    state.put(updated,'current')
    docs.clear()
    for(const f of replacement.files) docs.add(f)
    return updated
  })
  channel?.postMessage('restored')
  return farm
}

export async function previousSnapshot():Promise<Snapshot|undefined> {
  const db=await openDB()
  try {
    return await new Promise((resolve,reject)=>{
      const request=db.transaction('state').objectStore('state').get('previous')
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
  } finally {db.close()}
}
