import { useState } from 'react'
import { PHONE } from './device'
import type { Entry, Farm } from './farm'
import { subjects } from './operations'
import { ClipboardList, Wheat } from './icons'

export const titles: Record<string, string> = {
  medicine:'รับเวชภัณฑ์', discard:'ตัดเวชภัณฑ์', close:'ปิดรุ่น', payment:'รับ / จ่ายบางส่วน', groupSale:'ขายเป็นกลุ่ม', reverse:'กลับบัญชี', correction:'บันทึกข้อแก้ไข', handover:PHONE?'เพิ่มงาน':'ส่งต่องาน',complete:'ปิดงาน',
  layout: 'จัดผังพื้นที่', barn: 'เพิ่มโรงเรือน', pen: 'เพิ่มคอก', register: 'รับลูกหมู', check: 'ตรวจคอก', 'pig-note': 'บันทึกข้อมูลหมู', move: 'ย้ายคอก',
  sold: 'ขาย / นำออก', dead: 'บันทึกหมูตาย', feed: 'เพิ่มสูตรอาหาร', receive: 'รับอาหารเข้า', issue: 'ให้อาหาร', adjust: 'ปรับยอดคลัง', settle:'ชำระเต็มบิล',
  plan:'นัดวัคซีน', vaccine:'ให้วัคซีน', treat:'บันทึกการรักษา', symptom:'บันทึกอาการ', follow:'ติดตามผล', cancel:'ยกเลิกนัด',
  log:'บันทึกงานฟาร์ม', weight:'ชั่งน้ำหนัก', income:'รายรับ', expense:'รายจ่าย', ration:'ตั้งเป้าอาหารรายวัน',
}
export const number = (value:number) => value.toLocaleString('th-TH',{maximumFractionDigits:2})
export const money = (value:number) => (value<0?'−':'')+'฿'+number(Math.abs(value))
export const dateLabel = (day:string) => new Date(day+'T12:00:00+07:00').toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'})
export function penLabel(farm:Farm,id?:string) {
  const p=farm.pens.find(p=>p.id===id)
  return p ? farm.barns.find(b=>b.id===p.barn)?.name+' / '+p.name : ''
}
function describe(farm:Farm,e:Entry,tags:Map<string,string>) {
  const ids = subjects(e)
  const target = e.link && farm.entries.find(x=>x.id===e.link)
  return [
    penLabel(farm,e.pen), e.destination && 'ไป '+penLabel(farm,e.destination),
    e.category, farm.feeds.find(f=>f.id===e.feed)?.name,e.round,
    e.owner,e.shift,e.completed&&'ปิดงาน '+e.completed.slice(0,8),e.qty&&number(e.qty)+' '+e.unit,
    e.bill&&'ตั้งบิล '+money(Math.abs(e.bill)),e.reversal&&'กลับรายการ '+e.reversal.slice(0,8),e.correction&&'แก้ไข '+e.correction.slice(0,8),
    e.wasteKg&&'สูญเสีย '+number(e.wasteKg)+' กก.',e.invoice&&'ชำระบิล '+e.invoice.slice(0,8),
    e.batch, e.sex, e.breed, e.age && e.age+' วัน', e.weight && (e.type==='register'?'เฉลี่ย ':e.type==='groupSale'?'น้ำหนักรวมทั้งกลุ่ม ':'')+number(e.weight)+' กก.',
    e.type==='ration' && (e.targetKg?number(e.targetKg)+' กก./วัน':'ปิดเป้ารายวัน'),
    e.water && 'น้ำ '+e.water, e.liters && number(e.liters)+' ลิตร',e.appetite && 'การกิน '+e.appetite,e.climate && 'คอก '+e.climate,
    e.result && (e.type==='log'?'ออก ':'ผล ')+e.result,e.source,
    e.product,e.vet,e.dose,e.lot && 'ล็อต '+e.lot,e.expiry && 'หมดอายุ '+dateLabel(e.expiry),
    e.lots?.map(l=> 'ล็อต '+l.lot+' ('+number(l.kg)+' กก.)').join(', '),
    e.due && 'นัด '+dateLabel(e.due),e.release && 'พ้นระยะหยุดยา '+dateLabel(e.release),
    target && 'จากนัด '+dateLabel(target.due!)+' '+(target.product || target.note),
    e.ref && 'เอกสาร '+e.ref,e.note,e.operator && 'โดย '+e.operator,
    ids.length ? 'เบอร์ '+ids.map(id=>tags.get(id)).join(', ') : '',
  ].filter(Boolean).join(' · ')
}

export function History({farm,entries,empty='ยังไม่มีรายการ'}:{farm:Farm;entries:Entry[];empty?:string}) {
  const [limit,setLimit]=useState(30)
  const tags=new Map(farm.pigs.map(p=>[p.id,p.tag]))
  return entries.length ? <><ul className="history">{[...entries].reverse().sort((a,b)=>b.day.localeCompare(a.day)).slice(0,limit).map(e=>
    <li key={e.id}><span className="history-icon">{e.feed?<Wheat size={17}/>:<ClipboardList size={17}/>}</span>
      <div><strong>{titles[e.type] ?? e.type}{e.product && ' · '+e.product}</strong><small>{dateLabel(e.day)} {e.time} · {e.id.slice(0,8)} · {describe(farm,e,tags)}</small></div>
      <div className="amount">
        {e.kg!==undefined && <><strong>{number(e.kg)} กก.</strong>{!e.cash && e.cost!==undefined && <small>มูลค่า {money(Math.abs(e.cost!))}</small>}</>}
        {!!e.cash && <strong className={e.cash<0?'outgoing':'incoming'}>{money(e.cash)}</strong>}
        {e.type==='receive' && e.cost!==undefined && !e.cash && <small>{e.created?'ยังไม่ลงเงินตอนรับ':'ข้อมูลเดิม'}</small>}
      </div>
    </li>)}</ul>{entries.length>limit && <button className="link" onClick={()=>setLimit(limit+50)}>แสดงเพิ่ม ({entries.length-limit})</button>}</> : <p className="empty">{empty}</p>
}

export function download(name:string,content:string,type:string) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
export function csv(farm:Farm,entries:Entry[],name:string) {
  const tags = new Map(farm.pigs.map(p=>[p.id,p.tag]))
  const rows=[
    ['วันที่','เวลา','งาน','หมวด','รับ (บาท)','จ่าย (บาท)','อาหาร (กก.)','มูลค่าคลังเปลี่ยน (บาท)','ผู้บันทึก','รายละเอียด','เลขที่อ้างอิง','รหัสรายการ','เวลาบันทึก UTC'],
    ...entries.map(e=>[e.day,e.time,titles[e.type],e.category,e.cash && e.cash>0?e.cash:'',e.cash && e.cash<0?-e.cash:'',e.kg,e.cost,e.operator,describe(farm,e,tags),e.ref,e.id,e.created])
  ]
  const escape=(v:unknown)=>{
    const s=String(v??'')
    const prefix=typeof v==='string' && /^[\s]*[=+\-@]/.test(s)?"'":''
    return '"'+prefix+s.replaceAll('"','""')+'"'
  }
  download(name+'.csv','\ufeff'+rows.map(r=>r.map(escape).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}
