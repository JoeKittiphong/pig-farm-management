import { AdminPanel, SignIn, headers, roleName } from './Accounts'
import type { User } from './Accounts'
import { Dispensary, ShiftBoard } from './Workflows'
import { canHold, enqueue, Queue } from './Queue'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Activity, ArrowUpRight, Boxes, Check, ChevronLeft, ChevronRight, ClipboardList, House, LayoutDashboard, PackagePlus, PiggyBank, Plus, Search, Wheat, X } from './icons'
import { dayOf, estimateDays, inventory } from './farm'
import type { Action, Entry, Farm } from './farm'
import { FarmMap } from './FarmMap'
import type { Position } from './layout'
import './style.css'
import './work.css'

import { Fields } from './Fields'
import type { Modal } from './Fields'
import { dateLabel, History, money, number, titles, penLabel } from './journal'
import { Daily, Health, Home, Lots, Reports } from './Views'
import { releaseDay, subjects } from './operations'
import { PHONE, deviceError, loadDevice, localUser, saveDevice, watchDevice } from './device'
import { DevicePanel } from './DevicePanel'
import { PhoneStatus } from './Install'
import { PhoneNav } from './PhoneNav'
import './phone.css'

const tabs = [
  { id: 'home', label: 'ภาพรวม', Icon: LayoutDashboard, detail:'ติดตามงานประจำวันและสถานะฟาร์ม' },
  { id: 'daily', label: 'สมุดรายวัน', Icon: ClipboardList, detail:'เช็กการให้อาหาร ตรวจคอก และบันทึกงานฟาร์ม' },
  { id: 'pens', label: 'โรงเรือน', Icon: House, detail:'ดูโรงเรือน รับลูกหมู และติดตามหมูรายตัว' },
  { id: 'health', label: 'สุขภาพ', Icon: Activity, detail:'นัดวัคซีน ติดตามอาการ และตรวจระยะหยุดยา' },
  { id: 'stock', label: 'คลังอาหาร', Icon: Boxes, detail:'ติดตามล็อตอาหาร การใช้งาน และต้นทุน' },
  { id: 'meds', label:'เวชภัณฑ์',Icon:Boxes,detail:'รับเข้า ติดตามยอดคงเหลือ และตรวจล็อตที่ใช้กับหมู' },
  { id: 'finance', label: 'บัญชี', Icon: PiggyBank, detail:'เงินสดรับจ่ายตามวันที่บันทึกการชำระ' },
  { id: 'reports', label: 'รายงาน', Icon: ArrowUpRight, detail:'ตรวจสอบประวัติ ส่งออกข้อมูล และดูผลการเลี้ยง' },
  { id:'admin',label:PHONE?'ข้อมูลของฉัน':'จัดการ',Icon:House,detail:PHONE?'การติดตั้ง สำรองข้อมูล และเอกสารแนบ':'บัญชีผู้ใช้ เอกสารแนบ และประวัติการทำงาน' },
] as const
type View = typeof tabs[number]['id']

function App(){
  if(PHONE) return <Workspace user={localUser}/>
  return <SignIn>{user=><Workspace user={user}/>}</SignIn>
}
function Workspace({user}:{user:User}) {
  const owner=user.role==='owner'
  const views=owner?[...tabs]:tabs.filter(t=>(user.role==='worker'?['daily']:user.role==='vet'?['health','meds']:['finance']).includes(t.id))
  const [online,connected]=useState(navigator.onLine)
  const [fresh,notice]=useState(false)
  const [showAnimals,animals]=useState('')
  const [animalQuery,searchAnimal]=useState('')
  useEffect(()=>{
    const on=()=>connected(true),off=()=>connected(false)
    window.addEventListener('online',on)
    window.addEventListener('offline',off)
    return ()=>{window.removeEventListener('online',on);window.removeEventListener('offline',off)}
  },[])
  async function logout(){
    try{
      const res=await fetch('/api/logout',{method:'POST',headers:headers(user),body:'{}'})
      if(res.ok||[401,403].includes(res.status)) location.reload()
      else setToast('ออกจากระบบไม่สำเร็จ')
    } catch{setToast('ต้องเชื่อมต่อก่อนออกจากระบบ')}
  }
  const [loadedFarm, setFarm] = useState<Farm>()
  const [mode,setMode] = useState('')
  const [view, setView] = useState<View>(views[0].id)
  const [mapBarnId, setMapBarn] = useState('')
  const [barnId, setBarn] = useState('')
  const [penId, setPen] = useState('')
  const [pigId, setPig] = useState('')
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<Modal>()
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')
  const pending = useRef<Action | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [today,setToday] = useState(dayOf())
  useEffect(()=>{
    const timer = window.setInterval(()=>setToday(dayOf()),30000)
    return ()=>window.clearInterval(timer)
  },[])

  async function load() {
    setLoadError('')
    if(PHONE){
      try {setFarm(await loadDevice());notice(false)}
      catch(e){setLoadError(deviceError(e))}
      return
    }
    try {
      const response = await fetch('/api/farm')
      if(response.status===401 || (response.ok&&response.headers.get('x-profile')!==user.id)) return location.reload()
      if (!response.ok) throw Error()
      connected(true)
      notice(false)
      setMode(response.headers.get('X-Farm-Mode') || '')
      setFarm(await response.json())
    } catch { setLoadError('เชื่อมต่อข้อมูลฟาร์มไม่ได้') }
  }
  useEffect(() => { void load() }, [])
  useEffect(()=>{
    if(!loadedFarm||busy) return
    if(PHONE) return watchDevice(()=>{
      setToday(dayOf())
      void loadDevice().then(data=>{
        if(data.farmId!==loadedFarm.farmId||data.revision!==loadedFarm.revision) notice(true)
      }).catch(e=>setLoadError(deviceError(e)))
    })
    const timer=setInterval(async()=>{
      if(document.hidden) return
      try{
        const res=await fetch('/api/revision')
        if(res.status===401) return location.reload()
        if(!res.ok) return
        const info=await res.json()
        if(info.user!==user.id||info.farmId!==loadedFarm.farmId) return location.reload()
        connected(true)
        notice(info.revision!==loadedFarm.revision)
      }catch{connected(false)}
    },15000)
    return ()=>clearInterval(timer)
  },[loadedFarm,busy])
  function accept(data:Farm){setFarm(data);connected(true);notice(false)}
  useEffect(() => {
    if (modal) dialog.current?.showModal()
    else dialog.current?.close()
  }, [modal])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  async function saveLayout(scope: string, item: string, position: Position, id: string) {
    const fields = Object.fromEntries(Object.entries(position).map(([key, value]) => [key, String(value)]))
    if(PHONE){
      try {
        setFarm(await saveDevice(loadedFarm!,{...fields,type:'layout',scope,item,id}))
        setToast('บันทึกผังในเครื่องแล้ว')
      } catch(e){throw Error(deviceError(e))}
      return
    }
    try {
      const response = await fetch('/api/farm', {
        method: 'POST',
        headers: headers(user),
        body: JSON.stringify({ ...fields, type: 'layout', scope, item, id, revision:String(loadedFarm?.revision), farmId:loadedFarm?.farmId }),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error)
      accept(result)
      setToast('บันทึกผังเรียบร้อย')
    } catch (cause) {
      if (cause instanceof TypeError) throw Error('เชื่อมต่อไม่ได้ ลองกดบันทึกอีกครั้ง')
      throw cause
    }
  }
  function navigate(next: View) {
    if(PHONE) window.scrollTo(0,0)
    setView(next); setMapBarn('')
    setBarn('')
    setPen('')
    setPig('')
    setQuery('')
  }
  function openPen(id: string) {
    if(PHONE) window.scrollTo(0,0)
    setView('pens')
    setBarn(loadedFarm?.pens.find(p => p.id === id)?.barn ?? '')
    setPen(id)
    setPig('')
    setQuery('')
  }
  function open(next: Modal) {
    pending.current = null
    setError('')
    setModal(next)
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !modal) return
    const fields = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value)]))
    const payload = { ...modal, ...fields, revision: String(loadedFarm?.revision), farmId:loadedFarm?.farmId }
    const fingerprint = JSON.stringify(payload)
    const previous = pending.current
    const action = { ...payload, id: previous?.fingerprint === fingerprint ? previous.id : crypto.randomUUID(), fingerprint }
    pending.current = action as Action
    setBusy(true)
    setError('')
    try {
      if(PHONE) {
        setFarm(await saveDevice(loadedFarm!,{...payload,id:action.id} as Action))
        if(modal.type==='barn'){navigate('pens');setBarn(action.id)}
        if(modal.type==='pen'){navigate('pens');setBarn(modal.barn!);setPen(action.id)}
      } else {
        const response = await fetch('/api/farm', { method: 'POST', headers: headers(user), body: JSON.stringify({ ...action, fingerprint:undefined }) })
        const result = await response.json()
        if (!response.ok) throw Error(result.error)
        accept(result)
      }

      if (modal.type === 'register') openPen(fields.pen || modal.pen!)
      if (modal.type === 'check' && fields.result !== 'ปกติ') setToast('บันทึกแล้ว · ระบุเบอร์หูที่พบอาการในเมนูสุขภาพ')
      if (modal.type === 'move') openPen(fields.pen)
      setModal(undefined)
      if (modal.type!=='check' || fields.result==='ปกติ') setToast('บันทึกเรียบร้อย')
    } catch (e) {
      if(PHONE) setError(deviceError(e))
      else if(e instanceof TypeError && loadedFarm && canHold.includes(action.type)){
        try{
          const {fingerprint:_,...draft}=action
          enqueue(user,loadedFarm,draft as Action)
          connected(false)
          setToast('เก็บร่างบนเครื่องนี้แล้ว ตรวจและส่งเมื่อออนไลน์')
          setModal(undefined)
        } catch {setError('บันทึกร่างไม่ได้ โปรดเก็บฟอร์มไว้แล้วลองอีกครั้ง')}
      } else setError(e instanceof TypeError?'ต้องเชื่อมต่อก่อนทำรายการนี้':(e as Error).message)
    } finally { setBusy(false) }
  }

  if (!loadedFarm) return <main className="loading">{loadError ? <><p>{loadError}</p><button className="primary" onClick={load}>ลองใหม่</button></> : 'กำลังโหลดข้อมูลฟาร์ม…'}</main>

  const farm = loadedFarm
  const all = farm.entries
  const active = farm.pigs.filter(p => p.status === 'active')
  const mapBarn = farm.barns.find(b => b.id === mapBarnId)
  const barn = farm.barns.find(b => b.id === barnId)
  const pen = farm.pens.find(p => p.id === penId)
  const pig = farm.pigs.find(p => p.id === pigId)
  const feedRows = farm.feeds.map(f => ({ ...f, ...inventory(farm, f.id), days: estimateDays(farm, f.id) }))
  const issued = all.filter(e => e.type === 'issue')
  const purchase = all.filter(e => e.type === 'receive').reduce((sum, e) => sum + (e.cost ?? 0), 0)
  const totalIssue = -issued.reduce((sum, e) => sum + (e.cost ?? 0), 0)
  const tab = tabs.find(t=>t.id===view)!
  const pageTitle = view==='home' ? 'ภาพรวมฟาร์ม' : pig ? 'หมูเบอร์ '+pig.tag : pen?.name ?? barn?.name ?? tab.label
  const history = (entries:Entry[]) => <History farm={farm} entries={entries}/>
  const release = pig && releaseDay(farm,pig.id)
  const weights = pig ? all.filter(e=>subjects(e).includes(pig.id) && e.weight && subjects(e).length===1 && e.type!=='dead') : []
  const last = weights.at(-1), first = weights[0]
  const days = last && (Date.parse(last.day)-Date.parse(first.day))/86400000

  function renderPenMap(building: Farm['barns'][number]) {
    return <FarmMap key={building.id} farm={farm} scope={building.id} title={'แผนผังคอก · ' + building.name}
      onSave={saveLayout} onAdd={() => open({ type: 'pen', barn: building.id })}
      onSelect={item => openPen(item.id)}/>
  }

  function metric(label: string, value: ReactNode, icon: ReactNode, detail: string) {
    return <div className="card metric"><span className="tile-icon">{icon}</span><span className="muted">{label}</span><strong>{value}</strong><small>{detail}</small></div>
  }

  const form = modal && <form onSubmit={submit} key={[modal.type, modal.pen, modal.pig].join('-')}>
    <header className="dialog-head"><h2>{titles[modal.type]}</h2><button type="button" className="icon-button" aria-label="ปิด" disabled={busy} onClick={() => setModal(undefined)}><X size={20}/></button></header>
    <div className="fields">
      <Fields user={user} farm={farm} modal={modal}/>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <footer className="dialog-foot"><button type="button" className="secondary" disabled={busy} onClick={() => setModal(undefined)}>ยกเลิก</button><button className="primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button></footer>
  </form>

  return <div className={PHONE?'layout phone':'layout'}>
    <header className="app-header"><div className="app-header-inner">
      <div className="brand">{PHONE?<img src="./icon-192.png" alt=""/>:<span><PiggyBank size={25}/></span>}<div><strong>ฟาร์มหมู</strong>
        <small className="database">{PHONE?'บันทึกในเครื่องนี้':mode==='live'?'ฐานฟาร์มจริง':mode==='original'?'ฐานเดิม / ทดลอง':mode==='empty'?'ฐานทดสอบแยก':'ฐานที่กำหนดเอง'}</small></div></div>
      {PHONE&&<PhoneStatus online={online} manage={()=>navigate('admin')}/>}
      <nav className="wide-nav" aria-label="เมนูหลัก">{views.map(({ id, label, Icon }) => <button key={id} className={view === id ? 'selected' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={19}/>{label}</button>)}</nav>
    </div></header>
    {PHONE?<PhoneNav links={views} active={view} go={navigate}/>:<div className="user-strip">
      <span>{user.name} · {roleName(user)}</span>
      <span className="actions"><button className="link" disabled={busy||!!modal} onClick={()=>void load()}>{!online?'ขาดการเชื่อมต่อ · ลองใหม่':fresh?'มีข้อมูลใหม่ · โหลดล่าสุด':'รีเฟรชข้อมูล'}</button>
      <button className="link" onClick={logout}>ออกจากระบบ</button></span>
    </div>}
    <main>
      {view !== 'home' && <div className="top"><span>จัดการฟาร์ม / {tabs.find(t => t.id === view)?.label}</span><span>{dateLabel(today)}</span></div>}
      <div className={view === 'home' ? 'content farm-overview' : 'content'}>
        {PHONE?(fresh||loadError)&&<div className="warning">{loadError||'ข้อมูลเปลี่ยนในอีกหน้าหนึ่ง'} <button className="link" onClick={()=>{navigate('home');void load()}}>เปิดข้อมูลล่าสุด</button></div>:<>
          {(!online||fresh||loadError)&&<p className="warning">{!online?'ออฟไลน์ · งานตรวจคอก ให้อาหาร อาการ ชั่งน้ำหนักและส่งต่องานจะเก็บเป็นร่างในเบราว์เซอร์ เปิดหน้านี้ไว้จนส่งสำเร็จ':loadError||'มีข้อมูลใหม่จากเครื่องอื่น รีเฟรชข้อมูลก่อนทำรายการ'}</p>}
          <Queue user={user} farm={farm} update={accept}/>
        </>}
        <header className="page-head"><div>
          {view === 'pens' && (barn || pen || pig) && <button className="back" onClick={() => pig ? setPig('') : pen ? setPen('') : setBarn('')}><ChevronLeft size={16}/>{pig ? pen?.name : pen ? barn?.name : 'ทุกโรงเรือน'}</button>}
          <h1>{pageTitle}</h1><p>{pig ? [pig.batch, pen?.name, { active: 'กำลังเลี้ยง', sold: 'นำออกแล้ว', dead: 'ตาย' }[pig.status]].join(' · ') : tab.detail}</p>
        </div>{view === 'home' ? <button className="primary" onClick={() => navigate('daily')}><ClipboardList size={17}/> ทำงานวันนี้</button> :
          view==='admin'? null : view==='meds'?owner&&<button className="primary" onClick={()=>open({type:'medicine'})}>รับเวชภัณฑ์</button> :
          view === 'daily' && !owner ? null : view === 'daily' || view==='reports' ? <button className="primary" disabled={!farm.pens.length} onClick={()=>open({type:'register'})}><Plus size={18}/> รับลูกหมู</button> :
          view === 'finance' ? <button className="primary" onClick={()=>open({type:'expense'})}><Plus size={18}/> รายจ่าย</button> :
          view === 'health' ? <button className="primary" disabled={!active.length} onClick={()=>open({type:'plan'})}><Plus size={18}/> นัดวัคซีน</button> :
          view === 'stock' ? <button className="primary" disabled={!farm.feeds.length} onClick={() => open({ type: 'receive' })}><PackagePlus size={18}/> รับอาหารเข้า</button> :
          pig ? pig.status === 'active' && <button className="primary" onClick={() => open({ type: 'pig-note', pig: pig.id })}><Plus size={18}/> เพิ่มบันทึก</button> :
          pen ? <button className="primary" onClick={() => open({ type: 'check', pen: pen.id })}><ClipboardList size={17}/> บันทึกตรวจคอก</button> :
          barn ? null : <button className="primary" onClick={() => open({ type: 'barn' })}><Plus size={18}/> เพิ่มโรงเรือน</button>}
        </header>

        {view==='admin'&&(PHONE?<DevicePanel farm={farm} accept={setFarm}/>:<AdminPanel user={user} farm={farm}/>)}
        {view==='meds'&&<Dispensary farm={farm} open={open} owner={owner}/>}
        {view==='daily'&&<>
          <ShiftBoard farm={farm} open={open}/>
          <Daily farm={farm} open={open} owner={owner} openPen={owner?openPen:animals}/>
          {!owner&&showAnimals&&<section className="panel"><div className="section-head"><h2>{penLabel(farm,showAnimals)}</h2>
            <label className="search"><input placeholder="ค้นหาเบอร์หู" value={animalQuery} onChange={e=>searchAnimal(e.target.value)}/></label></div>
            {active.filter(p=>p.pen===showAnimals&&p.tag.includes(animalQuery)).map(p=><div className="job" key={p.id}><strong>{p.tag}</strong><span>{p.batch}</span>
              <div className="actions">{['weight','pig-note','symptom'].map(type=><button className="secondary" key={type} onClick={()=>open({type,pig:p.id})}>{titles[type]}</button>)}</div></div>)}</section>}
        </>}
        {view==='health' && <Health farm={farm} open={open}/>}
        {(view==='reports'||view==='finance') && <Reports key={view} finance={view==='finance'} farm={farm} open={open}/>}
        {view==='home'&&PHONE&&!farm.barns.length&&<section className="welcome">
          <img src="./icon-192.png" alt=""/>
          <h2>เริ่มจัดการฟาร์มหมูขุน</h2>
          <p>เพิ่มโรงเรือนและคอกก่อนรับลูกหมูรุ่นแรก หรือใช้ไฟล์สำรองเพื่อทำงานต่อจากเครื่องเดิม</p>
          <button className="primary" onClick={()=>open({type:'barn'})}><Plus size={18}/>เพิ่มโรงเรือนแรก</button>
          <button className="secondary" onClick={()=>navigate('admin')}>นำเข้าข้อมูลเดิม</button>
        </section>}
        {view === 'home' && (!PHONE||farm.barns.length>0) && <div className="overview">
          <Home farm={farm} go={navigate} openPen={openPen}/>
          <div className="map-stack">
          <FarmMap farm={farm} scope="farm" onSave={saveLayout} onAdd={() => open({ type: 'barn' })}
            selectedId={mapBarnId}
            onSelect={item => item.kind === 'warehouse' ? navigate('stock') : setMapBarn(item.id)}
          />
          {mapBarn && renderPenMap(mapBarn)}
          </div>
          <ShiftBoard farm={farm} open={open}/>
        </div>}

        {view === 'pens' && !pen && <>
          <label className="search"><Search size={19}/><input aria-label="ค้นหาเบอร์หู" placeholder="ค้นหาด้วยหมายเลขหูหรือชื่อรุ่น" value={query} onChange={e => setQuery(e.target.value)}/></label>
          {query.trim() && <div className="panel"><h2>ผลการค้นหา</h2>{farm.pigs.filter(p => (p.tag+' '+p.batch).toLowerCase().includes(query.trim().toLowerCase())).map(p => <button className="animal" key={p.id} onClick={() => { openPen(p.pen); setPig(p.id) }}><strong>เบอร์ {p.tag}</strong><span>{penLabel(farm,p.pen)}</span><ChevronRight size={16}/></button>)}{!farm.pigs.some(p => (p.tag+' '+p.batch).toLowerCase().includes(query.trim().toLowerCase())) && <p className="empty">ไม่พบหมูตามเบอร์ที่ค้นหา</p>}</div>}
          {barn ? renderPenMap(barn) : <div className="grid cards">{farm.barns.map(b => <button className="card row-card" key={b.id} onClick={() => setBarn(b.id)}><span className="tile-icon"><House size={22}/></span><span><strong>{b.name}</strong><small>{farm.pens.filter(p => p.barn === b.id).length} คอก</small></span><ChevronRight size={18}/></button>)}</div>}
        </>}

        {view === 'pens' && pen && !pig && <>
          <div className="actions"><button className="secondary" disabled={!farm.feeds.length} onClick={() => open({ type: 'issue', pen: pen.id })}><Wheat size={18}/> บันทึกให้อาหาร</button><button className="secondary" onClick={() => open({ type: 'register', pen: pen.id })}><Plus size={18}/> รับหมูเข้า</button><button className="secondary" onClick={()=>open({type:"plan",pen:pen.id})}>นัดวัคซีน</button><button className="secondary" onClick={()=>open({type:"symptom",pen:pen.id})}>บันทึกอาการ</button></div>
          <section className="panel"><h2>หมูในคอก <span className="muted">{active.filter(p => p.pen === pen.id).length} ตัว</span></h2>
            {active.filter(p => p.pen === pen.id).map(p => <button key={p.id} className="animal" onClick={() => setPig(p.id)}><PiggyBank size={19}/><strong>เบอร์ {p.tag}</strong><span>{p.batch}</span><ChevronRight size={16}/></button>)}
            {!active.some(p => p.pen === pen.id) && <p className="empty">ยังไม่มีหมูในคอก</p>}
          </section>
          <section className="panel"><h2>ประวัติคอก</h2>{history(all.filter(e => e.pen === pen.id || e.destination === pen.id))}</section>
        </>}

        {view === 'pens' && pig && <>
          {release && release>today && <p className="warning">ยังอยู่ในระยะหยุดยา ขายได้ตั้งแต่ {dateLabel(release)}</p>}
          {last && <div className="panel"><strong>น้ำหนักล่าสุด {number(last.weight!)} กก.</strong> · {dateLabel(last.day)}
            {!!days && <small>เพิ่มเฉลี่ย {number((last.weight!-first.weight!)*1000/days)} กรัม/วัน ใน {days} วัน</small>}</div>}
          {pig.status === 'active' && <div className="actions">
            {['weight','symptom','plan','vaccine','treat'].map(type=><button key={type} className="secondary" onClick={()=>open({type,pig:pig.id})}>{titles[type]}</button>)}<button className="secondary" onClick={() => open({ type: 'move', pig: pig.id })}>ย้ายคอก</button><button className="secondary" disabled={!!release && release>today} onClick={() => open({ type: 'sold', pig: pig.id })}>ขายหมู</button><button className="secondary" onClick={() => open({ type: 'dead', pig: pig.id })}>บันทึกตาย</button></div>}
          <section className="panel"><h2>ประวัติหมูรายตัว</h2>{history(all.filter(e => subjects(e).includes(pig.id)))}</section>
        </>}

        {view === 'stock' && <>
          <div className="grid metrics">{metric('อาหารคงเหลือ', <>{number(feedRows.reduce((sum, f) => sum + f.kg, 0))} <em>กก.</em></>, <Wheat size={20}/>, 'รวมทุกสูตร')}{metric('ยอดซื้อสะสม', money(purchase), <PackagePlus size={20}/>, 'รวมรายการรับเข้า')}{metric('ต้นทุนจ่ายออกสะสม', money(totalIssue), <ArrowUpRight size={20}/>, 'รวมอาหารที่ให้แต่ละคอก')}</div>
          <section className="panel"><div className="section-head"><h2>อาหารในคลัง</h2><button className="secondary" onClick={() => open({ type: 'feed' })}><Plus size={16}/> เพิ่มสูตรอาหาร</button></div>
            <div className="table-scroll"><table><thead><tr><th>สูตรอาหาร</th><th>คงเหลือ</th><th>จ่ายสะสม</th><th>คาดว่าใช้ได้</th><th>ต้นทุนเฉลี่ย</th><th><span className="sr-only">จัดการ</span></th></tr></thead><tbody>{feedRows.map(f => <tr key={f.id}><td><strong>{f.name}</strong></td><td>{number(f.kg)} กก.</td><td>{number(-issued.filter(e => e.feed === f.id).reduce((sum, e) => sum + (e.kg ?? 0), 0))} กก.</td><td>{f.days === null ? 'ข้อมูลยังไม่พอ' : 'ประมาณ ' + number(f.days) + ' วัน'}</td><td>{money(f.rate)} / กก.</td><td><button className="link" onClick={() => open({ type: 'adjust', feed: f.id })}>ปรับยอด</button></td></tr>)}</tbody></table></div>
          </section>
          <Lots farm={farm}/>
          <section className="panel"><h2>ประวัติคลัง</h2>{history(all.filter(e => e.feed))}</section>
        </>}
      </div>
    </main>
    <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) setModal(undefined) }}>{form}</dialog>
    {toast && <div className="toast" role="status"><Check size={18}/>{toast}</div>}
  </div>
}

export default App










