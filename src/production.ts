import type { Farm } from './farm.ts'
import { batchReport, subjects } from './operations.ts'

export type Production={
  medicine?:string; qty?:number; unit?:string; medCost?:number; kind?:string
  price?:number; bill?:number; reversal?:string; targetLot?:string; correction?:string
  wasteKg?:number; leftover?:number; shift?:string; owner?:string; completed?:string
  closeCost?:number
}

export const cents=(n:number)=>Math.round(n*100)
export const medicineUnits=['ขวด','กล่อง','มล.','โดส','เม็ด','ซอง','กรัม']
export function medicines(farm:Farm) {
  const used=new Map<string,number>()
  for(const e of farm.entries) if(e.medicine) used.set(e.medicine,(used.get(e.medicine)||0)+cents(e.qty!))
  return farm.entries.filter(e=>e.type==='medicine').map(e=>({...e,remaining:(cents(e.qty!)-(used.get(e.id)||0))/100}))
}
export function outstanding(farm:Farm) {
  const paid=new Map<string,number>()
  for(const e of farm.entries) if(e.invoice) paid.set(e.invoice,(paid.get(e.invoice)||0)+Math.abs(cents(e.cash!)))
  return farm.entries.flatMap(e=>{
    const bill=e.bill??(e.type==='receive'&&e.created&&!e.cash?-e.cost!:0)
    if(!bill) return []
    const balance=(Math.abs(cents(bill))-(paid.get(e.id)||0))/100
    return balance>0?[{entry:e,balance,receivable:bill>0}]:[]
  })
}
export function shifts(farm:Farm) {
  const done=new Set(farm.entries.map(e=>e.completed))
  return farm.entries.filter(e=>e.type==='handover'&&!done.has(e.id)).sort((a,b)=>a.due!.localeCompare(b.due!))
}
export function economics(farm:Farm) {
  const byPig=new Map(farm.pigs.map(p=>[p.id,p.batch]))
  const rows=batchReport(farm).map(r=>({...r,start:0,exit:0,weighedIn:0,weighedOut:0,
    paidHeads:0,saleKg:0,medical:0,extra:0,otherIncome:0,waste:0,transfers:0,closed:false,leftover:0}))
  const map=new Map(rows.map(r=>[r.name,r]))
  const reversed=new Set(farm.entries.map(e=>e.reversal))
  for(const e of farm.entries) {
    const ids=subjects(e)
    const row=e.batch && map.get(e.batch)
    if(row) {
      if(e.type==='close') {
        row.closed=true
        row.leftover=e.leftover!
        row.extra+=e.closeCost||0
      }
      if(e.type==='expense'&&!reversed.has(e.id)) row.extra-=e.cash!
      if(e.type==='income'&&!reversed.has(e.id)) row.otherIncome+=e.cash!
    }
    for(const id of ids) {
      const r=map.get(byPig.get(id)!)
      if(!r) continue
      if(e.type==='register') {
        if(e.weight) {r.start+=e.weight;r.weighedIn++}
        if(e.cash||e.price!==undefined) r.paidHeads++
      }
      if(['sold','groupSale','dead'].includes(e.type)) {
        const kg=(e.weight||0)/ids.length
        if(kg) {r.exit+=kg;r.weighedOut++}
        if(e.type!=='dead') {
          if(e.price||e.cash) r.saleKg+=kg
          else r.transfers++
        }
      }
      if(e.type==='issue') r.waste+=(e.wasteKg||0)/ids.length
      if(['treat','vaccine'].includes(e.type)) r.medical+=((e.medCost||0)-(e.cash||0))/ids.length
    }
  }
  return rows.map(r=>{
    const gain=r.exit-r.start
    const consumed=r.kg-r.waste-r.leftover
    const totalCost=r.purchases+r.feedCost+r.medical+r.extra
    const missing=[
      r.total!==r.sold+r.dead && 'ยังมีหมูในรุ่น',
      r.weighedIn!==r.total && 'น้ำหนักรับเข้าไม่ครบ',
      r.weighedOut!==r.total && 'น้ำหนักออกหรือตายไม่ครบ',
      gain<=0 && 'น้ำหนักเพิ่มไม่เป็นบวก',
      consumed<=0 && 'ข้อมูลอาหารไม่พอ',
    ].filter(Boolean).join(' · ')
    const financial=[r.paidHeads!==r.total && 'ต้นทุนรับเข้าไม่ครบ',r.transfers>0 && 'มีการโอนออก',!r.saleKg && 'ไม่มียอดขาย'].filter(Boolean).join(' · ')
    const ready=r.closed&&!financial&&!missing
    return {...r,gain,consumed,totalCost,missing,financial,
      fcr:r.closed&&!missing?consumed/gain:null,perKg:ready?totalCost/r.saleKg:null,
      profit:ready?r.sales+r.otherIncome-totalCost:null}
  })
}
