import { cents, economics, medicines, medicineUnits, outstanding, shifts } from './production.ts'
import { allocate, categories, logTypes, releaseDay, holdsByPig, rounds, subjects, tasks, feedLots, validDate } from './operations.ts'
import type { Details } from './operations.ts'
import { layoutError, mapItems } from './layout.ts'
import type { Position } from './layout.ts'

export type Pig = { id: string; tag: string; pen: string; batch: string; status: 'active' | 'sold' | 'dead' }
export type Pen = { id: string; name: string; barn: string }
export type Feed = { id: string; name: string }
export type Entry = Details & { id: string; type: string; day: string; pen?: string; pig?: string; feed?: string; kg?: number; cost?: number; note: string }
export type Farm = { revision?:number; farmId?:string; barns: { id: string; name: string }[]; pens: Pen[]; pigs: Pig[]; feeds: Feed[]; entries: Entry[]; layouts?: Record<string, Record<string, Position>> }
export type Action = Record<string, string> & { id: string; type: string }

export function dayOf(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(date)
}

export function seed(): Farm {
  const today = dayOf()
  return {
    barns: [{ id: 'north', name: 'โรงเรือน A' }, { id: 'south', name: 'โรงเรือน B' }],
    pens: [{ id: 'A1', name: 'คอก A1', barn: 'north' }, { id: 'A2', name: 'คอก A2', barn: 'north' }, { id: 'B1', name: 'คอก B1', barn: 'south' }],
    pigs: Array.from({ length: 12 }, (_, i) => ({ id: 'demo-' + i, tag: String(i + 1).padStart(3, '0'), pen: ['A1', 'A2', 'B1'][Math.floor(i / 4)], batch: 'รุ่นทดลอง', status: 'active' })),
    feeds: [{ id: 'grower', name: 'อาหารหมูรุ่น' }, { id: 'finisher', name: 'อาหารหมูขุน' }],
    entries: [
      { id: 'sample-1', type: 'receive', day: today, feed: 'grower', kg: 500, cost: 7500, note: 'ยอดตั้งต้นทดลอง' },
      { id: 'sample-2', type: 'receive', day: today, feed: 'finisher', kg: 300, cost: 4200, note: 'ยอดตั้งต้นทดลอง' },
      { id: 'sample-3', type: 'check', day: today, pen: 'A1', note: 'อาหารปกติ · น้ำไหลปกติ · คอกแห้ง' },
    ],
  }
}

export function inventory(farm: Farm, feed: string) {
  const entries = farm.entries.filter(e => e.feed === feed)
  const kg = entries.reduce((sum, e) => sum + Math.round((e.kg ?? 0) * 100), 0) / 100
  const value = entries.reduce((sum, e) => sum + Math.round((e.cost ?? 0) * 100), 0) / 100
  return { kg, value, rate: kg > 0 ? value / kg : 0 }
}

export function estimateDays(farm: Farm, feed: string, now = new Date()) {
  const from = dayOf(new Date(now.getTime() - 6 * 86400000))
  const today = dayOf(now)
  const issues = farm.entries.filter(e => e.feed === feed && e.type === 'issue' && e.day >= from && e.day <= today)
  if (new Set(issues.map(e => e.day)).size < 3) return null
  const used = issues.reduce((sum, e) => sum - (e.kg ?? 0), 0)
  return inventory(farm, feed).kg * 7 / used
}

export function apply(farm: Farm, a: Action): Farm {
  if (typeof a.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(a.id) || a.id in Object.prototype || ['farm','warehouse'].includes(a.id)) throw Error('ไม่พบรหัสรายการ')
  if (farm.entries.some(e => e.id === a.id)) return farm
  if ([...farm.barns,...farm.pens,...farm.pigs,...farm.feeds].some(i => i.id === a.id)) throw Error('รหัสซ้ำ')
  const today = dayOf()
  const field = (name: string) => typeof a[name] === 'string' ? a[name].trim() : ''
  const need = (condition: unknown, message: string) => { if (!condition) throw Error(message) }
  const day = field('day') || today
  need(validDate(day) && day <= today, 'วันที่บันทึกไม่ถูกต้องหรือเป็นวันในอนาคต')
  const required = (key:string,label:string) => {
    const value = field(key)
    need(value && value.length <= 150, 'กรอก' + label + ' ไม่เกิน 150 ตัวอักษร')
    return value
  }
  const date = (key:string,min:string) => {
    const value = field(key)
    need(validDate(value) && value >= min, 'ตรวจวันนัด วันหมดอายุ หรือวันพ้นระยะหยุดยา ต้องไม่ก่อน ' + min)
    return value
  }
  const number = (name: string) => {
    const value = Number(field(name))
    need(Number.isFinite(value) && value > 0 && value <= 100000000 && Math.abs(Math.round(value * 100) - value * 100) < 0.00001, 'กรอกจำนวนมากกว่า 0 และใช้ทศนิยมไม่เกิน 2 ตำแหน่ง')
    return value
  }
  const round = (n: number) => Math.round(n * 100) / 100
  const pen = farm.pens.find(p => p.id === a.pen)
  const pig = farm.pigs.find(p => p.id === a.pig)
  const feed = farm.feeds.find(f => f.id === a.feed)
  const name = field('name')
  const note = field('note')
  need(note.length <= 1000 && name.length <= 100 && Object.entries(a).every(([k,v]) =>
    ['members','tag','note'].includes(k) || (typeof v==='string' && v.length<=150)), 'ข้อความยาวเกินกำหนด')
  const entry: Entry = { id: a.id, type: a.type, day, note }
  entry.created = new Date().toISOString()
  entry.operator = field('operator')
  entry.ref = field('ref')
  entry.time = field('time')
  need(!entry.time || /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(entry.time), 'เวลาไม่ถูกต้อง')
  const payment = (category:string, key='amount') => {
    if (field(key)) {
      entry.category = category
      entry.cash = -number(key)
    }
  }
  const checkBatch=(batch?:string)=>{
    if(!batch) return
    need(farm.pigs.some(p=>p.batch===batch),'ไม่พบรุ่น')
    need(!farm.entries.some(e=>e.type==='close'&&e.batch===batch),'รุ่นนี้ปิดแล้ว')
  }
  const sale=()=>{
    entry.price=number('amount')
    entry.category='ขายสุกร'
    if(a.payment==='credit') entry.bill=entry.price
    else entry.cash=entry.price
  }
  const takeMedicine=()=>{
    const m=medicines(farm).find(e=>e.id===a.medicine)
    if(!m||day<m.day||farm.entries.some(e=>e.medicine===m.id&&e.day>day)) throw Error('ตรวจล็อตและลำดับวันที่เบิก')
    need(a.type==='discard'||(m.kind===a.type && m.expiry!>=day),'ล็อตหมดอายุหรือผิดประเภท')
    const qty=number('qty')
    need(qty<=m.remaining,'เวชภัณฑ์ล็อตนี้ไม่พอ')
    const used=cents(m.qty!)-cents(m.remaining)
    const total=cents(-(m.cash||0))
    const allocated=(n:number)=>Math.round(total*(n/cents(m.qty!)))
    Object.assign(entry,{product:m.product,lot:m.lot,expiry:m.expiry,medicine:m.id,qty,unit:m.unit,
      medCost:(allocated(used+cents(qty))-allocated(used))/100})
  }
  const next: Farm = { ...farm, entries: [...farm.entries, entry] }
  switch (a.type) {
    case 'layout': {
      const scope = field('scope')
      const item = field('item')
      need(scope === 'farm' || farm.barns.some(barn => barn.id === scope), 'ไม่พบผังที่เลือก')
      const items = mapItems(farm, scope)
      const chosen = items.find(candidate => candidate.id === item)
      need(chosen, 'ไม่พบรายการบนผัง')
      need(['x', 'y', 'width', 'length'].every(key => /^\d+$/.test(field(key))), 'กรอกตำแหน่งและขนาดเป็นจำนวนเต็ม')
      const position = { x: Number(a.x), y: Number(a.y), width: Number(a.width), length: Number(a.length) }
      const others = items.flatMap(candidate => candidate.id !== item && candidate.position ? [candidate.position] : [])
      const error = layoutError(scope, position, others)
      if (error) throw Error(error)
      const layout = Object.fromEntries(items.flatMap(candidate => {
        const location = candidate.id === item ? position : candidate.position
        return location ? [[candidate.id, location]] : []
      }))
      next.layouts = { ...farm.layouts, [scope]: layout }
      entry.note = chosen?.name ?? ''
      break
    }
    case 'barn':
      entry.note = name
      need(name && !farm.barns.some(b => b.name === name), 'กรอกชื่อโรงเรือนที่ยังไม่ซ้ำ')
      next.barns = [...farm.barns, { id: a.id, name }]
      break
    case 'pen':
      entry.note = name
      entry.pen = a.id
      need(farm.barns.some(b => b.id === a.barn) && name && !farm.pens.some(p => p.name === name && p.barn === a.barn), 'กรอกชื่อคอกที่ยังไม่ซ้ำในโรงเรือน')
      next.pens = [...farm.pens, { id: a.id, name, barn: a.barn }]
      break
    case 'feed':
      entry.note = name
      need(name && !farm.feeds.some(f => f.name === name), 'กรอกชื่อสูตรอาหารที่ยังไม่ซ้ำ')
      next.feeds = [...farm.feeds, { id: a.id, name }]
      break
    case 'register': {
      const tags = field('tag').split(/[\s,]+/).filter(Boolean)
      need(!farm.entries.some(e=>e.type==='issue' && e.pen===a.pen && e.day>day),'มีการให้อาหารในคอกหลังวันที่เลือกแล้ว')
      const batch = required('batch','ชื่อรุ่น')
      need(!farm.entries.some(e=>e.type==='close'&&e.batch===batch),'รุ่นนี้ปิดแล้ว ใช้ชื่อใหม่')
      need(pen && tags.length && tags.length <= 300 && new Set(tags).size === tags.length &&
        tags.every(t => t.length <= 50 && !farm.pigs.some(p => p.tag === t)), 'เลือกคอกและกรอกเบอร์หูไม่ซ้ำกัน สูงสุด 300 ตัวต่อครั้ง')
      const members = tags.map((_,i) => i ? a.id + ':' + i : a.id)
      const age = field('age') ? number('age') : undefined
      need(!age || Number.isInteger(age), 'อายุต้องเป็นจำนวนวันเต็ม')
      const weight = field('weight') ? number('weight') : undefined
      Object.assign(entry, {members, pen:a.pen, batch, source:required('source','แหล่งที่มา'), age, weight,
        sex:field('sex'), breed:field('breed')})
      if(field('release')) entry.release=date('release',day)
      if(a.payment==='paid') need(field('amount'),'กรอกราคาที่จ่าย')
      if(a.payment==='free') need(!field('amount'),'รับฟรีต้องเว้นช่องราคา')
      if(a.payment==='credit'){
        entry.price=number('amount')
        entry.bill=-entry.price
        entry.category='ซื้อลูกหมู'
      } else if(a.payment==='free') entry.price=0
      else payment('ซื้อลูกหมู')
      next.pigs = [...farm.pigs, ...tags.map((tag,i) => ({id:members[i], tag, batch, pen:a.pen, status:'active' as const}))]
      break
    }
    case 'plan':
    case 'vaccine':
    case 'treat':
    case 'symptom':
    case 'follow':
    case 'cancel': {
      const members = field('members').split(',').filter(Boolean)
      const selected = farm.pigs.filter(p => members.includes(p.id) && p.status === 'active')
      need(selected.length && selected.length === members.length, 'เลือกหมูที่ยังอยู่ในฟาร์มอย่างน้อยหนึ่งตัวและไม่ซ้ำกัน')
      need(!farm.entries.some(e => e.day > day && ['register','move'].includes(e.type) && subjects(e).some(id => members.includes(id))), 'วันที่ต้องไม่ก่อนการรับเข้าหรือย้ายคอกล่าสุด')
      if (a.pen) need(selected.every(p=>p.pen===a.pen),'หมูอยู่คนละคอกกับที่เลือก')
      entry.members = members
      if (selected.every(p => p.pen === selected[0].pen)) entry.pen = selected[0].pen
      if (a.link) {
        const task = tasks(farm).find(t => t.entry.id === a.link)
        if (!task || !members.every(id => task.ids.includes(id))) throw Error('นัดนี้ปิดแล้วหรือเลือกหมูไม่ตรงนัด')
        need(day>=task.entry.day,'วันลงผลต้องไม่ก่อนรายการที่สร้างนัด')
        need(a.type === 'cancel' || a.type === (task.entry.type === 'plan' ? 'vaccine' : 'follow'), 'ประเภทงานไม่ตรงนัด')
        entry.link = a.link
      } else need(!['follow','cancel'].includes(a.type), 'เลือกนัดก่อนบันทึกผล')
      if (a.type === 'plan' || a.type === 'symptom' || field('due')) {
        entry.due = date('due', day)
        need(a.type !== 'cancel', 'ไม่สามารถนัดซ้ำเมื่อยกเลิก')
      }
      if (['plan','vaccine','treat'].includes(a.type)) {
        if(!a.medicine || a.type==='plan') entry.product = required('product','ชื่อวัคซีนหรือยา')
        entry.vet = required('vet','สัตวแพทย์หรือเลขที่แผน')
      }
      if (['vaccine','treat'].includes(a.type)) {
        if(a.medicine) takeMedicine()
        else {
          entry.lot = required('lot','ล็อตผลิตภัณฑ์')
          entry.expiry = date('expiry', day)
        }
        entry.dose = required('dose','ขนาดและวิธีให้ตามเอกสาร')
        entry.release = date('release', day)
        payment('วัคซีนและยา')
      }
      if (['symptom','follow','cancel','treat'].includes(a.type)) need(note, 'กรอกอาการ ผล หรือเหตุผล')
      if (a.type === 'follow') entry.result = required('result','ผลติดตาม')
      break
    }
    case 'handover':
      entry.owner=required('owner','ผู้รับงาน')
      entry.shift=required('shift','กะ')
      entry.due=date('due',day)
      need(note,'กรอกรายละเอียดงาน')
      if(a.pen){need(pen,'เลือกคอก');entry.pen=a.pen}
      break
    case 'complete': {
      const job=shifts(farm).find(e=>e.id===a.completed)
      if(!job||day<job.day||!note) throw Error('ตรวจงานค้าง วันที่ และผลการปฏิบัติ')
      entry.completed=job.id
      entry.pen=job.pen
      entry.owner=job.owner
      break
    }
    case 'medicine':
      entry.product=required('product','ชื่อผลิตภัณฑ์')
      entry.lot=required('lot','ล็อต')
      entry.kind=required('kind','ประเภท')
      need(['vaccine','treat'].includes(entry.kind),'เลือกประเภทเวชภัณฑ์')
      entry.source=required('source','ผู้จำหน่าย')
      entry.unit=required('unit','หน่วยนับ')
      need(medicineUnits.includes(entry.unit),'เลือกหน่วยนับ')
      entry.qty=number('qty')
      entry.expiry=date('expiry',day)
      payment('วัคซีนและยา')
      break
    case 'discard':
      need(note,'กรอกเหตุผลการตัดทิ้ง')
      takeMedicine()
      break
    case 'groupSale': {
      const members=field('members').split(',').filter(Boolean)
      const selected=farm.pigs.filter(p=>p.status==='active'&&members.includes(p.id))
      need(selected.length && selected.length===members.length && new Set(selected.map(p=>p.batch)).size===1,'เลือกหมูในรุ่นเดียวกันที่ยังอยู่ในฟาร์ม')
      need(!farm.entries.some(e=>e.day>day&&subjects(e).some(id=>members.includes(id))),'มีประวัติหมูหลังวันที่ขาย')
      const holds=holdsByPig(farm)
      for(const p of selected) need(day>=(holds.get(p.id)||''),'เบอร์ '+p.tag+' ยังไม่พ้นระยะหยุดยา')
      entry.members=members
      entry.batch=selected[0].batch
      if(selected.every(p=>p.pen===selected[0].pen)) entry.pen=selected[0].pen
      entry.weight=number('weight')
      entry.source=required('source','ผู้ซื้อ')
      entry.ref=required('ref','เลขใบชั่งหรือเอกสาร')
      sale()
      next.pigs=farm.pigs.map(p=>members.includes(p.id)?{...p,status:'sold'}:p)
      break
    }
    case 'payment':
    case 'settle': {
      const item=outstanding(farm).find(i=>i.entry.id===a.invoice)
      if(!item) throw Error('ไม่พบบิลค้าง หรือชำระครบแล้ว')
      const invoice=item.entry
      need(day>=invoice.day,'วันชำระต้องไม่ก่อนวันเปิดบิล')
      const amount=a.type==='payment'?number('amount'):item.balance
      need(amount<=item.balance,'ยอดชำระเกินยอดค้าง')
      entry.invoice=invoice.id
      entry.category=invoice.category||'อาหารสัตว์'
      entry.cash=item.receivable?amount:-amount
      entry.source=invoice.source
      entry.lot=invoice.lot
      entry.ref=entry.ref||invoice.ref
      break
    }
    case 'reverse': {
      const old=farm.entries.find(e=>e.id===a.reversal)
      if(!old||!['income','expense'].includes(old.type)||!old.cash||old.day>day||!note||farm.entries.some(e=>e.reversal===old.id)) throw Error('ตรวจรายการ วันที่ และเหตุผลการกลับบัญชี')
      checkBatch(old.batch)
      entry.reversal=old.id
      entry.category=old.category
      entry.cash=-old.cash
      entry.batch=old.batch
      break
    }
    case 'correction': {
      const old=farm.entries.find(e=>e.id===a.correction)
      if(!old||day<old.day||!note) throw Error('เลือกรายการต้นฉบับและระบุข้อแก้ไข')
      entry.correction=old.id
      entry.pen=old.pen
      entry.members=subjects(old)
      break
    }
    case 'close': {
      const batch=required('batch','รุ่น')
      checkBatch(batch)
      const row=economics(farm).find(r=>r.name===batch)!
      need(!row.missing&&!row.financial, [row.missing,row.financial].filter(Boolean).join(' · '))
      entry.batch=batch
      entry.leftover=field('leftover')==='0'?0:number('leftover')
      need(cents(entry.leftover)<cents(row.consumed),'อาหารเหลือเกินยอดที่จ่ายสุทธิ')
      entry.closeCost=field('closeCost')?number('closeCost'):0
      need(note,'ระบุวิธีปันส่วนและยืนยันการตรวจต้นทุน')
      need(!farm.entries.some(e=>e.day>day&&(e.batch===batch||subjects(e).some(id=>farm.pigs.some(p=>p.id===id&&p.batch===batch)))),'ตรวจวันที่ปิดรุ่น')
      break
    }
    case 'income':
    case 'expense':
      need(categories[a.type].includes(field('category')), 'เลือกหมวดบัญชี')
      need(note, 'กรอกรายละเอียดรายการเงิน')
      if(field('batch')) {checkBatch(field('batch'));entry.batch=field('batch')}
      entry.category = a.category.trim()
      entry.cash = number('amount') * (a.type === 'income' ? 1 : -1)
      entry.source = field('source')
      break
    case 'log':
      need(note && logTypes.includes(field('category')), 'เลือกประเภทและกรอกผลการดำเนินการ')
      entry.category = field('category')
      if (a.pen) {
        need(pen, 'ไม่พบคอก')
        entry.pen = a.pen
      }
      entry.source = field('source')
      if (entry.category === logTypes[0]) {
        need(entry.source && entry.time && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(field('result')) && field('result')>=entry.time, 'กรอกชื่อผู้เข้า เวลาเข้า และเวลาออกภายในวันเดียวกัน')
        entry.result = field('result')
      }
      break
    case 'move':
    case 'sold':
    case 'dead':
    case 'weight':
    case 'pig-note': {
      if (pig?.status !== 'active') throw Error('หมูตัวนี้ไม่อยู่ในฝูงแล้ว')
      need(!farm.entries.some(e => e.day > day && subjects(e).includes(pig.id)), 'วันที่ต้องไม่ก่อนประวัติล่าสุดของหมู')
      Object.assign(entry, { pig: pig.id, pen: pig.pen })
      if (a.type === 'move') {
        need(pen && pen.id !== pig.pen, 'เลือกคอกปลายทางอื่น')
        need(!farm.entries.some(e=>e.type==='issue' && e.pen===a.pen && e.day>day),'มีการให้อาหารในคอกปลายทางหลังวันที่เลือกแล้ว')
        entry.destination = a.pen
        next.pigs = farm.pigs.map(p => p.id === pig.id ? { ...p, pen: a.pen } : p)
      } else if (a.type === 'pig-note') {
        need(note, 'กรอกข้อมูลที่ต้องการบันทึก')
      } else if (a.type === 'weight') {
        entry.weight = number('weight')
      } else {
        if (a.type === 'sold') {
          const release = releaseDay(farm,pig.id)
          need(day >= release, 'ยังไม่พ้นระยะหยุดยา ขายได้ตั้งแต่ ' + release)
          entry.source = required('source','ผู้ซื้อหรือปลายทาง')
          if (a.removal==='transfer') {
            need(note,'ระบุเหตุผลที่นำออกโดยไม่ขาย')
            entry.note='นำออกโดยไม่ขาย · '+note
          } else {
            entry.weight = number('weight')
            sale()
          }
          if(a.removal==='transfer' && field('weight')) entry.weight=number('weight')
        } else {
          need(note, 'กรอกสาเหตุและการจัดการซาก')
          if(field('weight')) entry.weight=number('weight')
        }
        const status = a.type
        next.pigs = farm.pigs.map(p => p.id === pig.id ? { ...p, status } : p)
      }
      break
    }
    case 'ration':
      need(pen,'เลือกคอก')
      need(!farm.entries.some(e=>e.pen===a.pen && e.type==='ration' && e.day>day),'มีการกำหนดเป้าหลังวันที่เลือกแล้ว')
      entry.pen=a.pen
      entry.targetKg=field('targetKg')==='0' ? 0 : number('targetKg')
      break
    case 'check':
      need(pen, 'เลือกคอก')
      entry.pen = a.pen
      entry.water = required('water','สภาพน้ำ')
      entry.source = field('source')
      if (field('liters')) entry.liters=number('liters')
      entry.appetite = required('appetite','การกินอาหาร')
      entry.climate = required('climate','สภาพคอก')
      entry.result = required('result','อาการที่พบ')
      if ([entry.water, entry.appetite, entry.climate, entry.result].some(x => x !== 'ปกติ')) need(note,'อธิบายสิ่งผิดปกติและการดำเนินการ')
      break
    case 'receive':
    case 'issue':
    case 'adjust': {
      need(feed, 'เลือกอาหาร')
      const kg = number('kg')
      need(!farm.entries.some(e => e.feed === a.feed && e.day > day), 'ต้องบันทึกตามลำดับวันที่ของอาหารสูตรนี้')
      const stock = inventory(farm, a.feed)
      entry.feed = a.feed
      if (a.type === 'receive') {
        entry.kg = kg
        entry.cost = number('cost')
        entry.source = field('source')
        entry.lot = field('lot')
        if (field('expiry')) entry.expiry = date('expiry', day)
        if (a.payment !== 'unpaid') payment('อาหารสัตว์','cost')
      } else {
        const increase = a.type === 'adjust' && a.direction === 'in'
        if (a.type === 'issue') {
          need(pen, 'เลือกคอกที่ให้อาหาร')
          need(!farm.entries.some(e => e.day > day && (e.pen === a.pen || e.destination === a.pen) &&
            ['register','move','dead','sold','groupSale'].includes(e.type)), 'มีการเปลี่ยนจำนวนหมูหลังวันที่เลือก')
          entry.members = farm.pigs.filter(p => p.status === 'active' && p.pen === a.pen).map(p => p.id)
          need(entry.members.length, 'คอกนี้ไม่มีหมู')
          if(field('wasteKg')) {
            entry.wasteKg=number('wasteKg')
            need(entry.wasteKg<=kg,'อาหารสูญเสียเกินปริมาณที่จ่าย')
          }
          if (field('round')) {
            need(rounds.includes(a.round), 'เลือกรอบให้อาหาร')
            entry.round = a.round
          }
        }
        if (increase) {
          entry.lot = field('lot')
          if (field('expiry')) entry.expiry = date('expiry',day)
        }
        if (a.type === 'adjust') need(note && ['in', 'out'].includes(a.direction), 'ระบุเหตุผลและทิศทางการปรับยอด')
        if (!increase) need(kg <= round(stock.kg), 'อาหารคงเหลือไม่เพียงพอ')
        if(a.type==='adjust'&&!increase&&a.targetLot) {
          const lot=feedLots(farm,a.feed).find(l=>l.id===a.targetLot)
          if(!lot||lot.units<cents(kg)) throw Error('ยอดในล็อตไม่พอ')
          entry.targetLot=lot.id
          entry.lots=[{id:lot.id,lot:lot.lot,kg}]
        } else if (!increase) entry.lots = allocate(farm,a.feed,kg,a.type === 'issue' ? day : undefined)
        entry.pen = a.type === 'issue' ? a.pen : undefined
        entry.kg = increase ? kg : -kg
        entry.cost = increase ? number('cost') : -(kg === round(stock.kg) ? round(stock.value) : round(kg * stock.rate))
      }
      break
    }
    default:
      throw Error('ไม่รู้จักรายการนี้')
  }
  return next
}



