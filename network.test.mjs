import { fork, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { request } from 'node:https'
import test from 'node:test'
import assert from 'node:assert/strict'

test('owner setup, trusted test TLS, two sessions, archive and restart',async t=>{
  const dir=mkdtempSync(resolve(tmpdir(),'farm-https-'))
  let app
  async function stop() {
    if(!app||app.exitCode!==null) return
    const exit=once(app,'exit')
    app.kill()
    await exit
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  const dy=resolve(dir,'farm.sqlite')
  const pem=resolve(dir,'local.pem'),key=resolve(dir,'local.key')
  const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe'
  const conf=resolve(dir,'test.cnf')
  writeFileSync(conf,'[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nsubjectAltName=IP:127.0.0.1\n')
  execFileSync(existsSync(gitSSL)?gitSSL:'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=127.0.0.1','-config',conf,'-sha256','-days','1','-out',pem,'-keyout',key],{stdio:'pipe',windowsHide:true})
  const ca=readFileSync(pem)
  const port=4196
  const host='https://127.0.0.1:'+port
  async function start(db) {
    app=fork('server.mjs',['--live'],{env:{...process.env,FARM_DB_PATH:db,FARM_HOST:'127.0.0.1',FARM_PORT:String(port),FARM_CERT:pem,FARM_KEY:key,FARM_BACKUP_DIR:dir}})
    const [ready]=await Promise.race([once(app,'message'),once(app,'exit')])
    assert.ok(ready?.ready)
  }
  function send(path,data,session={}) {
    return new Promise((ok,fail)=>{
      const headers={Origin:host,'Content-Type':'application/json',...session}
      const req=request(host+'/api/'+path,{ca,headers,method:data?'POST':'GET',agent:false},res=>{
        let raw=''
        res.setEncoding('utf8')
        res.on('data',d=>raw+=d)
        res.on('end',()=>ok({status:res.statusCode,body:JSON.parse(raw),cookie:res.headers['set-cookie']?.[0]}))
      })
      req.on('error',fail)
      req.end(data&&JSON.stringify(data))
    })
  }
  await start(dy)
  const login={name:'owner',password:randomUUID()}
  async function signIn(setup){
    const r=await send('login',{...login,setup})
    assert.equal(r.status,200)
    assert.match(r.cookie,/; Secure/)
    return {Cookie:r.cookie.split(';')[0],'X-Profile':r.body.id}
  }
  const owner=await signIn('yes')
  const other=await signIn('no')
  assert.ok(owner.Cookie!==other.Cookie)
  assert.equal((await send('farm',{type:'barn',name:'A',id:'b1',revision:'0'},owner)).status,200)
  assert.equal((await send('farm',{type:'barn',name:'B',id:'b2',revision:'0'},other)).status,409)
  assert.equal((await send('farm',null,other)).body.barns[0].name,'A')
  const result=await send('backup',{},owner)
  assert.equal(result.status,200)
  const archive=result.body.message.replace('สำรองฐานข้อมูลแล้วที่ ','')
  const db=new DatabaseSync(archive,{readOnly:true})
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,0)
  db.close()
  await stop()
  await start(archive)
  assert.equal((await send('farm',null,owner)).status,401)
  const next=await signIn('no')
  assert.equal((await send('farm',null,next)).body.barns[0].name,'A')
})
