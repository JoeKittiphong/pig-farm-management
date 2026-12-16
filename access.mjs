import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { transaction } from './store.mjs'

const roles={
  worker:['check','log','issue','weight','symptom','pig-note','handover','complete','waste'],
  vet:['plan','vaccine','treat','symptom','follow','cancel','pig-note','weight','discard','handover','complete'],
  accountant:['income','expense','settle','reverse','payment'],
}
export function allowed(user,a) {
  if(user.role==='owner') return true
  if(!roles[user.role]?.includes(a.type)) return false
  return user.role==='accountant'||!(a.amount||a.cost||a.cash)
}
export function project(farm,user) {
  const revision=farm.entries.length
  if(user.role==='owner') return {...farm,revision}
  if(user.role==='accountant'){
    const entries=farm.entries.filter(e=>e.cash||e.type==='receive'||e.bill).map(e=>{
      const {members,pig,dose,vet,release,product,...rest}=e
      return {...rest,note:['expense','income','reverse','payment','settle'].includes(e.type)?e.note:''}
    })
    return {...farm,revision,entries,pigs:farm.pigs.map(p=>({batch:p.batch}))}
  }
  const entries=[]
  for(const e of farm.entries) {
    if(['expense','income','settle','payment','reverse','correction','close'].includes(e.type)) continue
    if(e.type==='log' && ['บุคคลและรถเข้าออก','บุคลากรและการฝึกอบรม'].includes(e.category)) continue
    const {cash,cost,bill,ref,source,medCost,price,...safe}=e
    if(['register','sold','receive','medicine','adjust','groupSale'].includes(e.type)) safe.note=''
    if(e.type==='check') safe.source=source
    if(['medicine','discard','vaccine','treat'].includes(e.type)&&user.role==='worker') continue
    entries.push(safe)
  }
  return {...farm,entries,revision}
}
const sha=value=>createHash('sha256').update(value).digest('hex')
const derive=(password,salt)=>scryptSync(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
function credentials(password) {
  if(typeof password!=='string'||password.trim().length<12||password.length>128) throw Error('รหัสผ่านต้องมี 12–128 ตัวอักษร')
  const salt=randomBytes(16).toString('hex')
  return [salt,derive(password,salt).toString('hex')]
}

export function access(db,secure) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,role TEXT,active INTEGER,salt TEXT,secret TEXT);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user TEXT REFERENCES users(id),expires INTEGER);
    CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY,actor TEXT,action TEXT,target TEXT,at TEXT);
  `)
  const audit=(actor,action,target)=>db.prepare('INSERT INTO audit(actor,action,target,at) VALUES(?,?,?,?)').run(actor,action,target,new Date().toISOString())
  const setup=()=>!db.prepare('SELECT 1 FROM users LIMIT 1').get()
  const token=req=>sha(req.headers.cookie?.match(/(?:^|;\s*)farm_session=([a-f0-9]{64})/)?.[1]||'')
  const current=req=>db.prepare('SELECT id,name,role FROM users JOIN sessions ON users.id=sessions.user WHERE token=? AND active=1 AND expires>?').get(token(req),Date.now())
  const attempts=new Map()
  function create(name,password,role) {
    if(!/^[\p{L}\p{M}\p{N} ._-]{2,60}$/u.test(name)) throw Error('ชื่อผู้ใช้ต้องยาว 2–60 ตัวอักษร')
    if(db.prepare('SELECT id FROM users WHERE name=?').get(name)) throw Error('มีชื่อนี้แล้ว')
    const id=randomUUID()
    db.prepare('INSERT INTO users VALUES(?,?,?,1,?,?)').run(id,name,role,...credentials(password))
    return id
  }
  function cookie(res,value,age) {
    res.setHeader('Set-Cookie','farm_session='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(secure?'; Secure':''))
  }
  function login(req,res,a,local) {
    const ip=req.socket.remoteAddress
    const now=Date.now()
    const recent=(attempts.get(ip)||[]).filter(t=>now-t<60000)
    if(recent.length>=8) throw Error('ลองเข้าสู่ระบบอีกครั้งใน 1 นาที')
    attempts.set(ip,[...recent,now])
    const name=a.name?.trim()||''
    if(a.setup==='yes') {
      if(!local||!setup()) throw Error('ตั้งบัญชีแรกได้บนเครื่องแม่ข่ายครั้งเดียว')
      transaction(db,()=>{create(name,a.password,'owner');audit(name,'setup',name)})
    }
    const account=db.prepare('SELECT * FROM users WHERE name=? AND active=1').get(name)
    if(typeof a.password!=='string'||a.password.length>128) throw Error('ตรวจสอบรหัสผ่าน')
    const key=derive(a.password,account?.salt||'invalid')
    if(!account||!timingSafeEqual(key,Buffer.from(account.secret,'hex'))) throw Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
    const value=randomBytes(32).toString('hex')
    db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now,token(req))
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(value),account.id,now+12*3600000)
    audit(account.name,'login',account.name)
    attempts.delete(ip)
    cookie(res,value,43200)
    return {id:account.id,name:account.name,role:account.role}
  }
  function logout(req,res) {
    db.prepare('DELETE FROM sessions WHERE token=?').run(token(req))
    cookie(res,'',0)
  }
  function admin(user,a) {
    if(a) transaction(db,()=>{
      const target=db.prepare('SELECT * FROM users WHERE id=?').get(a.id||'')
      if(a.op==='create') {
        if(!Object.hasOwn(roles,a.role)) throw Error('เลือกสิทธิ์')
        create(a.name.trim(),a.password,a.role)
      } else if(target && target.role!=='owner' && a.op==='toggle') {
        db.prepare('UPDATE users SET active=1-active WHERE id=?').run(target.id)
        db.prepare('DELETE FROM sessions WHERE user=?').run(target.id)
      } else if(target && a.op==='reset') {
        if(target.role==='owner' && !timingSafeEqual(derive(a.old||'',target.salt),Buffer.from(target.secret,'hex'))) throw Error('รหัสผ่านเดิมไม่ถูกต้อง')
        db.prepare('UPDATE users SET salt=?,secret=? WHERE id=?').run(...credentials(a.password),target.id)
        db.prepare('DELETE FROM sessions WHERE user=?').run(target.id)
      } else throw Error('ตรวจสอบบัญชี')
      audit(user.name,a.op,a.op==='create'?a.name:target.name)
    })
    return {
      users:db.prepare('SELECT id,name,role,active FROM users ORDER BY rowid').all(),
      logs:db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT 100').all(),
      docs:db.prepare('SELECT id,event,name,created,author FROM documents ORDER BY rowid DESC').all()
    }
  }
  return {current,login,logout,setup,admin,audit}
}
