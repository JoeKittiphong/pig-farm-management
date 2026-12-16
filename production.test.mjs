import assert from 'node:assert/strict'
import test from 'node:test'
import { seed,apply,dayOf,inventory } from './src/farm.ts'
import { economics,medicines,outstanding,shifts } from './src/production.ts'
import { feedLots,ledger } from './src/operations.ts'
import { DatabaseSync } from 'node:sqlite'
import { repository,transaction } from './store.mjs'
import { project,allowed } from './access.mjs'
import { mkdtempSync,rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fullCopy } from './backup.mjs'

const today=dayOf()
const yesterday=dayOf(new Date(Date.now()-86400000))
const tomorrow=dayOf(new Date(Date.now()+86400000))
const empty={...seed(),pigs:[],entries:[]}
const receive={type:'receive',id:'feed1',kg:'500',cost:'5000',feed:'grower',lot:'F1'}
const intake={id:'pig',type:'register',tag:'001,002',pen:'A1',weight:'20',batch:'B',source:'Supplier',amount:'2000'}
const issue={type:'issue',id:'issue',feed:'grower',pen:'A1',kg:'400',wasteKg:'10'}
const medicine={id:'stock',type:'medicine',kind:'vaccine',product:'sample',qty:'10',unit:'ขวด',amount:'100',source:'supplier',expiry:tomorrow,lot:'X'}
const visit={id:'visit',type:'vaccine',members:'pig,pig:1',medicine:'stock',qty:'2',dose:'test record',release:today,vet:'V'}
const sale={type:'groupSale',id:'sale',members:'pig,pig:1',source:'Buyer',ref:'R1',weight:'200',amount:'12000',payment:'credit'}
const close={type:'close',id:'closed',batch:'B',leftover:'6',closeCost:'500',note:'ส่วนกลาง'}
const run=(...actions)=>actions.reduce(apply,empty)

test('withdrawal blocks an entire sale; medicine expiry, waste, depletion and cost',()=>{
  let farm=run(intake,medicine,{...visit,members:'pig',release:tomorrow})
  assert.throws(()=>apply(farm,sale),/001/)
  assert.equal(farm.pigs.every(p=>p.status==='active'),true)
  assert.equal(medicines(farm)[0].remaining,8)
  assert.equal(farm.entries.at(-1).medCost,20)
  assert.throws(()=>apply(farm,{...visit,id:'over',qty:'9'}))
  assert.throws(()=>apply(farm,{...visit,id:'bad',type:'treat',note:'test'}))
  farm=apply(farm,{type:'discard',id:'w',medicine:'stock',qty:'8',note:'expired'})
  assert.equal(medicines(farm)[0].remaining,0)
  assert.throws(()=>run(intake,{...medicine,day:yesterday,expiry:yesterday},visit),/หมดอายุ/)
})
test('batch FCR, sale price, allocated cost and profit including a credit sale',()=>{
  const farm=run(intake,receive,issue,medicine,visit,{id:'labor',type:'expense',category:'ค่าแรง',amount:'200',batch:'B',note:'กะ'},sale)
  assert.equal(economics(farm)[0].fcr,null)
  const done=apply(farm,close)
  const r=economics(done)[0]
  assert.equal(r.fcr,384/160)
  assert.equal(r.totalCost,6720)
  assert.equal(r.perKg,33.6)
  assert.equal(r.profit,5280)
  assert.equal(ledger(done.entries).net,-7300)
  assert.throws(()=>apply(done,{...intake,id:'again',tag:'other'}),/ปิดแล้ว/)
  assert.throws(()=>apply(done,{type:'reverse',id:'x',reversal:'labor',note:'test'}))
  assert.throws(()=>run(intake,receive,issue,close))
  assert.throws(()=>run({...intake,weight:''},receive,issue,sale,close))
  assert.throws(()=>run(intake,receive,{...issue,wasteKg:'410'}))
})
test('partial payments, exact cents, cash reversal and reconciling closed sales',()=>{
  const part={id:'p',type:'payment',invoice:'sale',amount:'1999.99'}
  let f=run({...intake,payment:'credit'},sale,part)
  assert.deepEqual(outstanding(f).map(b=>b.balance),[2000,10000.01])
  assert.throws(()=>apply(f,{...part,id:'over',amount:'10000.02'}))
  f=apply(f,{id:'rest',type:'settle',invoice:'sale'})
  f=apply(f,{id:'settle',type:'settle',invoice:'pig'})
  assert.equal(outstanding(f).length,0)
  assert.equal(ledger(f.entries).net,10000)
  const old={id:'e',type:'expense',amount:'30',category:'ค่าไฟ',note:'test'}
  const rev={id:'r',type:'reverse',reversal:'e',note:'mistake'}
  const corrected=run(old,rev)
  assert.equal(ledger(corrected.entries).net,0)
  assert.throws(()=>apply(corrected,{...rev,id:'duplicate'}))
})
test('adjust a later feed lot with FIFO preserved; shifts close once',()=>{
  const f=run(receive,{...receive,lot:'F2',id:'feed2'},{type:'adjust',direction:'out',kg:'5',feed:'grower',id:'w',targetLot:'feed2',note:'เสียหาย'})
  assert.deepEqual(feedLots(f,'grower').map(x=>x.units),[50000,49500])
  assert.equal(inventory(f,'grower').kg,995)
  const handover={id:'send',type:'handover',due:today,owner:'staff',shift:'เช้า',note:'test'}
  const finish={id:'done',type:'complete',completed:'send',note:'done'}
  assert.equal(shifts(run(handover)).length,1)
  assert.equal(shifts(run(handover,finish)).length,0)
  assert.throws(()=>run(handover,finish,{...finish,id:'again'}))
})
test('workers see only non-financial details and vets cannot create expenses',()=>{
  const f=run(intake,receive,issue,medicine,visit,sale)
  for(const role of ['worker','vet']) {
    const filtered=project(f,{role})
    assert.equal(filtered.revision,f.entries.length)
    for(const e of filtered.entries) for(const k of ['cash','cost','price','bill','medCost']) assert.equal(k in e,false)
    assert.equal(allowed({role},sale),false)
    assert.equal(allowed({role},{...visit,amount:'1'}),false)
  }
})
test('migrates existing data and reopens a consistent independent backup',t=>{
  const dir=mkdtempSync(resolve(tmpdir(),'farm-v2-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const path=resolve(dir,'farm.sqlite'),out=resolve(dir,'copy.sqlite')
  const db=new DatabaseSync(path)
  const legacy=run(intake,receive,issue,medicine)
  db.exec('CREATE TABLE farm (id INTEGER PRIMARY KEY,state TEXT)')
  db.prepare('INSERT INTO farm VALUES(1,?)').run(JSON.stringify(legacy))
  const store=repository(db,path,empty)
  const f=store.load()
  transaction(db,()=>store.persist(apply(f,visit),f))
  assert.equal(db.prepare('SELECT count(*) AS n FROM draws').get().n,2)
  assert.equal(db.prepare('SELECT count(*) AS n FROM members').get().n,6)
  fullCopy(path,out)
  assert.throws(()=>fullCopy(path,out))
  const backup=new DatabaseSync(out)
  assert.deepEqual(repository(backup,out,empty).load(),store.load())
  db.close()
  backup.close()
})
test('1,000 finishers: multiple receipts, pens, sale batches and traceability',()=>{
  const db=new DatabaseSync(':memory:')
  const store=repository(db,':memory:',{...empty,pens:Array.from({length:40},(_,i)=>({id:'p'+i,name:String(i),barn:'north'}))})
  let f=store.load()
  function post(a){
    const next=apply(f,a)
    transaction(db,()=>store.persist(next,f))
    f=next
  }
  post({...receive,kg:'240000',cost:'3600000'})
  for(let i=0;i<40;i++) {
    const tags=Array.from({length:25},(_,j)=>'Z'+(i*25+j)).join(',')
    post({...intake,id:'r'+i,pen:'p'+i,tag:tags,amount:'35000'})
    post({...issue,id:'meal'+i,pen:'p'+i,kg:'6000',wasteKg:''})
  }
  for(let i=0;i<10;i++){
    post({...sale,id:'s'+i,members:f.pigs.slice(100*i,100*i+100).map(p=>p.id).join(','),weight:'11000',amount:'900000'})
  }
  post({...close,leftover:'0',closeCost:''})
  const result=economics(store.load())[0]
  assert.equal(result.total,1000)
  assert.equal(result.sold,1000)
  assert.ok(Math.abs(result.fcr-240/90)<0.0001)
  assert.equal(result.totalCost,5000000)
  assert.equal(result.profit,4000000)
  assert.equal(db.prepare('SELECT count(*) AS n FROM members').get().n,3000)
  db.close()
})

