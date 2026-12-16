import { useState,useEffect } from 'react'
import type { FormEvent,ReactNode } from 'react'
import type { Farm } from './farm'
import { titles, dateLabel } from './journal'
import { PiggyBank } from './icons'

const roles={owner:'เจ้าของฟาร์ม',worker:'ผู้ดูแลคอก',vet:'สัตวแพทย์',accountant:'ฝ่ายบัญชี'}
export type User={id:string;name:string;role:keyof typeof roles}
type Admin={users:(User & {active:number})[];logs:{seq:number;at:string;actor:string;action:string;target:string}[];docs:{id:string;event:string;name:string;author:string}[]}
export const headers=(user:User)=>({'Content-Type':'application/json','X-Profile':user.id})
export const roleName=(u:User)=>roles[u.role]
async function call(path:string,options?:RequestInit) {
  const response=await fetch('/api/'+path,options)
  const data=await response.json()
  if(!response.ok) throw Error(data.error)
  return data
}
export function SignIn({children}:{children:(user:User)=>ReactNode}) {
  const [session,set]=useState<{user?:User;setup?:boolean}>()
  const [error,show]=useState('')
  const [pending,busy]=useState(false)
  useEffect(()=>{call('session').then(set).catch(()=>show('ติดต่อเซิร์ฟเวอร์ไม่ได้'))},[])
  if(session?.user) return children(session.user)
  async function submit(ev:FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const data=Object.fromEntries(new FormData(ev.currentTarget))
    if(session?.setup&&data.password!==data.confirm) return show('รหัสผ่านไม่ตรงกัน')
    busy(true)
    try {
      const user=await call('login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,setup:session?.setup?'yes':'no'})})
      set({user})
    } catch(e){show((e as Error).message)} finally {busy(false)}
  }
  return <main className="loading login"><form className="panel fields" onSubmit={submit}>
    <div className="brand"><span><PiggyBank/></span><strong>ฟาร์มหมูขุน</strong></div>
    {session?<><h2>{session.setup?'สร้างบัญชีเจ้าของฟาร์ม':'เข้าสู่ระบบ'}</h2>
    {session.setup&&<small>ตั้งครั้งแรกบนเครื่องนี้ เก็บรหัสผ่านไว้ในที่ปลอดภัย จากนั้นเพิ่มทีมงานได้ที่เมนูจัดการ</small>}
    <label>ชื่อผู้ใช้<input name="name" autoComplete="username" required maxLength={60} minLength={2}/></label>
    <label>รหัสผ่าน{session.setup?' (อย่างน้อย 12 ตัวอักษร)':''}<input type="password" autoComplete={session.setup?'new-password':'current-password'} minLength={12} maxLength={128} name="password" required/></label>
    {session.setup&&<label>ยืนยันรหัสผ่าน<input name="confirm" type="password" autoComplete="new-password" required/></label>}
    <button disabled={pending} className="primary">{session.setup?'เริ่มใช้งาน':'เข้าสู่ระบบ'}</button></>:<button className="secondary" type="button" onClick={()=>location.reload()}>โหลดใหม่</button>}
    {error&&<p className="error" role="alert">{error}</p>}
  </form></main>
}

export function AdminPanel({user,farm}:{user:User;farm:Farm}) {
  const [admin,set]=useState<Admin>()
  const [status,show]=useState('')
  const [pending,busy]=useState(false)
  const [reset,select]=useState<User>()
  const [event,choose]=useState('')
  const [backup,message]=useState('')
  async function copy(manual:boolean) {
    try {
      const result=await call('backup',manual?{method:'POST',headers:headers(user),body:'{}'}:undefined)
      message(result.message)
    } catch(e) {if(manual) message((e as Error).message)}
  }
  async function refresh(a?:Record<string,string>,form?:HTMLFormElement) {
    busy(true)
    try {
      const result=await call('users',a?{method:'POST',headers:headers(user),body:JSON.stringify(a)}:undefined)
      set(result)
      if(a) {
        if(a.op==='reset'&&a.id===user.id) return location.reload()
        form?.reset()
        select(undefined)
        show('บันทึกบัญชีแล้ว')
      }
    } catch(e){show((e as Error).message)} finally {busy(false)}
  }
  useEffect(()=>{void refresh();void copy(false)},[])
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>
    void refresh(reset?{...data,op:'reset',id:reset.id}:{...data,op:'create'},e.currentTarget)
  }
  async function attach(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form=e.currentTarget
    const file=new FormData(form).get('file') as File
    if(file.size>3145728) return show('ไฟล์ต้องไม่เกิน 3 MB')
    busy(true)
    try {
      await call('documents/'+event,{method:'POST',headers:{'X-Profile':user.id,'X-File':encodeURIComponent(file.name)},body:file})
      form.reset()
      await refresh()
      show('บันทึกเอกสารแล้ว')
    } catch(e){show((e as Error).message)} finally {busy(false)}
  }
  return <>
    {status&&<div role="status" className="context admin-status">{status}</div>}
    {backup&&<section className="panel"><div className="section-head"><h2>สำรองข้อมูลทั้งระบบ</h2>
      <button className="secondary" onClick={()=>void copy(true)}>สำรองตอนนี้</button></div>
      <small style={{overflowWrap:'anywhere'}}>{backup}</small>
      <small>รวมบัญชี เอกสารแนบ และประวัติการทำงาน เก็บไฟล์ในที่จำกัดสิทธิ์</small></section>}
    <section className="panel"><h2>ทีมงานและสิทธิ์</h2>
      {admin?.users.map(u=><div className="job" key={u.id}><strong>{u.name}</strong><span>{roles[u.role]} · {u.active?'ใช้งาน':'ปิดอยู่'}</span>
        <div className="actions"><button className="secondary" onClick={()=>select(u)}>เปลี่ยนรหัส</button>
        {u.role!=='owner'&&<button className="link" disabled={pending} onClick={()=>void refresh({op:'toggle',id:u.id})}>{u.active?'ปิดบัญชี':'เปิดบัญชี'}</button>}</div></div>)}
      <form className="fields" key={reset?.id||'add'} onSubmit={submit}>
        <strong>{reset?'เปลี่ยนรหัสของ '+reset.name:'เพิ่มสมาชิก'}</strong>
        {!reset&&<div className="pair"><label>ชื่อผู้ใช้<input name="name" minLength={2} maxLength={60} required/></label>
          <label>สิทธิ์<select name="role"><option value="worker">ผู้ดูแลคอก</option><option value="vet">สัตวแพทย์</option><option value="accountant">ฝ่ายบัญชี</option></select></label></div>}
        {reset?.role==='owner'&&<label>รหัสผ่านเดิม<input type="password" name="old" required/></label>}
        <label>รหัสผ่านใหม่ (อย่างน้อย 12 ตัวอักษร)<input type="password" name="password" minLength={12} maxLength={128} required autoComplete="new-password"/></label>
        <div className="actions"><button className="primary" disabled={pending}>{reset?'บันทึกรหัสผ่าน':'สร้างบัญชี'}</button>
          {reset&&<button type="button" className="secondary" onClick={()=>select(undefined)}>ยกเลิก</button>}</div>
      </form>
    </section>
    <section className="panel"><h2>หลักฐานประกอบรายการ</h2>
      <form className="fields" onSubmit={attach}>
        <label>รายการ<select value={event} onChange={e=>choose(e.target.value)} required><option value="">เลือกรายการ</option>{[...farm.entries].reverse().map(e=><option value={e.id} key={e.id}>{dateLabel(e.day)} · {titles[e.type]} · {e.ref||e.note.slice(0,35)} · {e.id.slice(0,8)}</option>)}</select></label>
        <label>PDF, PNG หรือ JPG ไม่เกิน 3 MB<input type="file" name="file" accept=".jpg,.jpeg,.png,.pdf" required/></label>
        <button className="secondary" disabled={pending}>แนบหลักฐาน</button>
      </form>
      {admin?.docs.filter(d=>!event||d.event===event).map(d=><div key={d.id} className="group">
        <a href={'/api/documents/'+d.id} download>{d.name}</a><small>{d.author} · {d.event.slice(0,8)}</small>
      </div>)}
    </section>
    <section className="panel"><h2>ประวัติการทำงานล่าสุด</h2>
      {admin?.logs.map(l=><div key={l.seq} className="job"><small>{new Date(l.at).toLocaleString('th-TH')}</small><strong>{l.actor} · {titles[l.action]||l.action}</strong><small>{l.target}</small></div>)}
    </section>
  </>
}
