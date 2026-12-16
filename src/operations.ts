import type { Farm, Entry } from './farm.ts'
import type { Production } from './production.ts'

export const categories = {
  income: ['ขายสุกร', 'ขายมูลสัตว์', 'เงินชดเชย', 'รายรับอื่น'],
  expense: ['ซื้อลูกหมู', 'อาหารสัตว์', 'วัคซีนและยา', 'สัตวแพทย์', 'ค่าแรง', 'ค่าน้ำ', 'ค่าไฟ', 'ขนส่ง', 'ซ่อมบำรุง', 'อุปกรณ์', 'สุขาภิบาล', 'ค่าเช่า', 'รายจ่ายอื่น'],
}
export const logTypes = ['บุคคลและรถเข้าออก', 'ล้างและฆ่าเชื้อ', 'พักคอก', 'ตรวจคุณภาพน้ำ', 'สารเคมี', 'จัดการซาก', 'มูลและน้ำเสีย', 'ควบคุมพาหะ', 'ตรวจอุปกรณ์', 'บุคลากรและการฝึกอบรม', 'อื่น ๆ']
export const rounds = ['เช้า', 'กลางวัน', 'เย็น', 'กลางคืน', 'เติมระหว่างวัน']
export const healthTypes = ['plan', 'vaccine', 'treat', 'symptom', 'follow', 'cancel']
export type Details = Production & {
  operator?: string; created?: string; time?: string; source?: string; ref?: string
  members?: string[]; batch?: string; sex?: string; breed?: string; age?: number; weight?: number
  round?: string; water?: string; appetite?: string; climate?: string; result?: string
  product?: string; lot?: string; expiry?: string; dose?: string; vet?: string
  due?: string; release?: string; link?: string; category?: string; cash?: number
  destination?: string; lots?: { id:string; lot:string; kg:number }[]
  invoice?: string
  targetKg?: number; liters?:number
}

export function feeding(farm:Farm, pen:string, day:string) {
  const events=farm.entries.filter(e=>e.pen===pen && e.day<=day)
  const target=events.findLast(e=>e.type==='ration')?.targetKg ?? 0
  const issues=events.filter(e=>e.type==='issue' && e.day===day)
  const kg=issues.reduce((sum,e)=>sum-Math.round(e.kg!*100),0)/100
  const remaining=Math.max(0, Math.round((target-kg)*100)/100)
  return {issues,kg,target,remaining,pending:!issues.length || remaining>0}
}

export function unpaid(farm:Farm) {
  const paid=new Map<string,number>()
  for (const e of farm.entries) if(e.invoice) paid.set(e.invoice,(paid.get(e.invoice)||0)-Math.round(e.cash!*100))
  return farm.entries.filter(e=>e.type==='receive' && e.created && !e.cash && (paid.get(e.id)||0)<Math.round(e.cost!*100))
}

export function validDate(day: string) {
  return /^20\d\d-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10) === day
}

export function subjects(e: Entry) {
  return e.members ?? (e.pig ? [e.pig] : [])
}

export function releaseDay(farm: Farm, id: string) {
  return farm.entries.reduce((last, e) => e.release && e.release > last && subjects(e).includes(id) ? e.release : last, '')
}

export function holdsByPig(farm:Farm) {
  const map=new Map<string,string>()
  for(const e of farm.entries) {
    if(!e.release) continue
    for(const id of subjects(e)) if(e.release>(map.get(id)||'')) map.set(id,e.release)
  }
  return map
}

// Resolve a group appointment by animal, even after a move or a partial visit.
export function tasks(farm: Farm) {
  const active = new Set(farm.pigs.filter(p => p.status === 'active').map(p => p.id))
  const done = new Map<string, Set<string>>()
  for (const e of farm.entries) {
    if (!e.link) continue
    if (!done.has(e.link)) done.set(e.link, new Set())
    for (const id of subjects(e)) done.get(e.link)!.add(id)
  }
  return farm.entries.filter(e => e.due).map(e => ({
    entry:e, due:e.due!, ids:subjects(e).filter(id => active.has(id) && !done.get(e.id)?.has(id)),
  })).filter(t => t.ids.length).sort((a,b) => a.due.localeCompare(b.due))
}

// Quantities are hundredths of kg. Physical rotation is independent of weighted cost.
type Lot = { id:string; lot:string; day:string; expiry?:string; source?:string; units:number }
function consume(queue: Lot[], units:number, day?:string) {
  const used = []
  while (units > 0) {
    const item = queue[0]
    if (!item) throw Error('อาหารคงเหลือไม่เพียงพอ')
    if (day && item.expiry && item.expiry < day) throw Error('ล็อต ' + item.lot + ' หมดอายุแล้ว กรุณาแยกออกและปรับลดยอดก่อน')
    const take = Math.min(units, item.units)
    used.push({ id:item.id, lot:item.lot, kg:take / 100 })
    units -= take
    item.units -= take
    if (!item.units) queue.shift()
  }
  return used
}

export function feedLots(farm: Farm, feed:string) {
  const queue: Lot[] = []
  for (const e of farm.entries) {
    if (e.feed !== feed || !e.kg) continue
    const units = Math.round(e.kg * 100)
    if (units > 0) queue.push({id:e.id, lot:e.lot || 'ไม่ระบุ · ' + e.id.slice(0,8), day:e.day, source:e.source, expiry:e.expiry, units})
    else if(e.targetLot) {
      const index=queue.findIndex(l=>l.id===e.targetLot)
      if(index<0||queue[index].units < -units) throw Error('ยอดในล็อตไม่พอ')
      queue[index].units+=units
      if(!queue[index].units) queue.splice(index,1)
    } else consume(queue, -units)
  }
  return queue
}

export function allocate(farm: Farm, feed:string, kg:number, day?:string) {
  return consume(feedLots(farm, feed), Math.round(kg * 100), day)
}

export function ledger(entries: Entry[]) {
  const rows = entries.filter(e => e.cash)
  let income = 0, expense = 0
  const groups = new Map<string,number>()
  for (const e of rows) {
    const cents = Math.round(e.cash! * 100)
    if (e.reversal ? cents < 0 : cents > 0) income += cents
    else expense -= cents
    const key = e.category!
    groups.set(key, (groups.get(key) || 0) + cents)
  }
  return { rows, income:income/100, expense:expense/100, net:(income-expense)/100, groups }
}

export function batchReport(farm: Farm) {
  const pigs = new Map(farm.pigs.map(p => [p.id,p]))
  const rows = new Map<string,{ name:string; total:number; sold:number; dead:number; kg:number; feedCost:number; sales:number; purchases:number }>()
  for (const pig of farm.pigs) {
    if (!rows.has(pig.batch)) rows.set(pig.batch,{name:pig.batch, total:0, sold:0, dead:0, kg:0, feedCost:0, sales:0, purchases:0})
    const row = rows.get(pig.batch)!
    row.total++
    if (pig.status !== 'active') row[pig.status]++
  }
  for (const e of farm.entries) {
    if (!['register','sold','groupSale','issue'].includes(e.type)) continue
    const ids = subjects(e)
    for (const id of ids) {
      const row = rows.get(pigs.get(id)!.batch)!
      if (e.type === 'issue') {
        row.kg -= e.kg! / ids.length
        row.feedCost -= e.cost! / ids.length
      } else if (e.type === 'register') row.purchases += (e.price??-(e.cash || 0)) / ids.length
      else row.sales += (e.price??(e.cash || 0)) / ids.length
    }
  }
  return [...rows.values()]
}
