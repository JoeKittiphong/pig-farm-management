import { useEffect, useState } from 'react'
import { PHONE } from './device'

type InstallPrompt = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
let prompt:InstallPrompt|undefined
let worker:ServiceWorkerRegistration|undefined
let status:'loading'|'ready'|'failed'='loading'
const notify=()=>window.dispatchEvent(new Event('pwa-state'))
const installed=()=>matchMedia('(display-mode: standalone)').matches||(navigator as Navigator & {standalone?:boolean}).standalone

if(PHONE) {
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault()
    prompt=e as InstallPrompt
    notify()
  })
  window.addEventListener('appinstalled',()=>{prompt=undefined;notify()})
  if('serviceWorker' in navigator && import.meta.env.PROD) {
    const service=navigator.serviceWorker
    if(service.controller) status='ready'
    service.register('./sw.js',{updateViaCache:'none'}).catch(async error=>{
      const current=await service.getRegistration()
      if(!current?.active) throw error
      return current
    }).then(reg=>{
      worker=reg
      const track=()=>{
        const next=reg.installing
        next?.addEventListener('statechange',()=>{
          if(next.state==='redundant'&&!reg.active) status='failed'
          notify()
        })
      }
      track()
      reg.addEventListener('updatefound',track)
      return service.ready
    }).then(()=>{status='ready';notify()}).catch(()=>{status=service.controller?'ready':'failed';notify()})
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden && navigator.onLine) void worker?.update().catch(()=>{})
    })
  } else status='failed'
}

function usePwa(){
  const [,redraw]=useState(0)
  useEffect(()=>{
    const render=()=>redraw(n=>n+1)
    window.addEventListener('pwa-state',render)
    render()
    return ()=>window.removeEventListener('pwa-state',render)
  },[])
  return {standalone:!!installed(), ready:status==='ready', update:!!worker?.waiting&&!!worker.active}
}

export function PhoneStatus({online,manage}:{online:boolean;manage:()=>void}) {
  const {ready,standalone,update}=usePwa()
  return <button type="button" className="phone-status" onClick={manage}>
    <i className={ready?'ok':''}/>{update?'อัปเดตพร้อมแล้ว':!online?'ออฟไลน์':!ready?'ตรวจการติดตั้ง':standalone?'ในเครื่อง':'ติดตั้งแอป'}
  </button>
}

export function InstallPanel() {
  const {standalone,ready,update}=usePwa()
  const [message,set]=useState('')
  async function install(){
    if(!prompt) return
    const current=prompt
    prompt=undefined
    try{
      await current.prompt()
      const response=await current.userChoice
      set(response.outcome==='accepted'?'ตรวจไอคอนบนหน้าจอหลัก':'ติดตั้งภายหลังผ่านเมนูเบราว์เซอร์ได้')
    }catch{set('เลือกติดตั้งผ่านเมนูของเบราว์เซอร์')}
    notify()
  }
  function upgrade(){
    if(!worker?.waiting) return location.reload()
    navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true})
    worker.waiting.postMessage('ACTIVATE')
  }
  return <section className="panel device-card">
    <div className="section-head"><h2>{standalone?'ติดตั้งแอปแล้ว':'ติดตั้งบนหน้าจอหลัก'}</h2>
      {prompt&&!standalone&&<button className="primary" onClick={install}>ติดตั้งแอป</button>}</div>
    <span role="status" className={'badge '+(ready?'done':'')}>{ready?'พร้อมเปิดออฟไลน์':status==='failed'?'ยังเปิดใหม่แบบออฟไลน์ไม่ได้':'กำลังเก็บไฟล์แอป'}</span>
    {!standalone&&<div className="instructions">
      <p><b>iPhone</b> เปิดใน Safari แตะแชร์ › เพิ่มไปยังหน้าจอโฮม › เปิดเป็นเว็บแอป › เพิ่ม</p>
      <p><b>Android</b> เปิดใน Chrome แตะเมนู ⋮ › ติดตั้งและสร้างทางลัด › ติดตั้ง หรือเพิ่มลงในหน้าจอหลัก</p>
      <small>เปิดจากไอคอนที่ติดตั้งแล้วก่อนเริ่มลงข้อมูลจริง บางเครื่องอาจแยกพื้นที่เก็บของแอปกับเบราว์เซอร์</small>
    </div>}
    {update&&<button className="secondary" onClick={upgrade}>อัปเดตแอปและเปิดใหม่</button>}
    {message&&<p>{message}</p>}
  </section>
}
