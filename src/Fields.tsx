import { PHONE } from './device'
import { medicines,medicineUnits,outstanding } from './production'
import { feedLots } from './operations'
import type { User } from './Accounts'
import { useState } from 'react'
import { dayOf, inventory } from './farm'
import type { Farm } from './farm'
import { categories, healthTypes, logTypes, rounds, tasks } from './operations'
import { dateLabel, number, penLabel, titles } from './journal'

export type Modal = { type:string; pen?:string; pig?:string; barn?:string; feed?:string; link?:string; day?:string; invoice?:string; medicine?:string;batch?:string;reversal?:string;completed?:string }

function Field({name,label,type='text',optional=false,value,min,max}:{name:string;label:string;type?:string;optional?:boolean;value?:string;min?:string;max?:string}) {
  return <label>{label}<input name={name} type={type} required={!optional} defaultValue={value}
    min={min ?? (type==='number'?'0.01':undefined)} max={max} step={type==='number'?'0.01':undefined} maxLength={100}/></label>
}
function Select({name,label,options,value,optional=false,change}:{name:string;label:string;options:(string|string[])[];value?:string;optional?:boolean;change?:(v:string)=>void}) {
  return <label>{label}<select name={name} defaultValue={value ?? ''} required={!optional} onChange={e=>change?.(e.target.value)}>
    <option value="" disabled={!optional}>{optional?'ไม่ระบุ':'เลือก'+label}</option>
    {options.map(item=>{const [id,text]=typeof item==='string'?[item,item]:item;return <option key={id} value={id}>{text}</option>})}
  </select></label>
}
function Members({farm, modal}:{farm:Farm; modal:Modal}) {
  const task = tasks(farm).find(t=>t.entry.id===modal.link)
  const [pen,setPen]=useState(modal.pen || '')
  const [search,setSearch]=useState('')
  const [ids,setIds]=useState<string[]>(task?.ids ?? (modal.pig?[modal.pig]:[]))
  const animals = farm.pigs.filter(p=>p.status==='active' && (!task || task.ids.includes(p.id)) && (!modal.pig || p.id===modal.pig) && (!modal.pen || p.pen===modal.pen))
  const filtered = animals.filter(p=>(!pen || p.pen===pen) && (p.tag+' '+p.batch).toLowerCase().includes(search.trim().toLowerCase()))
  const selected = new Set(ids)
  return <div className="member-picker">
    {task && <strong>นัด {dateLabel(task.due)} · {task.entry.product || task.entry.note}</strong>}
    <input type="hidden" name="members" value={ids.join(',')}/>
    {!modal.pig && <>
      <div className="pair">
        <label>กรองคอก<select disabled={!!modal.pen} value={pen} onChange={e=>setPen(e.target.value)}><option value="">ทุกคอก</option>{farm.pens.map(p=><option key={p.id} value={p.id}>{penLabel(farm,p.id)}</option>)}</select></label>
        <label>ค้นหาเบอร์หู / รุ่น<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
      </div>
      <div className="actions"><button type="button" className="link" onClick={()=>setIds([...new Set([...ids,...filtered.map(p=>p.id)])])}>เลือกที่แสดง ({filtered.length})</button>
        <button type="button" className="link" onClick={()=>setIds([])}>ล้างที่เลือก</button></div>
    </>}
    <div className="choices">{filtered.map(p=><label key={p.id}><input type="checkbox" checked={selected.has(p.id)} onChange={e=>setIds(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/>
      <strong>{p.tag}</strong> {p.batch} · {penLabel(farm,p.pen)}</label>)}</div>
    <small>เลือกแล้ว {ids.length} ตัว · {animals.filter(p=>selected.has(p.id)).map(p=>p.tag).join(', ') || 'กรุณาเลือกหมู'}</small>
  </div>
}

export function Fields({farm,modal,user}:{farm:Farm;modal:Modal;user:User}) {
  const {type}=modal
  const today = dayOf()
  const [day,setDay]=useState(modal.day || today)
  const [direction,setDirection]=useState('out')
  const [category,setCategory]=useState('')
  const [removal,setRemoval]=useState('sale')
  const invoice=modal.invoice && outstanding(farm).find(b=>b.entry.id===modal.invoice)
  const [medId,setMed]=useState(modal.medicine||'')
  const stock=medicines(farm)
  const med=stock.find(m=>m.id===medId)
  const [feed,setFeed]=useState(modal.feed || '')
  const task = modal.link ? farm.entries.find(e=>e.id===modal.link) : undefined
  const pens=farm.pens.map(p=>[p.id,penLabel(farm,p.id)])
  const time = new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})
  const clinical = type==='vaccine'||type==='treat'
  const small = ['barn','pen','feed'].includes(type)
  const receiving = type==='receive' || (type==='adjust' && direction==='in')
  const money = type==='income'||type==='expense'
  const pig = farm.pigs.find(p=>p.id===modal.pig)
  return <>
    {(pig || modal.pen) && <div className="context">{pig && 'เบอร์ '+pig.tag+' · '}{penLabel(farm,modal.pen || pig?.pen)}</div>}
    {small ? <Field name="name" label="ชื่อ"/> : <>
      <div className={PHONE?'':'pair'}><label>วันที่ทำรายการ<input type="date" name="day" required min="2000-01-01" max={today} value={day} onChange={e=>setDay(e.target.value)}/></label>
        {!PHONE&&<label>ผู้บันทึก<input value={user.name} readOnly/></label>}</div>
      {['issue','check','log','vaccine','treat','symptom','follow'].includes(type) && <Field name="time" label={type==='log' && category===logTypes[0]?'เวลาเข้า':'เวลาที่ทำรายการ'} type="time" value={time}/>}
    </>}
    {type==='groupSale'&&<>
      <Members modal={modal} farm={farm}/>
      <small>เลือกหมูรุ่นเดียวกัน ตรวจเบอร์หูและระยะหยุดยาทุกตัวก่อนยืนยัน</small>
      <Field name="source" label="ผู้ซื้อ / ปลายทาง"/>
      <Field name="ref" label="เลขใบชั่ง / เอกสารเคลื่อนย้าย"/>
      <Field name="weight" type="number" label="น้ำหนักรวมทั้งกลุ่ม (กก.)"/>
      <Field name="amount" type="number" label="ยอดขายทั้งกลุ่ม (บาท)"/>
    </>}
    {(type==='groupSale'||(type==='sold'&&removal==='sale'))&&<Select name="payment" label="รับเงิน" value="paid" options={[['paid','รับเต็มจำนวน'],['credit','ตั้งลูกหนี้ · รับภายหลังที่บัญชี']]}/>}
    {type==='dead'&&<Field name="weight" type="number" label="น้ำหนักตาย (กก.) ใช้ปิดรุ่น" />}
    {type==='close'&&<>
      <p className="warning">ปิด {modal.batch} ถาวร ตรวจยอดก่อนยืนยัน ค่าใช้จ่ายที่ลงแล้วไม่ต้องบวกซ้ำ</p>
      <Field name="leftover" label="อาหารเหลือในรางรวม (กก.) ถ้าไม่มีระบุ 0" type="number" min="0"/>
      <Field name="closeCost" label="ต้นทุนส่วนกลางที่ปันให้รุ่นนี้เพิ่ม (บาท)" type="number" optional/>
      <small>ระบุวิธีปันส่วนและผลการตรวจยอดในรายละเอียด</small>
    </>}
    {type==='correction'&&<>
      <Select name="correction" label="รายการต้นทาง" options={[...farm.entries].reverse().map(e=>[e.id,dateLabel(e.day)+' '+titles[e.type]+' '+(e.ref||e.note.slice(0,25))+' '+e.id.slice(0,8)])}/>
      <small>เพิ่มหมายเหตุอ้างอิงต้นฉบับเท่านั้น ยอดเงิน สต็อกและประวัติทางสุขภาพจะไม่เปลี่ยน</small>
    </>}
    {type==='reverse'&&<p className="warning">ยืนยันกลับรายการ {number(farm.entries.find(e=>e.id===modal.reversal)?.cash||0)} บาท ระบุเหตุผลในรายละเอียด</p>}
    {type==='handover'&&<>
      {PHONE?<input type="hidden" name="owner" value={user.name}/>:<Field name="owner" label="มอบหมายให้"/>}
      <Select name="shift" label="กะ" options={['เช้า','บ่าย','กลางคืน']}/>
      <Select name="pen" label="คอก" options={pens} optional/>
      <Field name="due" label="กำหนดเสร็จ" type="date" min={day}/>
    </>}
    {type==='complete'&&<p className="context">{farm.entries.find(e=>e.id===modal.completed)?.note}</p>}
    {type==='medicine'&&<>
      <Select name="kind" label="ประเภท" options={[['vaccine','วัคซีน'],['treat','ยารักษา']]}/>
      <Field name="product" label="ชื่อผลิตภัณฑ์"/><Field name="source" label="ผู้จำหน่าย"/>
      <div className="pair"><Field name="lot" label="เลขล็อต"/><Field name="expiry" type="date" label="หมดอายุ" min={day}/></div>
      <div className="pair"><Field name="qty" label="จำนวนรับ" type="number"/><Select name="unit" label="หน่วยนับ" options={medicineUnits}/></div>
      <Field name="amount" type="number" label="ราคาจ่ายทั้งล็อต (เว้นว่างเฉพาะรับฟรี)" optional/>
    </>}
    {type==='discard'&&<><p className="context">{med?.product} · {med?.lot} เหลือ {med?.remaining} {med?.unit}</p><Field name="qty" type="number" label="จำนวนตัดทิ้ง"/></>}
    {type==='register' && <>
      {!modal.pen && <Select name="pen" label="คอกที่รับเข้า" options={pens}/>}
      <label>เบอร์หู (คั่นด้วยเว้นวรรคหรือจุลภาค สูงสุด 300 ตัว)<textarea name="tag" rows={2} required placeholder="001, 002, 003"/></label>
      <div className="pair"><Field name="batch" label="ชื่อรุ่น"/><Field name="source" label="ฟาร์มต้นทาง / ผู้ขาย"/></div>
      <div className="pair"><Select name="sex" label="เพศ" options={['ผู้','เมีย','ผู้ตอน','คละ']} optional/><Field name="breed" label="สายพันธุ์" optional/></div>
      <div className="pair"><Field name="age" type="number" label="อายุ (วัน)" optional/><Field name="weight" type="number" label="น้ำหนักเฉลี่ยต่อตัว (กก.)"/></div>
      <Select name="payment" label="ชำระเงิน" value="paid" options={[['paid','จ่ายเต็มจำนวน'],['credit','ตั้งเจ้าหนี้'],['free','รับฟรี']]}/>
      <Field name="amount" type="number" label="ราคาทั้งกลุ่ม (เว้นว่างเฉพาะรับฟรี)" optional/>
      <Field name="release" type="date" min={day} label="วันแรกที่ขายได้ตามประวัติยาจากต้นทาง (ถ้ามี)" optional/>
    </>}
    {type==='move' && <Select name="pen" label="คอกปลายทาง" options={pens.filter(p=>p[0]!==pig?.pen)}/>}
    {type==='sold' && <Select name="removal" label="การนำออก" value="sale" change={setRemoval} options={[['sale','ขายและรับเงิน'],['transfer','นำออกโดยไม่ขาย']]}/>}
    {(type==='weight'||(type==='sold' && removal==='sale')) && <Field name="weight" label="น้ำหนัก (กก.)" type="number"/>}
    {type==='sold' && <>
      <Field name="source" label="ผู้ซื้อ / ปลายทาง"/>{removal==='sale' && <Field name="amount" label="ยอดขาย (บาท)" type="number"/>}
      <small>ตรวจเอกสารการเคลื่อนย้ายและวันพ้นระยะหยุดยาก่อนยืนยัน ระบบจะนำออกจากฝูง{removal==='sale'?'และลงยอดตามสถานะเงินที่เลือก':'โดยไม่มีรายรับ กรุณาระบุเหตุผล'}</small>
    </>}
    {['issue','receive','adjust'].includes(type) && <>
      <Select name="feed" label="สูตรอาหาร" value={modal.feed} options={farm.feeds.map(f=>[f.id,f.name+' · '+number(inventory(farm,f.id).kg)+' กก.'])} change={setFeed}/>
      {type==='issue' && <>
        <Field name="wasteKg" type="number" label="อาหารสูญเสียในยอดจ่าย (กก.) ถ้ามี" optional/>
        <Select name="round" label="รอบให้อาหาร" options={rounds}/>
        {farm.entries.some(e=>e.type==='issue' && e.pen===modal.pen && e.feed===feed && e.day===day) &&
          <small className="warning">มีรายการสูตรนี้แล้ววันนี้ ตรวจสอบก่อนบันทึกเพิ่ม</small>}
      </>}
      {type==='adjust' && <Select name="direction" label="ทิศทาง" value="out" change={setDirection} options={[['out','ลดยอดเฉพาะล็อต'],['in','เพิ่มยอด']]}/>}
      {type==='adjust'&&direction==='out'&&<Select name="targetLot" label="ล็อตที่จะลดยอด" options={feedLots(farm,feed).map(l=>[l.id,l.lot+' · '+dateLabel(l.day)+' · '+number(l.units/100)+' กก.'])}/>}
      <Field name="kg" label="น้ำหนักรวม (กก.)" type="number"/>
      {receiving && <>
        {!med&&<div className="pair"><Field name="lot" label="เลขล็อต"/><Field name="expiry" type="date" min={day} label="วันหมดอายุ"/></div>}
        <Field name="cost" label="มูลค่ารวม (บาท)" type="number"/>
        {type==='receive' && <><Field name="source" label="ผู้จำหน่าย"/><Select name="payment" label="การจ่ายเงิน" options={[['paid','จ่ายแล้ว · ลงรายจ่ายทันที'],['unpaid','ยังไม่จ่าย · ปิดบิลที่หน้าบัญชีภายหลัง']]}/></>}
      </>}
    </>}
    {type==='ration' && <>
      <Field name="targetKg" type="number" label="เป้ารวมทุกสูตรทั้งคอก (กก./วัน)" min="0"/>
      <small>ใช้ตั้งแต่วันที่เลือกจนกว่าจะปรับใหม่ กรอก 0 เพื่อปิดเป้า ตรวจเป้าอีกครั้งเมื่อจำนวนหมูเปลี่ยน</small>
    </>}
    {type==='check' && <div className="pair">
      <Select name="water" label="น้ำดื่ม" options={['ปกติ','ไหลน้อย','ไม่ไหล','คุณภาพผิดปกติ']}/>
      <Select name="appetite" label="การกิน" options={['ปกติ','กินน้อย','ไม่กิน','เหลือมาก']}/>
      <Select name="climate" label="สภาพคอก" options={['ปกติ','ร้อน','ชื้น','สกปรก','อุปกรณ์ชำรุด','อื่น ๆ']}/>
      <Select name="result" label="อาการหมู" options={['ปกติ','มีอาการผิดปกติ','พบการตาย']}/>
      <Field name="source" label="แหล่งน้ำ" optional/>
      <Field name="liters" type="number" label="ปริมาณน้ำ (ลิตร)" optional/>
    </div>}
    {healthTypes.includes(type) && <Members farm={farm} modal={modal}/>}
    {(type==='plan'||clinical) && <>
      {clinical&&<Select name="medicine" label="เบิกจากคลัง (เว้นว่างเมื่อใช้จากภายนอก)" optional change={setMed} options={stock.filter(m=>m.kind===type&&m.remaining&&m.expiry!>=day&&m.day<=day).map(m=>[m.id,m.product+' · '+m.lot+' · '+m.remaining+' '+m.unit+' · '+dateLabel(m.expiry!)])}/>}
      {med?<Field name="qty" type="number" label={'ปริมาณเบิกรวม ('+med.unit+')'}/>:<Field name="product" label={type==='treat'?'ชื่อยา':'ชื่อวัคซีน'} value={task?.product}/>}
      <Field name="vet" label="สัตวแพทย์ / เลขที่แผนหรือใบสั่ง" value={task?.vet}/>
    </>}
    {clinical && <>
      {!med&&<div className="pair"><Field name="lot" label="เลขล็อต"/><Field name="expiry" type="date" min={day} label="วันหมดอายุ"/></div>}
      <Field name="dose" label="ขนาด หน่วย และวิธีให้ต่อตัวตามคำสั่ง"/>
      <Field name="release" label="วันที่เริ่มขายได้ตามฉลากหรือสัตวแพทย์" type="date" min={day}/>
      <small>ระบุวันแรกที่พ้นระยะหยุดยาครบแล้ว หากไม่มีระยะหยุดยาให้ระบุวันที่ใช้จริง</small>
      {user.role==='owner'&&<Field name="amount" type="number" label="จ่ายเพิ่มทั้งกลุ่ม (บาท) · เว้นว่างถ้าลงบัญชีแล้ว" optional/>}
    </>}
    {type==='follow' && <Select name="result" label="ผลติดตาม" options={['ปกติ','ดีขึ้น','คงเดิม','แย่ลง','พบอาการผิดปกติ']}/>}
    {healthTypes.includes(type) && type!=='cancel' && <Field name="due" type="date" min={day} label={type==='plan'?'วันนัดวัคซีน':'วันติดตามผล'+(type==='symptom'?'':' (ถ้ามี)')} optional={type!=='plan'&&type!=='symptom'}/>}
    {money && <>
      <Select name="batch" label="ผูกกับรุ่น (เว้นว่างสำหรับส่วนกลาง)" optional options={[...new Set(farm.pigs.map(p=>p.batch))]}/>
      <Select name="category" label="หมวด" options={categories[type]}/>
      <Field name="amount" type="number" label="จำนวนเงิน (บาท)"/>
      <Field name="source" label="คู่ค้า / ผู้รับเงิน" optional/>
      <small>ไม่ต้องลงซ้ำสำหรับรายการที่บันทึกยอดเงินไว้ตอนรับเข้า ขาย หรือให้ยาแล้ว</small>
    </>}
    {type==='log' && <>
      <Select name="category" label="งานฟาร์ม" options={logTypes} change={setCategory}/>
      <Select name="pen" label="คอกที่เกี่ยวข้อง" options={pens} optional/>
      <Field name="source" label={category===logTypes[0]?'ชื่อผู้เข้า / ทะเบียนรถ':'แหล่งที่มา / ผู้เกี่ยวข้อง'} optional={category!==logTypes[0]}/>
      {category===logTypes[0] && <Field name="result" label="เวลาออก" type="time"/>}
    </>}
    {invoice && <><p className="context">{invoice.receivable?'ค้างรับ':'ค้างจ่าย'} {number(invoice.balance)} บาท · {invoice.entry.source} · {dateLabel(invoice.entry.day)}</p>
      {type==='payment'&&<Field name="amount" label="ยอดชำระ (บาท)" type="number" max={String(invoice.balance)}/>}</>}
    {(money||clinical||['sold','receive','register','log','settle','payment','medicine'].includes(type)) && <Field name="ref" label="เลขที่เอกสารอ้างอิง" optional/>}
    {!small && <label>{({check:'รายละเอียดความผิดปกติและการแก้ไข',symptom:'อาการที่สังเกตและการดูแล',follow:'ผลการตรวจติดตาม',dead:'สาเหตุและการจัดการซาก',cancel:'เหตุผลที่ยกเลิก',log:'รายละเอียดและผลการดำเนินการ',treat:'เหตุผลที่รักษา'} as Record<string,string>)[type] || 'รายละเอียด'}
      <textarea name="note" maxLength={1000} required={money||['handover','complete','close','reverse','correction','discard','pig-note','dead','adjust','symptom','follow','log','treat','cancel'].includes(type)} rows={2}/></label>}
  </>
}
