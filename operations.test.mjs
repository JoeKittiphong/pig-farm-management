import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { apply, dayOf, seed, inventory } from './src/farm.ts'
import { feeding, ledger, tasks, feedLots, releaseDay, batchReport, unpaid } from './src/operations.ts'
import { snapshot, restore } from './backup.mjs'

const day=dayOf(), yesterday=dayOf(new Date(Date.now()-86400000)), tomorrow=dayOf(new Date(Date.now()+86400000))
const intake={id:'r',type:'register',tag:'T01, T02',source:'ต้นทาง',batch:'R1',pen:'A1',amount:'2150.75'}
const vaccine={id:'v',type:'vaccine',members:'r',lot:'x',product:'test',vet:'vet',dose:'document',expiry:tomorrow,release:tomorrow,due:day}
const sell={id:'sale',type:'sold',pig:'r',amount:'5400',weight:'100',source:'buyer'}
const receipt={id:'buy',type:'receive',feed:'grower',kg:'10',lot:'X',source:'โรงงาน',expiry:tomorrow,cost:'102.35'}
const issue={id:'use',type:'issue',feed:'grower',kg:'12.50',round:'เช้า',pen:'A1'}

test('daily feed targets span meals, carry forward, and exclude later changes',()=>{
  const plan={type:'ration',id:'goal',pen:'A1',targetKg:'20',day:yesterday}
  let f=apply(seed(),plan)
  f=apply(f,issue)
  assert.equal(feeding(f,'A1',day).remaining,7.5)
  f=apply(f,{...issue,id:'second',kg:'7.50',round:'เย็น'})
  assert.equal(feeding(f,'A1',day).pending,false)
  f=apply(f,{...plan,day,id:'new',targetKg:'25'})
  assert.equal(feeding(f,'A1',day).remaining,5)
  assert.equal(feeding(f,'A1',yesterday).remaining,20)
  assert.equal(feeding(f,'A1',tomorrow).remaining,25)
})

test('batch intake is atomic, preserves tags and charges once',()=>{
  const farm=apply(seed(),intake)
  assert.equal(farm.pigs.length,14)
  assert.deepEqual(farm.pigs.slice(-2).map(p=>p.tag),['T01','T02'])
  assert.throws(()=>apply(farm,{...intake,id:'dup',tag:'T03,T01'}))
  assert.throws(()=>apply(farm,{...intake,id:'dup',tag:'T03 T03'}))
  assert.equal(ledger(farm.entries).expense,2150.75)
  assert.equal(batchReport(farm).find(r=>r.name==='R1').purchases,2150.75)
  assert.equal(apply(farm,intake),farm)
})

test('partial vaccination follows a moved pig, case closes once, latest withdrawal wins',()=>{
  let f=apply(seed(),intake)
  f=apply(f,{id:'plan',type:'plan',members:'r,r:1',product:'test',vet:'vet',due:day})
  f=apply(f,{id:'move',type:'move',pig:'r',pen:'A2'})
  f=apply(f,{...vaccine,link:'plan'})
  assert.deepEqual(tasks(f).map(t=>t.ids),[['r:1'],['r']])
  assert.throws(()=>apply(f,{...vaccine,id:'dup',link:'plan'}))
  const follow={id:'f',type:'follow',members:'r',link:'v',note:'ติดตามแล้ว',result:'ปกติ'}
  f=apply(f,follow)
  assert.throws(()=>apply(f,{...follow,id:'f2'}))
  f=apply(f,{...vaccine,type:'treat',note:'record',id:'later',due:'',release:day})
  assert.equal(releaseDay(f,'r'),tomorrow)
  assert.throws(()=>apply(f,sell),/ระยะหยุดยา/)
  f=apply(f,{...sell,pig:'r:1'})
  assert.equal(tasks(f).length,0)
  assert.equal(ledger(f.entries).net,3249.25)
  assert.throws(()=>apply(f,{...sell,id:'dup',pig:'r:1'}))
  assert.equal(apply(f,{id:'d',type:'dead',pig:'r',note:'บันทึกซาก'}).pigs.at(-2).status,'dead')
})

test('calendar and symptom validation; withdrawal boundary is inclusive',()=>{
  let f=apply(seed(),intake)
  for (const data of [{day:tomorrow},{due:'2026-02-29'},{expiry:yesterday},{release:''},{members:'unknown'},{lot:''}]) {
    assert.throws(()=>apply(f,{...vaccine,...data}))
  }
  assert.throws(()=>apply(f,{type:'symptom',id:'s',members:'r',note:'อาการ'}))
  assert.throws(()=>apply(f,{type:'check',id:'c',pen:'A1',appetite:'กินน้อย',water:'ปกติ',climate:'ปกติ',result:'ปกติ'}))
  f=apply(f,{type:'symptom',id:'s',members:'r',note:'อาการ',due:day})
  assert.equal(tasks(f).length,1)
  f=apply(f,{...vaccine,release:day})
  assert.equal(apply(f,sell).pigs.at(-2).status,'sold')
})

test('FIFO splits physical lots without double charging, snapshot survives moves',()=>{
  let f=apply({...seed(),entries:[]},intake)
  f=apply(f,receipt)
  f=apply(f,{...receipt,id:'b2',lot:'Y',cost:'200'})
  f=apply(f,issue)
  assert.deepEqual(f.entries.at(-1).lots,[{id:'buy',lot:'X',kg:10},{id:'b2',lot:'Y',kg:2.5}])
  assert.equal(feedLots(f,'grower')[0].units,750)
  assert.equal(inventory(f,'grower').kg,7.5)
  assert.equal(ledger(f.entries).expense,2453.10)
  f=apply(f,{id:'move',type:'move',pig:'r',pen:'B1'})
  assert.equal(batchReport(f).find(r=>r.name==='R1').kg,12.5/6*2)
  assert.throws(()=>apply(f,{...receipt,id:'old',day:yesterday}))
})

test('expired stock blocked until adjustment, unpaid invoice settles once',()=>{
  let f=apply({...seed(),entries:[]},{...receipt,day:yesterday,expiry:yesterday,payment:'unpaid'})
  assert.throws(()=>apply(f,{...issue,kg:'1'}),/หมดอายุ/)
  f=apply(f,{type:'adjust',id:'adjust',feed:'grower',kg:'10',direction:'out',note:'หมดอายุ'})
  assert.equal(ledger(f.entries).net,0)
  assert.equal(unpaid(f).length,1)
  f=apply(f,{type:'settle',id:'pay',invoice:'buy'})
  assert.equal(unpaid(f).length,0)
  assert.throws(()=>apply(f,{type:'settle',id:'dup',invoice:'buy'}))
  f=apply(f,{type:'income',id:'inc',category:'ขายมูลสัตว์',amount:'200',note:'รอบแรก'})
  f=apply(f,{type:'expense',id:'exp',category:'ค่าน้ำ',amount:'20.25',note:'รอบแรก'})
  assert.equal(ledger(f.entries).net,77.40)
  assert.throws(()=>apply(f,{type:'expense',id:'bad',category:'ค่าน้ำ',amount:'-10',note:'ผิด'}))
})

test('daily snapshot keeps original, restores SQLite without overwriting, rejects broken references',t=>{
  const dir=mkdtempSync(resolve(tmpdir(),'farm-test-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const original=resolve(dir,'old.sqlite'), out=resolve(dir,'restored.sqlite')
  const state=JSON.stringify(apply(seed(),intake))
  snapshot(original,day,state)
  snapshot(original,day,'{}')
  const file=resolve(dir,'backups','old.sqlite',day+'.json')
  assert.equal(readFileSync(file,'utf8'),state)
  restore(file,out)
  assert.throws(()=>restore(file,out),/EEXIST/)
  const db=new DatabaseSync(out,{readOnly:true})
  assert.equal(db.prepare('select state from farm where id=1').get().state,state)
  db.close()
  const bad=resolve(dir,'invalid.json')
  writeFileSync(bad,JSON.stringify({...seed(),pens:[]}))
  assert.throws(()=>restore(bad,original),/อ้างอิง/)
})
