import {test,expect,chromium} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {seed} from './src/farm.ts'
import {preview} from 'vite'
let server,upgrade=false
test.beforeAll(async()=>{
  const source=await readFile('dist-pwa/sw.js','utf8')
  server=await preview({preview:{port:4196,strictPort:true,host:'127.0.0.1'},plugins:[{
    name:'test-next-worker',
    configurePreviewServer(host){
      host.middlewares.use((req,res,next)=>{
        if(!upgrade||req.url!=='/sw.js') return next()
        res.setHeader('Content-Type','application/javascript')
        res.end(source.replace("const version=prefix+'","const version=prefix+'new-"))
      })
    }
  }]})
})
test.afterAll(async()=>{await server?.close()})

const button=(root,name)=>root.getByRole('button',{name,exact:true})
const click=(page,name)=>button(page,name).click()
async function more(page,name){
  await click(page,'เพิ่มเติม')
  await click(page,name)
}
const form=page=>page.locator('dialog[open]:not(.more-sheet)')
const field=(page,key)=>form(page).locator('[name="'+key+'"]')
async function save(page,values={},options={}){
  for(const [k,v] of Object.entries(values)) await field(page,k).fill(v)
  for(const [k,v] of Object.entries(options)) await field(page,k).selectOption(v)
  await click(form(page),'บันทึก')
  await expect(form(page)).toHaveCount(0)
}
async function start(page){
  await page.goto('/')
  await expect(button(page,'เพิ่มโรงเรือนแรก')).toBeVisible()
  await page.evaluate(async()=>{await navigator.serviceWorker.ready})
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
}
async function fits(page){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width)
}
const choose=(page,name,buffer)=>page.locator('.file-label input').setInputFiles({name,buffer,mimeType:'application/octet-stream'})

test('Chrome installability in a temporary regular profile',async({},info)=>{
  const profile=await chromium.launchPersistentContext('',{channel:'chrome',baseURL:info.project.use.baseURL})
  try{
    const page=await profile.newPage()
    await start(page)
    const cdp=await profile.newCDPSession(page)
    const {installabilityErrors:issues}=await cdp.send('Page.getInstallabilityErrors')
    expect(issues).toEqual([])
  } finally {await profile.close()}
})
test('standalone, offline records, files, recovery and JSON migration',async({page,context},info)=>{
  const errors=[]
  context.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/')) errors.push(r.url())})
  context.on('weberror',e=>errors.push(e.error().message))
  await start(page)
  await page.screenshot({path:info.outputPath('start.png')})
  await context.setOffline(true)
  await page.reload()
  await expect(button(page,'ออฟไลน์')).toBeVisible()
  await click(page,'เพิ่มโรงเรือนแรก')
  await save(page,{name:'โรงเรือน 1'})
  await click(page,'เพิ่มคอก')
  await save(page,{name:'คอก 1'})
  await click(page,'สมุดรายวัน')
  await click(page,'รับลูกหมู')
  const day=await field(page,'day').inputValue()
  await save(page,{tag:'A01 A02',batch:'รุ่น 01',source:'ฟาร์ม 1',amount:'2700',weight:'20'},{pen:{index:1}})
  await expect(page.getByText('เบอร์ A01',{exact:true})).toBeVisible()
  await fits(page)
  await more(page,'คลังอาหาร')
  await click(page,'เพิ่มสูตรอาหาร')
  await save(page,{name:'อาหารขุน'})
  await click(page,'รับอาหารเข้า')
  await save(page,{lot:'R01',source:'โรงงาน',kg:'100',cost:'1400',expiry:'2099-01-01'},{feed:{index:1},payment:'paid'})
  await fits(page)
  await click(page,'สมุดรายวัน')
  await click(page,'ตั้งเป้าอาหาร')
  await save(page,{targetKg:'15'})
  await click(page,'ให้อาหาร')
  await save(page,{kg:'10'},{feed:{index:1},round:'เช้า'})
  await expect(page.getByText('เหลืออีก 5 กก.')).toBeVisible()
  await click(page,'ตรวจคอก')
  await save(page,{},{water:'ปกติ',climate:'ปกติ',result:'ปกติ',appetite:'ปกติ'})
  await page.screenshot({path:info.outputPath('daily.png')})
  await fits(page)
  await click(page,'สุขภาพ')
  await click(page,'นัดวัคซีน')
  await form(page).getByText('เลือกที่แสดง',{exact:false}).click()
  await save(page,{product:'ตัวอย่าง',vet:'แผน A',due:day})
  await click(page.locator('.job'),'ให้วัคซีน')
  await save(page,{dose:'เอกสารทดสอบ',lot:'V01',expiry:'2099-01-01',release:'2099-01-01',due:day})
  await click(page,'ลงผล')
  await save(page,{note:'ไม่พบอาการ'},{result:'ปกติ'})
  await fits(page)
  await more(page,'บัญชี')
  await click(page,'รายจ่าย')
  await save(page,{amount:'250',note:'ค่าไฟเดือนนี้'},{category:'ค่าไฟ'})
  await fits(page)
  await more(page,'ข้อมูลของฉัน')
  await expect(page.getByText('พร้อมเปิดออฟไลน์')).toBeVisible()
  await fits(page)
  await page.locator('main select').selectOption({index:1})
  await page.locator('[name=file]').setInputFiles('public/icon-192.png')
  await click(page,'แนบเอกสาร')
  await expect(page.getByText('เก็บเอกสารในเครื่องแล้ว')).toBeVisible()
  const downloaded=page.waitForEvent('download')
  await click(page,'สำรองข้อมูลพร้อมไฟล์แนบ')
  const file=await downloaded
  expect(file.suggestedFilename()).toMatch(/\.pigfarm$/)
  const bytes=await readFile(await file.path())
  await page.close()
  const next=await context.newPage()
  await next.goto('/')
  await expect(next.getByText('โรงเรือน 1').first()).toBeVisible()
  await next.screenshot({path:info.outputPath('home.png')})
  await fits(next)
  await more(next,'ข้อมูลของฉัน')
  await expect(next.getByText('พร้อมเปิดออฟไลน์')).toBeVisible()
  await expect(next.getByText('icon-192.png')).toBeVisible()
  const corrupt=Buffer.from(bytes)
  corrupt[corrupt.length-1]^=1
  await choose(next,'bad.pigfarm',corrupt)
  await expect(next.getByRole('alert')).toContainText('อ่านไฟล์สำรองไม่ได้')
  await expect(next.getByText('icon-192.png')).toBeVisible()
  await choose(next,'farm.json',Buffer.from(JSON.stringify(seed())))
  await click(next,'ยืนยันแทนที่ข้อมูล')
  await expect(next.getByText(/12 ตัวที่เลี้ยง/)).toBeVisible()
  await choose(next,'good.pigfarm',bytes)
  await click(next,'ยืนยันแทนที่ข้อมูล')
  await expect(next.getByText(/2 ตัวที่เลี้ยง .* 1 ไฟล์แนบ/)).toBeVisible()
  const attachment=next.waitForEvent('download')
  await next.getByText('icon-192.png').click()
  expect(await readFile(await (await attachment).path())).toEqual(await readFile('public/icon-192.png'))
  await click(next,'ดูข้อมูลก่อนนำเข้าครั้งล่าสุด')
  await click(next,'ยืนยันแทนที่ข้อมูล')
  await expect(next.getByText(/12 ตัวที่เลี้ยง/)).toBeVisible()
  expect(errors).toEqual([])
})
test('old tab cannot silently replace newer changes',async({page,context})=>{
  await start(page)
  const second=await context.newPage()
  await start(second)
  await click(second,'เพิ่มโรงเรือนแรก')
  await click(page,'เพิ่มโรงเรือนแรก')
  await save(page,{name:'ข้อมูลล่าสุด'})
  await field(second,'name').fill('ข้อมูลเก่า')
  await click(form(second),'บันทึก')
  await expect(form(second).getByRole('alert')).toContainText('ข้อมูลในเครื่องเปลี่ยนแล้ว')
  await second.reload()
  await expect(second.getByText('ข้อมูลล่าสุด').first()).toBeVisible()
})

test('app update waits for permission and keeps device records',async({page})=>{
  try {
    await start(page)
    await click(page,'เพิ่มโรงเรือนแรก')
    await save(page,{name:'หลังอัปเดต'})
    await more(page,'ข้อมูลของฉัน')
    upgrade=true
    await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
    await expect(button(page,'อัปเดตแอปและเปิดใหม่')).toBeVisible()
    await click(page,'อัปเดตแอปและเปิดใหม่')
    await expect(page.getByText('หลังอัปเดต').first()).toBeVisible()
    await expect.poll(()=>page.evaluate(async()=> (await caches.keys()).filter(k=>k.includes(':new-')).length)).toBe(1)
  } finally {upgrade=false}
})

test('narrow device navigation stays within viewport',async({page})=>{
  await page.setViewportSize({width:320,height:640})
  await start(page)
  await fits(page)
  await click(page,'นำเข้าข้อมูลเดิม')
  await choose(page,'farm.json',Buffer.from(JSON.stringify(seed())))
  await click(page,'ยืนยันแทนที่ข้อมูล')
  await expect(page.getByText(/12 ตัวที่เลี้ยง/)).toBeVisible()
  await fits(page)
  for(const name of ['ภาพรวม','สมุดรายวัน','โรงเรือน','สุขภาพ']){
    await click(page,name)
    await fits(page)
  }
  for(const name of ['คลังอาหาร','เวชภัณฑ์','บัญชี','รายงาน']){
    await more(page,name)
    await fits(page)
  }
})
