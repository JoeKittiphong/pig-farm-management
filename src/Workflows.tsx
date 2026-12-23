import { PHONE } from './device'
import { useState } from 'react'
import type { Farm } from './farm'
import { dayOf } from './farm'
import type { Modal } from './Fields'
import { economics,medicines,outstanding,shifts } from './production'
import { dateLabel,History,money,number,penLabel,titles } from './journal'

type Props={farm:Farm;open:(modal:Modal)=>void}
export function Dispensary({farm,open,owner}:Props & {owner:boolean}) {
  const today=dayOf()
  const soon=dayOf(new Date(Date.now()+30*86400000))
  const [query,search]=useState('')
  const [selected,select]=useState('')
  const lots=medicines(farm).filter(m=>(m.product+' '+m.lot).toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>a.expiry!.localeCompare(b.expiry!))
  return <>
    <section className="panel">
      <div className="section-head"><h2>คลังยาและวัคซีน</h2>
        <label className="search"><input placeholder="ชื่อผลิตภัณฑ์ / ล็อต" value={query} onChange={e=>search(e.target.value)}/></label></div>
      {lots.map(m=><div className="job" key={m.id}>
        <div><strong>{m.product} · {m.lot}</strong><small>{dateLabel(m.day)} {m.source}</small></div>
        <div><strong>{number(m.remaining)} / {number(m.qty!)} {m.unit}</strong>
          <small className={m.expiry!<=soon?'outgoing':''}>{m.expiry!<today?'หมดอายุแล้ว':'หมดอายุ'} {dateLabel(m.expiry!)}</small></div>
        <div className="actions"><button className="secondary" onClick={()=>select(selected===m.id?'':m.id)}>ประวัติล็อต</button>
          {!!m.remaining&&<button className="link" onClick={()=>open({type:'discard',medicine:m.id})}>ตัดทิ้ง</button>}</div>
      </div>)}
      {!lots.length&&<p className="empty">ยังไม่มีล็อตที่ตรงกัน</p>}
      <small>เบิกผ่านเมนูสุขภาพ ระบุปริมาณรวมตามหน่วยของล็อต {owner?'ค่าใช้จ่ายลงตอนรับเข้า':''}</small>
    </section>
    <section className="panel"><div className="section-head"><h2>รับเข้าและเบิกใช้</h2>{selected&&<button className="link" onClick={()=>select('')}>แสดงทุกล็อต</button>}</div>
      <History farm={farm} entries={farm.entries.filter(e=>selected?e.id===selected||e.medicine===selected:e.type==='medicine'||!!e.medicine)}/>
    </section>
  </>
}
export function ShiftBoard({farm,open}:Props) {
  const jobs=shifts(farm)
  return <section className="panel">
    <div className="section-head"><h2>{PHONE?'งานของฉัน':'งานส่งต่อ'} · {jobs.length}</h2><button className="secondary" onClick={()=>open({type:'handover'})}>{PHONE?'เพิ่มงาน':'ส่งต่องาน'}</button></div>
    {jobs.map(e=><div className="job" key={e.id}>
      <div><strong>{e.owner} · {e.shift}</strong><small className={e.due!<dayOf()?'outgoing':''}>{dateLabel(e.due!)} · {penLabel(farm,e.pen)}</small></div>
      <span>{e.note}</span><button className="secondary" onClick={()=>open({type:'complete',completed:e.id})}>ลงผลและปิด</button>
    </div>)}
  </section>
}

export function Bills({farm,open}:Props) {
  const bills=outstanding(farm)
  const choices=farm.entries.filter(e=>['income','expense'].includes(e.type)&&!farm.entries.some(x=>x.reversal===e.id))
  return <>
    {bills.length>0&&<section className="panel">
      <h2>ค้างรับ {money(bills.filter(b=>b.receivable).reduce((s,b)=>s+b.balance,0))} · ค้างจ่าย {money(bills.filter(b=>!b.receivable).reduce((s,b)=>s+b.balance,0))}</h2>
      <small>รวมทุกวัน บันทึกชำระบางส่วนหรือเต็มจำนวนได้ที่นี่</small>
      {bills.map(({entry:e,balance,receivable})=><div className="job" key={e.id}>
        <div><strong>{e.source} · {money(balance)}</strong><small>{dateLabel(e.day)} · {e.ref} {e.lot}</small></div>
        <span>{receivable?'ลูกหนี้':'เจ้าหนี้'} · {titles[e.type]}</span>
        <div className="actions"><button className="secondary" onClick={()=>open({type:'settle',invoice:e.id})}>{receivable?'รับเต็มบิล':'จ่ายเต็มบิล'}</button>
          <button className="link" onClick={()=>open({type:'payment',invoice:e.id})}>บางส่วน</button></div>
      </div>)}
    </section>}
    {choices.length>0&&<details className="panel"><summary>กลับรายการเงินที่ลงเอง</summary>
      {choices.slice().reverse().map(e=><div className="job" key={e.id}><strong>{dateLabel(e.day)} · {money(e.cash!)}</strong>
        <span>{e.category} · {e.note}</span><button className="secondary" onClick={()=>open({type:'reverse',reversal:e.id})}>กลับบัญชี</button></div>)}
    </details>}
  </>
}

export function Results({farm,open}:Props) {
  const rows=economics(farm)
  return <section className="panel">
    <div className="section-head"><h2>ปิดรุ่นและคำนวณต้นทุน</h2>
      <div className="actions"><button className="secondary" onClick={()=>open({type:'correction'})}>บันทึกข้อแก้ไข</button>
        <button className="primary" disabled={!farm.pigs.some(p=>p.status==='active')} onClick={()=>open({type:'groupSale'})}>ขายเป็นกลุ่ม</button></div>
    </div>
    <p className="muted">รวมตลอดรอบเลี้ยง ผูกค่าใช้จ่ายเพิ่มเติมกับรุ่นในหน้าบัญชีให้ครบก่อนปิด</p>
    {rows.map(r=><div className="result-row" key={r.name}>
      <div className="section-head"><strong>{r.name} · {r.total} ตัว</strong>{r.closed?<span className="badge done">ปิดรุ่นแล้ว</span>:
        <button className="secondary" disabled={!!(r.missing||r.financial)} onClick={()=>open({type:'close',batch:r.name})}>ตรวจและปิดรุ่น</button>}</div>
      <div className="summary-line">
        <span>FCR <b>{r.fcr===null?'—':number(r.fcr)}</b></span>
        <span>ต้นทุน/กก. ขาย <b>{r.perKg===null?'—':money(r.perKg)}</b></span>
        <span>กำไรตามต้นทุนที่บันทึก <b>{r.profit===null?'—':money(r.profit)}</b></span>
      </div>
      <small>ขาย {number(r.saleKg)} กก. · รายได้ {money(r.sales+r.otherIncome)} · ต้นทุน {money(r.totalCost)} (หมู {money(r.purchases)} อาหาร {money(r.feedCost)} สุขภาพ {money(r.medical)} อื่น ๆ {money(r.extra)})</small>
      <small>น้ำหนักเข้า {number(r.start)} กก. · ออกและตาย {number(r.exit)} กก. · อาหารจ่าย {number(r.kg)} กก. · สูญเสีย {number(r.waste)} กก. · เหลือ {number(r.leftover)} กก.</small>
      {(r.missing||r.financial)&&<small className="outgoing">{[r.missing,r.financial].filter(Boolean).join(' · ')}</small>}
    </div>)}
    <small>FCR ใช้อาหารจ่ายหักสูญเสียและคงเหลือ หารด้วยน้ำหนักเพิ่มรวมสัตว์ตาย ผลจากคอกผสมเป็นค่าประมาณ กำไรใช้ราคาซื้อขายเต็มบิล รวมต้นทุนที่ระบุรุ่นและค่าปันส่วนตอนปิดเท่านั้น</small>
  </section>
}
