import { PHONE } from './device'
import { Bills,Results } from './Workflows'
import { medicines,outstanding } from './production'
import { useState } from 'react'
import type { Farm } from './farm'
import { dayOf, inventory, estimateDays } from './farm'
import { batchReport, feeding, feedLots, healthTypes, ledger, holdsByPig, subjects, tasks } from './operations'
import type { Modal } from './Fields'
import { csv, dateLabel, download, History, money, number, penLabel, titles } from './journal'
import { ChevronRight, Plus } from './icons'

type Props = {farm:Farm;open:(m:Modal)=>void}
export function Summary({items}:{items:[string,string,string][]}) {
  return <div className="grid metrics">{items.map(([label,value,hint])=>
    <div className="card metric" key={label}><span className="muted">{label}</span><strong>{value}</strong><small>{hint}</small></div>)}</div>
}

export function Home({farm,go,openPen}:{farm:Farm;go:(view:'daily'|'finance'|'health'|'stock'|'pens'|'meds')=>void;openPen:(id:string)=>void}) {
  const today=dayOf()
  const day=farm.entries.filter(e=>e.day===today)
  const due=tasks(farm).filter(t=>t.due<=today)
  const active=farm.pigs.filter(p=>p.status==='active')
  const occupied = farm.pens.filter(p=>active.some(a=>a.pen===p.id))
  const missing=(type:string)=>occupied.filter(p=>type==='issue'?feeding(farm,p.id,today).pending:!day.some(e=>e.type===type && e.pen===p.id))
  const stockWarnings = farm.feeds.filter(f=>
    !inventory(farm,f.id).kg || (estimateDays(farm,f.id)??Infinity)<=3 ||
    feedLots(farm,f.id).some(l=>l.expiry && l.expiry<today))
  const issues=day.filter(e=>e.type==='issue')
  const cash=ledger(day)
  const warningDate=dayOf(new Date(Date.now()+30*86400000))
  const expiring=medicines(farm).filter(m=>m.remaining>0&&m.expiry!<=warningDate)
  const bills=outstanding(farm)
  return <>
    <Summary items={[
      ['หมูที่เลี้ยง',number(active.length)+' ตัว',occupied.length+' คอกที่มีหมู'],
      ['ให้อาหารวันนี้',number(-issues.reduce((n,e)=>n+e.kg!,0) || 0)+' กก.',issues.length+' รายการ'],
      ['เงินสดสุทธิวันนี้',money(cash.net),'รับ '+money(cash.income)+' · จ่าย '+money(cash.expense)],
    ]}/>
    <section className="panel worklist">
      <div className="section-head"><h2>งานวันนี้</h2><small>{dateLabel(today)}</small></div>
      {!occupied.length && <button className="animal" onClick={()=>go('pens')}>เริ่มที่โรงเรือน เพิ่มคอกและรับลูกหมู <ChevronRight size={16}/></button>}
      {([['issue','ยังไม่ให้อาหารหรือไม่ครบเป้า','daily'],['check','ยังไม่ตรวจคอก','daily'],['plan','นัดถึงกำหนด / เกินกำหนด','health'],['stock','อาหารหมด ใกล้หมด หรือหมดอายุ','stock']] as const).map(([type,label,view])=>{
        const count=type==='plan'?due.length:type==='stock'?stockWarnings.length:missing(type).length
        return <button key={type} className="animal" onClick={()=>go(view)}><b className={count?'badge':'badge done'}>{count}</b><span>{label}</span><ChevronRight size={16}/></button>
      })}
      {!!expiring.length&&<button className="animal" onClick={()=>go('meds')}><b className="badge">{expiring.length}</b><span>ล็อตเวชภัณฑ์หมดอายุหรือเหลือไม่เกิน 30 วัน</span><ChevronRight size={16}/></button>}
      {!!bills.length&&<button className="animal" onClick={()=>go('finance')}><b className="badge">{bills.length}</b><span>บิลค้างรับและค้างจ่าย</span><ChevronRight size={16}/></button>}
      {day.filter(e=>e.type==='check' && [e.result,e.water,e.climate,e.appetite].some(v=>v && v!=='ปกติ')).map(e=>
        <button className="animal warning" key={e.id} onClick={()=>openPen(e.pen!)}>{penLabel(farm,e.pen)} · {e.note}</button>)}
      <div className="actions"><button className="link" onClick={()=>go('daily')}>เปิดสมุดรายวัน</button><button className="link" onClick={()=>go('finance')}>ดูบัญชี</button></div>
    </section>
  </>
}

export function Daily({farm,open,openPen,owner}:{owner:boolean;openPen:(id:string)=>void}&Props) {
  const today=dayOf()
  const [day,setDay]=useState(today)
  const [filter,setFilter]=useState('')
  const events=farm.entries.filter(e=>e.day===day)
  const rows=events.filter(e=>!filter || e.pen===filter || e.destination===filter)
  return <>
    <div className="filters">
      <label>วันที่<input type="date" value={day} max={today} onChange={e=>setDay(e.target.value)}/></label>
      <label>โรงเรือน / คอก<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">ทั้งหมด</option>{farm.pens.map(p=><option key={p.id} value={p.id}>{penLabel(farm,p.id)}</option>)}</select></label>
      <button className="secondary" onClick={()=>open({type:'log',day})}>บันทึกงานฟาร์ม</button>
      <button className="secondary" onClick={()=>csv(farm,rows,'daily-'+day)}>ส่งออก CSV</button>
    </div>
    <section className="panel">
      <h2>ให้อาหารและตรวจคอก</h2>
      {!farm.pens.length && <p className="empty">เพิ่มโรงเรือนและคอกในเมนูโรงเรือนก่อนเริ่มงาน</p>}
      {farm.pens.filter(p=>!filter||p.id===filter).map(p=>{
        const records=events.filter(e=>e.pen===p.id)
        const checks=records.filter(e=>e.type==='check')
        const {issues:feeds,kg,target,remaining}=feeding(farm,p.id,day)
        const count=farm.pigs.filter(a=>a.status==='active'&&a.pen===p.id).length
        return <div key={p.id} className="job">
          <div><button className="link" onClick={()=>openPen(p.id)}>{penLabel(farm,p.id)}</button><small>ปัจจุบัน {count} ตัว</small>
            {owner&&<button className="link" disabled={!day} onClick={()=>open({type:'ration',pen:p.id,day})}>{target?'ปรับเป้า':'ตั้งเป้าอาหาร'}</button>}</div>
          <div><strong>{target?number(kg)+' / '+number(target)+' กก.':feeds.length?number(kg)+' กก.':'ยังไม่มีรายการอาหาร'}</strong>
            {!!target && <><progress aria-label="ยอดอาหารต่อเป้าหมาย" value={Math.min(kg,target)} max={target}/><small>{remaining?'เหลืออีก '+number(remaining)+' กก.':kg>target?'เกินเป้า '+number(kg-target)+' กก.':'ครบเป้า'}</small></>}
            <small>{feeds.map(e=>e.round||e.time).join(' · ')} {checks.length?'ตรวจแล้ว '+checks.length+' ครั้ง':'ยังไม่ตรวจ'}</small></div>
          <div className="actions">
            <button className="secondary" disabled={!count||!farm.feeds.length||!day} onClick={()=>open({type:'issue',pen:p.id,day})}>ให้อาหาร</button>
            <button className="secondary" disabled={!day} onClick={()=>open({type:'check',pen:p.id,day})}>ตรวจคอก</button>
            <button className="secondary" disabled={!count||!day} onClick={()=>open({type:'symptom',pen:p.id,day})}>อาการ</button>
          </div>
        </div>
      })}
      <small>เมื่อพบหมูป่วย ให้บันทึกอาการรายตัวเพื่อตั้งวันติดตามผล</small>
    </section>
    <section className="panel"><h2>รายการวันที่เลือก · {rows.length}</h2><History farm={farm} entries={rows}/></section>
  </>
}

export function Health({farm,open}:Props) {
  const today=dayOf()
  const queue=tasks(farm)
  const tags=new Map(farm.pigs.map(p=>[p.id,p.tag]))
  const dates=holdsByPig(farm)
  const holds=farm.pigs.filter(p=>p.status==='active').map(p=>({p,release:dates.get(p.id)||''})).filter(t=>t.release>today)
  const [filter,setFilter]=useState('')
  const events=farm.entries.filter(e=>healthTypes.includes(e.type) && (!filter||subjects(e).some(id=>tags.get(id)?.includes(filter.trim()))))
  return <>
    <div className="actions">{['vaccine','symptom','treat'].map(type=><button className="secondary" key={type} onClick={()=>open({type})}><Plus size={16}/>{titles[type]}</button>)}</div>
    <section className="panel">
      <h2>ปฏิทินนัด · {queue.length} งาน</h2>
      <small>ใช้กำหนดการที่สัตวแพทย์ประจำฟาร์มกำหนด เลือกทำบางตัวได้ ตัวที่เหลือจะยังอยู่ในนัดเดิม</small>
      {!queue.length && <p className="empty">ไม่มีนัดค้าง</p>}
      {queue.map(({entry:e,due,ids})=>{
        const plan=e.type==='plan'
        return <div className="job" key={e.id}>
          <div><span className={due<=today?'badge':'badge done'}>{due<today?'เกินกำหนด':due===today?'วันนี้':'รอถึงวันนัด'}</span><small>{dateLabel(due)}</small></div>
          <div><strong>{plan?'วัคซีน':'ติดตามผล'} · {e.product || e.note}</strong><small>{ids.length} ตัว · เบอร์ {ids.map(id=>tags.get(id)).join(', ')}</small></div>
          <div className="actions"><button className="secondary" onClick={()=>open({type:plan?'vaccine':'follow',link:e.id})}>{plan?'ให้วัคซีน':'ลงผล'}</button>
          <button className="link" onClick={()=>open({type:'cancel',link:e.id})}>ยกเลิกนัด</button></div>
        </div>
      })}
    </section>
    <section className="panel"><h2>ระหว่างหยุดยา · {holds.length} ตัว</h2>
      {holds.map(({p,release})=><div className="job" key={p.id}><strong>เบอร์ {p.tag}</strong><span>{penLabel(farm,p.pen)}</span><span className="badge">ขายได้ตั้งแต่ {dateLabel(release)}</span></div>)}
    </section>
    <section className="panel"><div className="section-head"><h2>ประวัติสุขภาพ</h2><label className="search"><input aria-label="กรองเบอร์หู" placeholder="กรองเบอร์หู" value={filter} onChange={e=>setFilter(e.target.value)}/></label></div><History farm={farm} entries={events}/></section>
  </>
}

export function Lots({farm}:{farm:Farm}) {
  const today=dayOf()
  const soon=dayOf(new Date(Date.now()+7*86400000))
  return <section className="panel"><h2>ล็อตคงเหลือ · รับก่อนใช้ก่อน</h2>
    <small>เมื่อพบล็อตหมดอายุที่ถึงคิว ระบบจะระงับการเบิกจนกว่าจะแยกออกและบันทึกการปรับยอด</small>
    {farm.feeds.map(f=>feedLots(farm,f.id).map(l=><div key={l.id} className="job">
      <strong>{f.name} · {number(l.units/100)} กก.</strong>
      <div>{l.lot}<small>{l.source} · รับ {dateLabel(l.day)}</small></div>
      <span className={l.expiry && l.expiry>soon?'badge done':'badge'}>{l.expiry?(l.expiry<today?'หมดอายุแล้ว ':'หมดอายุ ')+dateLabel(l.expiry):'ไม่มีวันหมดอายุ'}</span>
    </div>))}
  </section>
}

export function Reports({farm,finance,open}:Props & {finance:boolean}) {
  const today=dayOf()
  const [start,setStart]=useState(today.slice(0,8)+'01')
  const [end,setEnd]=useState(today)
  const [filter,setFilter]=useState('')
  const range=farm.entries.filter(e=>e.day>=start&&e.day<=end)
  const book=ledger(range)

  const displayed=(finance?book.rows:range).filter(e=>!filter || (finance?e.category:e.type)===filter)
  return <>
    <div className="filters">
      <label>ตั้งแต่<input type="date" max={end} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>ถึง<input type="date" min={start} max={today} value={end} onChange={e=>setEnd(e.target.value)}/></label>
      <button className="secondary" onClick={()=>{setStart(farm.entries.reduce((d,e)=>e.day<d?e.day:d,today));setEnd(today)}}>ทุกวัน</button>
      {finance?<button className="secondary" onClick={()=>open({type:'income'})}>+ รายรับ</button>:
        <button className="secondary" onClick={()=>download('farm-'+today+'.json',JSON.stringify(farm),'application/json')}>{PHONE?'ส่งออก JSON (ไม่มีไฟล์แนบ)':'ส่งออกข้อมูลฟาร์ม (JSON)'}</button>}
    </div>
    {(!start||!end||start>end||end>today) ? <p className="error">ตรวจสอบช่วงวันที่อีกครั้ง</p> : <>
      {finance && <>
        <Summary items={[['เงินเข้า',money(book.income),'ยอดรับในช่วงที่เลือก'],['เงินออก',money(book.expense),'ยอดจ่ายในช่วงที่เลือก'],['เงินสดสุทธิ',money(book.net),'เงินเข้า หักเงินออก']]}/>
        <Bills farm={farm} open={open}/>
        <section className="panel"><h2>แยกตามหมวด</h2>
          <small>รวมยอดที่กรอกตอนซื้อและขาย ตัดอาหารออกจากคลังโดยไม่ลงรายจ่ายซ้ำ ยอดเดิมที่ไม่มีข้อมูลการจ่ายเงินจะไม่รวมในบัญชี</small>
          {[...book.groups].map(([name,value])=><div key={name} className="group"><span>{name}</span><strong className={value<0?'outgoing':'incoming'}>{money(value/100)}</strong></div>)}
        </section>
      </>}
      <section className="panel">
        <div className="section-head"><h2>{finance?'สมุดเงินสด':'สมุดบันทึกย้อนหลัง'} · {displayed.length} รายการ</h2>
          <div className="filters"><select aria-label="กรองรายการ" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="">ทุกหมวด</option>{(finance?[...new Set(farm.entries.filter(e=>e.cash).map(e=>e.category!))]:Object.keys(titles)).map(k=><option key={k} value={k}>{finance?k:titles[k]}</option>)}
          </select><button className="secondary" onClick={()=>csv(farm,displayed,(finance?'cash':'farm')+'-'+start+'-'+end)}>ส่งออก CSV</button></div>
        </div>
        <History farm={farm} entries={displayed}/>
      </section>
    </>}
    {!finance&&<Results farm={farm} open={open}/>}
    {!finance && <section className="panel"><h2>ผลการเลี้ยงรายรุ่น · สะสมทุกวัน</h2>
      <div className="table-scroll"><table><thead><tr>{['รุ่น','เข้า','คงอยู่','ขาย / นำออก','ตาย','อัตราตาย','อาหาร (กก.)','ต้นทุนอาหาร','ซื้อลูกหมู','ขายหมู'].map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{batchReport(farm).map(r=><tr key={r.name}><td>{r.name}</td><td>{r.total}</td><td>{r.total-r.dead-r.sold}</td><td>{r.sold}</td>
        <td>{r.dead}</td><td>{number(r.dead*100/r.total)}%</td><td>{number(r.kg)}</td><td>{money(r.feedCost)}</td><td>{money(r.purchases)}</td><td>{money(r.sales)}</td></tr>)}</tbody></table></div>
      <small>แบ่งอาหารและต้นทุนเท่ากันตามจำนวนหมูในคอก ณ ตอนจ่าย เฉพาะรายการที่มีรายชื่อหมู ยอดซื้อขายรวมมูลค่าเต็มของบิลเครดิต</small>
    </section>}
  </>
}
