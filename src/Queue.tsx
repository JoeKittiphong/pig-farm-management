import { useState } from 'react'
import type { Action,Farm } from './farm'
import type { User } from './Accounts'
import { headers } from './Accounts'
import { titles,penLabel } from './journal'

export const canHold=['issue','check','symptom','pig-note','weight','handover']
type Draft={action:Action; heads:string; label:string}
const key=(user:User,farm:Farm)=>'farm-queue-'+user.id+'-'+farm.farmId
function members(farm:Farm,a:Action) {
  return farm.pigs.filter(p=>p.status==='active'&&
    (a.members?a.members.split(',').includes(p.id):a.pig?p.id===a.pig:p.pen===a.pen)).map(p=>p.id+'@'+p.pen).sort().join(',')
}
function read(user:User,farm:Farm):Draft[] {
  try {return JSON.parse(localStorage.getItem(key(user,farm))||'[]')}
  catch {return []}
}
export function enqueue(user:User,farm:Farm,action:Action) {
  const rows=read(user,farm)
  if(rows.some(r=>r.action.id===action.id)) return
  const tags=farm.pigs.filter(p=>action.members?.split(',').includes(p.id)||p.id===action.pig).map(p=>p.tag)
  const label=[action.day,action.time,titles[action.type],penLabel(farm,action.pen),tags.join(', '),
    farm.feeds.find(f=>f.id===action.feed)?.name,action.round,action.kg&&action.kg+' กก.',action.weight&&action.weight+' กก.',
    action.water,action.climate,action.appetite,action.result,action.note,action.due,action.owner,action.shift].filter(Boolean).join(' · ')
  localStorage.setItem(key(user,farm),JSON.stringify([...rows,{action,heads:members(farm,action),label}]))
}
export function Queue({user,farm,update}:{user:User;farm:Farm;update:(farm:Farm)=>void}) {
  const [msg,set]=useState('')
  const [busy,lock]=useState(false)
  const rows=read(user,farm)
  function remove(id:string) {
    localStorage.setItem(key(user,farm),JSON.stringify(read(user,farm).filter(r=>r.action.id!==id)))
    update({...farm})
  }
  async function send({action:a,heads}:Draft) {
    lock(true)
    try {
      const res=await fetch('/api/farm')
      if(!res.ok||res.headers.get('x-profile')!==user.id) throw Error('กรุณาเข้าสู่ระบบใหม่ด้วยบัญชีเดิม')
      const latest:Farm=await res.json()
      if(latest.farmId!==farm.farmId) throw Error('เปิดอยู่คนละฐานฟาร์ม')
      update(latest)
      if(!latest.entries.some(e=>e.id===a.id)){
        if(members(latest,a)!==heads) throw Error('มีการเปลี่ยนหมูในคอก ตรวจสอบรายการก่อนลงใหม่ด้วยตนเอง')
        if(latest.revision!==farm.revision) throw Error('เพิ่งได้รับข้อมูลใหม่ ตรวจสอบก่อนกดส่งอีกครั้ง')
        if(a.revision!==String(latest.revision)&&!confirm('มีการเปลี่ยนข้อมูลหลังบันทึกร่าง ตรวจแล้วว่าไม่มีรายการซ้ำและต้องการส่งใช่หรือไม่')) return
      }
      const post=await fetch('/api/farm',{method:'POST',headers:headers(user),body:JSON.stringify({...a,revision:String(latest.revision)})})
      const data=await post.json()
      if(!post.ok) throw Error(data.error)
      remove(a.id)
      update(data)
      set('ส่งรายการแล้ว')
    } catch(e) {set(e instanceof TypeError?'ยังติดต่อเซิร์ฟเวอร์ไม่ได้':(e as Error).message)} finally {lock(false)}
  }
  return rows.length?<section className="panel"><h2>รอตรวจและส่งจากเครื่องนี้ · {rows.length}</h2>
    <small>ยอดในระบบยังไม่รวมร่าง ตรวจเทียบกับสมุดรายวันก่อนส่งทีละรายการ</small>
    {rows.map(r=><div key={r.action.id} className="group"><div>{r.label}</div>
      <div className="actions"><button className="secondary" disabled={busy} onClick={()=>void send(r)}>ตรวจและส่ง</button>
      <button className="link" disabled={busy} onClick={()=>{if(confirm('ทิ้งร่างนี้ถาวรหรือไม่'))remove(r.action.id)}}>ทิ้งร่าง</button></div>
    </div>)}
    {msg && <p role="status">{msg}</p>}
  </section>:null
}
