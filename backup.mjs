import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync, mkdirSync, linkSync, unlinkSync, existsSync, copyFileSync, constants } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { inventory } from './src/farm.ts'
import { feedLots, subjects, validDate } from './src/operations.ts'
import { medicines } from './src/production.ts'

export function fullCopy(source,target) {
  const out=resolve(target)
  if (!out.endsWith('.sqlite')||existsSync(out)) throw Error('ระบุไฟล์ .sqlite ใหม่เท่านั้น')
  mkdirSync(dirname(out),{recursive:true})
  const temp=out+'.'+randomUUID()+'.tmp'
  const db=new DatabaseSync(source,{readOnly:true})
  try {
    db.prepare('SELECT state FROM farm WHERE id=1').get()
    db.prepare('VACUUM INTO ?').run(temp)
    const copy=new DatabaseSync(temp)
    try {
      if(copy.prepare("SELECT 1 FROM sqlite_master WHERE name='sessions'").get()) copy.exec('DELETE FROM sessions')
      if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||copy.prepare('PRAGMA foreign_key_check').get()) throw Error('ตรวจฐานสำรองไม่ผ่าน')
    } finally {copy.close()}
    copyFileSync(temp,out,constants.COPYFILE_EXCL)
  } finally {db.close();if(existsSync(temp)) unlinkSync(temp)}
}

export function snapshot(path, day, state) {
  const dir=resolve(dirname(path),'backups',basename(path))
  mkdirSync(dir,{recursive:true})
  const temp=resolve(dir,randomUUID()+'.tmp')
  const file=resolve(dir,day+'.json')
  writeFileSync(temp,state,{flag:'wx'})
  try {
    linkSync(temp,file)
  } catch(error) {
    if (error.code!=='EEXIST' || !readFileSync(file).length) throw error
  } finally { unlinkSync(temp) }
}

export function restore(source,target) {
  const state=readFileSync(source,'utf8')
  const farm=JSON.parse(state)
  for (const key of ['barns','pens','feeds','pigs','entries']) {
    const rows=farm[key]
    if (!Array.isArray(rows) || rows.some(r=>!r || typeof r.id!=='string' || !r.id) ||
        new Set(rows.map(r=>r.id)).size!==rows.length) throw Error('โครงสร้างข้อมูลไม่ถูกต้องใน '+key)
  }
  const ids=rows=>new Set(rows.map(r=>r.id))
  const barns=ids(farm.barns), pens=ids(farm.pens), pigs=ids(farm.pigs), feeds=ids(farm.feeds)
  if (farm.pens.some(p=>!barns.has(p.barn)) ||
      farm.pigs.some(p=>!pens.has(p.pen)||!p.tag||!p.batch||!['active','sold','dead'].includes(p.status)) ||
      farm.entries.some(e=>!validDate(e.day)||!e.type||(e.pen&&!pens.has(e.pen))||(e.feed&&!feeds.has(e.feed))||
        subjects(e).some(id=>!pigs.has(id)))) throw Error('ข้อมูลวันที่หรือรหัสอ้างอิงไม่ถูกต้อง')
  for (const feed of farm.feeds) {
    const units=feedLots(farm,feed.id).reduce((sum,l)=>sum+l.units,0)
    if (units!==Math.round(inventory(farm,feed.id).kg*100)) throw Error('ยอดอาหารไม่ตรงกัน')
  }
  if(medicines(farm).some(m=>m.remaining<0)) throw Error('เวชภัณฑ์ติดลบ')
  // Build a new SQLite file in the target directory. Never replace a running database.
  const out=resolve(target)
  if (!out.endsWith('.sqlite')) throw Error('ปลายทางต้องเป็นไฟล์ .sqlite ใหม่')
  mkdirSync(dirname(out),{recursive:true})
  const temp=out+'.'+randomUUID()+'.tmp'
  const db=new DatabaseSync(temp)
  try {
    try {
      db.exec('CREATE TABLE farm (id INTEGER PRIMARY KEY, state TEXT NOT NULL)')
      db.prepare('INSERT INTO farm VALUES (1, ?)').run(state)
      if (db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw Error('ตรวจฐานข้อมูลไม่ผ่าน')
    } finally { db.close() }
    linkSync(temp,out)
  } finally { unlinkSync(temp) }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv.length!==4) throw Error('node backup.mjs source.json data/new.sqlite')
  if(process.argv[2].endsWith('.sqlite')) fullCopy(process.argv[2],process.argv[3])
  else restore(process.argv[2],process.argv[3])
  console.log('ตรวจสอบและบันทึกข้อมูลแล้วที่',resolve(process.argv[3]))
}
