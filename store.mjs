import { randomUUID } from 'node:crypto'
import { subjects } from './src/operations.ts'
import { snapshot } from './backup.mjs'

export function transaction(db, op) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result=op()
    db.exec('COMMIT')
    return result
  } catch(error) { db.exec('ROLLBACK'); throw error }
}

export function repository(db,path,initial) {
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS farm(id INTEGER PRIMARY KEY,state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS herd(id TEXT PRIMARY KEY,tag TEXT UNIQUE,batch TEXT,pen TEXT,data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS batch_idx ON herd(batch,pen);
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL,day TEXT,kind TEXT,pen TEXT,record TEXT NOT NULL, fingerprint TEXT);
    CREATE INDEX IF NOT EXISTS day_idx ON events(day,kind,pen);
    CREATE TABLE IF NOT EXISTS members(event TEXT REFERENCES events(id),animal TEXT REFERENCES herd(id),PRIMARY KEY(event,animal));
    CREATE INDEX IF NOT EXISTS animal_idx ON members(animal);
    CREATE TABLE IF NOT EXISTS lots(event TEXT PRIMARY KEY REFERENCES events(id),product TEXT,lot TEXT,expiry TEXT);
    CREATE INDEX IF NOT EXISTS lot_idx ON lots(product,lot);
    CREATE TABLE IF NOT EXISTS draws(event TEXT REFERENCES events(id),receipt TEXT REFERENCES lots(event),qty REAL,PRIMARY KEY(event,receipt));
    CREATE TABLE IF NOT EXISTS appointments(event TEXT PRIMARY KEY REFERENCES events(id),due TEXT,origin TEXT);
    CREATE TABLE IF NOT EXISTS payments(event TEXT PRIMARY KEY REFERENCES events(id),cents INTEGER,category TEXT,bill TEXT);
    CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,event TEXT REFERENCES events(id),name TEXT,data BLOB,author TEXT,created TEXT);
  `)
  const read=db.prepare('SELECT state FROM farm WHERE id=1')
  const save=db.prepare('INSERT OR REPLACE INTO farm VALUES(1,?)')
  const savePig=db.prepare('INSERT INTO herd VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET pen=excluded.pen,data=excluded.data')
  const add=db.prepare('INSERT INTO events(id,day,kind,pen,record,fingerprint) VALUES(?,?,?,?,?,?)')
  const member=db.prepare('INSERT INTO members VALUES(?,?)')
  const draw=db.prepare('INSERT INTO draws VALUES(?,?,?)')
  function append(e,hash=null) {
    add.run(e.id,e.day,e.type,e.pen??null,JSON.stringify(e),hash)
    for(const id of subjects(e)) member.run(e.id,id)
    if((e.feed && e.kg>0)||e.type==='medicine')
      db.prepare('INSERT INTO lots VALUES(?,?,?,?)').run(e.id,e.feed||e.product,e.lot??null,e.expiry??null)
    for(const item of e.lots||[]) draw.run(e.id,item.id,item.kg)
    if(e.medicine) draw.run(e.id,e.medicine,e.qty)
    if(e.due||e.link) db.prepare('INSERT INTO appointments VALUES(?,?,?)').run(e.id,e.due??null,e.link??null)
    if(e.cash) db.prepare('INSERT INTO payments VALUES(?,?,?,?)').run(e.id,Math.round(e.cash*100),e.category,e.invoice??null)
  }
  function persist({pigs,entries,...base},previous,hash) {
    save.run(JSON.stringify(base))
    for(const [i,p] of pigs.entries()) if(previous?.pigs[i]!==p) savePig.run(p.id,p.tag,p.batch,p.pen,JSON.stringify(p))
    for(const e of entries.slice(previous?.entries.length||0)) append(e,hash)
  }
  transaction(db,()=>{
    const old=read.get()
    const data=old?JSON.parse(old.state):initial
    if(Array.isArray(data.entries)) {
      if(old && path!==':memory:') snapshot(path,'before-v2-'+randomUUID(),old.state)
      persist({...data,farmId:randomUUID()})
    }
  })
  const load=()=>({
    ...JSON.parse(read.get().state),
    pigs:db.prepare('SELECT data FROM herd ORDER BY rowid').all().map(r=>JSON.parse(r.data)),
    entries:db.prepare('SELECT record FROM events ORDER BY seq').all().map(r=>JSON.parse(r.record))
  })
  return {load,persist}
}
