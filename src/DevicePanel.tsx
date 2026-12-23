import { useEffect,useState } from 'react'
import type { FormEvent } from 'react'
import type { Farm } from './farm'
import { dayOf } from './farm'
import { addEvidence,deviceError,deviceSnapshot,previousSnapshot,replaceDevice } from './device'
import type { Evidence,Snapshot } from './device'
import { dateLabel,titles } from './journal'
import { checkAttachment,pack,unpack } from './archive'
import { InstallPanel } from './Install'

function saveFile(blob:Blob,name:string){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}

export function DevicePanel({farm,accept}:{farm:Farm;accept:(farm:Farm)=>void}) {
  const [error,warn]=useState('')
  const [message,tell]=useState('')
  const [busy,lock]=useState(false)
  const [persistent,persist]=useState(false)
  const [selected,select]=useState('')
  const [files,load]=useState<Evidence[]>([])
  const [pending,stage]=useState<{snapshot:Snapshot;name:string}>()
  const [previous,remember]=useState(false)
  useEffect(()=>{
    let cancelled=false
    deviceSnapshot(farm).then(s=>{if(!cancelled) load(s.files)}).catch(e=>warn(deviceError(e)))
    previousSnapshot().then(s=>{if(!cancelled) remember(!!s)}).catch(e=>warn(deviceError(e)))
    void navigator.storage?.persisted?.().then(persist).catch(()=>{})
    return ()=>{cancelled=true}
  },[farm])
  async function run(fn:()=>Promise<void>){
    if(busy) return
    lock(true)
    tell('');warn('')
    try {await fn()} catch(e){warn(deviceError(e))} finally{lock(false)}
  }
  function exportFarm(){
    void run(async()=>{
      const snapshot=await deviceSnapshot(farm)
      const data=await pack(snapshot)
      saveFile(data,'pig-farm-'+dayOf()+'.pigfarm')
      tell('สร้างไฟล์แล้ว ตรวจว่าไฟล์ถูกบันทึกในเครื่องก่อนปิดหน้านี้')
    })
  }
  function attach(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=e.currentTarget
    const file=new FormData(form).get('file') as File
    void run(async()=>{
      await checkAttachment(file,file.name)
      const updated=await addEvidence(farm,{id:crypto.randomUUID(),event:selected,blob:file,name:file.name,created:new Date().toISOString()})
      accept(updated)
      form.reset()
      tell('เก็บเอกสารในเครื่องแล้ว')
    })
  }
  function restore(){
    if(!pending) return
    void run(async()=>{
      const data=await replaceDevice(farm,pending.snapshot)
      stage(undefined);select('');accept(data)
      tell('กู้ข้อมูลสำเร็จ')
    })
  }
  return <>
    {(message||error)&&<div role={error?'alert':'status'} className={'admin-status '+(error?'warning':'context')}>{error||message}</div>}
    <InstallPanel/>
    <section className="panel device-card">
      <h2>ข้อมูลในเครื่อง</h2>
      <strong>{farm.pigs.filter(p=>p.status==='active').length} ตัวที่เลี้ยง · {farm.entries.length} รายการ · {files.length} ไฟล์แนบ</strong>
      <p>ข้อมูลอยู่บนอุปกรณ์นี้เท่านั้น สำรองไว้อีกที่ก่อนเปลี่ยนมือถือ ล้างข้อมูลเว็บ หรือลบแอป</p>
      <button className="primary" disabled={busy} onClick={exportFarm}>สำรองข้อมูลพร้อมไฟล์แนบ</button>
      <small>ไฟล์ .pigfarm มีข้อมูลฟาร์มและเอกสารทั้งหมด ไม่ได้เข้ารหัส ควรเก็บไว้ในที่ส่วนตัว</small>
      {persistent?<small>เบราว์เซอร์อนุญาตให้เก็บข้อมูลถาวรแล้ว</small>:navigator.storage?.persist&&
        <button disabled={busy} className="secondary" onClick={()=>void run(async()=>{
          const ok=await navigator.storage.persist()
          persist(ok)
          if(!ok) tell('เบราว์เซอร์ยังไม่อนุญาตให้เก็บถาวร ควรสำรองข้อมูลสม่ำเสมอ')
        })}>ขอให้เบราว์เซอร์เก็บข้อมูลถาวร</button>}
    </section>
    <section className="panel device-card">
      <h2>นำเข้าหรือกู้ข้อมูล</h2>
      <small>เลือกไฟล์ .pigfarm หรือ JSON จากเมนูรายงานของรุ่นเดิม ไฟล์ JSON รุ่นเดิมไม่มีเอกสารแนบ</small>
      <label className="file-label">เลือกไฟล์สำรอง<input type="file" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0]
        e.target.value=''
        if(!file) return
        stage(undefined)
        void run(async()=>stage({name:file.name,snapshot:await unpack(file)}))
      }}/></label>
      {previous&&<button className="link" disabled={busy} onClick={()=>void run(async()=>{
        const snapshot=await previousSnapshot()
        if(snapshot) stage({name:'ข้อมูลก่อนนำเข้าครั้งล่าสุด',snapshot})
      })}>ดูข้อมูลก่อนนำเข้าครั้งล่าสุด</button>}
      {pending&&<div className="warning device-card">
        <strong>{pending.name}</strong>
        <span>หมูทั้งหมด {pending.snapshot.farm.pigs.length} ตัว · {pending.snapshot.farm.entries.length} รายการ · {pending.snapshot.files.length} ไฟล์แนบ</span>
        <p>การยืนยันจะแทนที่ข้อมูลปัจจุบันทั้งชุด รวมถึงไฟล์แนบ ระบบเก็บชุดก่อนหน้าไว้ย้อนกลับได้หนึ่งครั้ง</p>
        <div className="actions"><button className="secondary" disabled={busy} onClick={()=>stage(undefined)}>ยกเลิก</button>
          <button className="primary" disabled={busy} onClick={restore}>ยืนยันแทนที่ข้อมูล</button></div>
      </div>}
    </section>
    <section className="panel device-card">
      <h2>เอกสารประกอบรายการ</h2>
      {farm.entries.length?<form className="fields" onSubmit={attach}>
        <label>รายการ<select value={selected} onChange={e=>select(e.target.value)} required>
          <option value="">เลือกรายการ</option>
          {[...farm.entries].reverse().map(e=><option key={e.id} value={e.id}>{dateLabel(e.day)} · {titles[e.type]} · {e.ref||e.note.slice(0,32)} · {e.id.slice(0,8)}</option>)}
        </select></label>
        <label>PDF, JPG หรือ PNG ไม่เกิน 3 MB<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" required/></label>
        <button className="secondary" disabled={busy}>แนบเอกสาร</button>
      </form>:<small>เพิ่มรายการในฟาร์มก่อนแนบเอกสาร</small>}
      {files.filter(d=>!selected||d.event===selected).map(d=><button key={d.id} className="animal" onClick={()=>saveFile(d.blob,d.name)}>
        <span>{d.name}</span><small>ดาวน์โหลด</small></button>)}
    </section>
  </>
}
