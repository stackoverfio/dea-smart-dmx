import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { defaultPalette, emptyProject, isGenericSmoke, layer, reserveSmokeShortcut, validateConfig } from './model.mjs'
import { addBuiltInProfiles, updateLegacyCatalog } from './catalog.mjs'

function migrateCatalog(db,id) {
  const row=db.prepare('SELECT payload FROM configuration WHERE id=1').get()
  if(!row)return
  const config=JSON.parse(row.payload)
  if(addBuiltInProfiles(config,[id])){
    validateConfig(config)
    db.prepare('UPDATE configuration SET revision=revision+1, payload=? WHERE id=1').run(JSON.stringify(config))
  }
}

const migrations = [
  db=>db.exec('CREATE TABLE configuration (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, payload TEXT NOT NULL)'),
  db=>migrateCatalog(db,'beamz-mhl74-8-13'),
  db=>migrateCatalog(db,'beamz-bt410-par-151347'),
  db=>db.exec('CREATE TABLE account_password (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, hash TEXT NOT NULL)'),
  db=>migrateCatalog(db,'amazon-moving-head-9ch'),
  db=>migrateCatalog(db,'mac-mah-flat-par-7x12w-6in1'),
  db=>{
    const row=db.prepare('SELECT payload FROM configuration WHERE id=1').get()
    if(!row)return
    const config=JSON.parse(row.payload)
    if(updateLegacyCatalog(config)){
      validateConfig(config)
      db.prepare('UPDATE configuration SET revision=revision+1, payload=? WHERE id=1').run(JSON.stringify(config))
    }
  },
  db=>{
    const row=db.prepare('SELECT payload FROM configuration WHERE id=1').get()
    if(!row)return
    const config=JSON.parse(row.payload)
    const formerDefaults=new Set([
      '#38e6af,#725dff,#ff6395',
      '#38e6af,#725dff,#ff6395,#ff3030,#ff951a,#ffdf32,#6bee36,#12c8ff,#2455ff,#e143ff,#ffffff,#ffe0b0'
    ])
    let updated=false
    for(const id of Object.keys(config.projects)){
      const project=config.projects[id], color=project.base.color
      if(!formerDefaults.has(color.palette.join(','))||(color.solidIndex??0)!==0)continue
      const saved=project.showState?.base.color
      if(saved&&JSON.stringify(saved)===JSON.stringify(color))saved.palette=defaultPalette.slice()
      color.palette=defaultPalette.slice()
      updated=true
    }
    if(updated){
      validateConfig(config)
      db.prepare('UPDATE configuration SET revision=revision+1, payload=? WHERE id=1').run(JSON.stringify(config))
    }
  },
  db=>{
    const row=db.prepare('SELECT payload FROM configuration WHERE id=1').get()
    if(!row)return
    const config=JSON.parse(row.payload)
    const project=config.projects.main
    if(project?.name!=='Primo show')return
    const legacy=JSON.stringify(layer().move)
    const moves=[project.base.move,project.showState?.base.move].filter(move=>move&&JSON.stringify(move)===legacy)
    if(!moves.length)return
    for(const move of moves)move.fx='Static'
    db.prepare('UPDATE configuration SET revision=revision+1, payload=? WHERE id=1').run(JSON.stringify(config))
  },
  db=>{
    const row=db.prepare('SELECT payload FROM configuration WHERE id=1').get()
    if(!row)return
    const config=JSON.parse(row.payload)
    const smoke=config.fixtures.find(p=>p.id==='smoke'&&p.demo&&p.modes.length===1&&p.modes[0].id==='standard'&&
      isGenericSmoke(p,p.modes[0].channels)&&p.modes[0].channels[0].min===1&&p.modes[0].channels[0].max===255)
    if(smoke)smoke.demo=false
    if(reserveSmokeShortcut(config)||smoke){
      validateConfig(config)
      db.prepare('UPDATE configuration SET revision=revision+1, payload=? WHERE id=1').run(JSON.stringify(config))
    }
  },
  // Sessioni dei dispositivi: si salva solo l'hash del token, mai il token del cookie.
  db=>db.exec(`CREATE TABLE IF NOT EXISTS device_session (id TEXT PRIMARY KEY, password_hash TEXT, created INTEGER NOT NULL,
    last_seen INTEGER NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS server_setting (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
]
export function openStorage(path) {
  if(path!==':memory:') mkdirSync(dirname(path),{recursive:true})
  const db=new DatabaseSync(path,{timeout:3000})
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
  db.exec('BEGIN IMMEDIATE')
  try{
    const version=Number(db.prepare('PRAGMA user_version').get().user_version)
    if(version>migrations.length)throw new Error('Database creato con una versione più recente')
    for(let i=version;i<migrations.length;i++){
      migrations[i](db)
      db.exec('PRAGMA user_version='+(i+1))
    }
    db.exec('COMMIT')
  }catch(error){
    db.exec('ROLLBACK')
    db.close()
    throw error
  }
  const initial={version:1,active:'main',fixtures:[],projects:{main:emptyProject('Primo show')}}
  addBuiltInProfiles(initial)
  db.prepare('INSERT OR IGNORE INTO configuration VALUES(1,0,?)').run(JSON.stringify(initial))
  const read=db.prepare('SELECT revision,payload FROM configuration WHERE id=1')
  const write=db.prepare('UPDATE configuration SET revision=revision+1, payload=? WHERE id=1 AND revision=?')
  const passwordRead=db.prepare('SELECT salt,hash FROM account_password WHERE id=1')
  const passwordInsert=db.prepare('INSERT OR IGNORE INTO account_password VALUES(1,?,?)')
  const passwordUpdate=db.prepare('UPDATE account_password SET salt=?,hash=? WHERE id=1 AND hash=?')
  const passwordDelete=db.prepare('DELETE FROM account_password WHERE id=1')
  const sessionList=db.prepare('SELECT id,password_hash AS passwordHash,created,last_seen AS lastSeen,ip,agent,name FROM device_session')
  const sessionInsert=db.prepare('INSERT OR REPLACE INTO device_session VALUES(?,?,?,?,?,?,?)')
  const sessionTouch=db.prepare('UPDATE device_session SET last_seen=?, ip=? WHERE id=?')
  const sessionUpdate=db.prepare('UPDATE device_session SET name=?, password_hash=? WHERE id=?')
  const sessionDelete=db.prepare('DELETE FROM device_session WHERE id=?')
  const settingRead=db.prepare('SELECT value FROM server_setting WHERE key=?')
  const settingWrite=db.prepare('INSERT OR REPLACE INTO server_setting VALUES(?,?)')
  return {
    sessions(){return sessionList.all().map(row=>({...row}))},
    saveSession(s){sessionInsert.run(s.id,s.passwordHash,s.created,s.lastSeen,s.ip,s.agent,s.name)},
    touchSession(id,lastSeen,ip){sessionTouch.run(lastSeen,ip,id)},
    updateSession(s){sessionUpdate.run(s.name,s.passwordHash,s.id)},
    deleteSession(id){sessionDelete.run(id)},
    setting(key){return settingRead.get(key)?.value??null},
    setSetting(key,value){settingWrite.run(key,String(value))},
    password(){
      const record=passwordRead.get()
      if(!record)return null
      if(typeof record.salt!=='string' || typeof record.hash!=='string')throw new Error('Password salvata non valida')
      return {salt:record.salt,hash:record.hash}
    },
    setPassword(record,previousHash){
      const update=previousHash===null?passwordInsert.run(record.salt,record.hash):
        passwordUpdate.run(record.salt,record.hash,previousHash)
      return update.changes===1
    },
    clearPassword(){return passwordDelete.run().changes===1},
    load(){
      const row=read.get()
      if(typeof row.payload!=='string' || typeof row.revision!=='number')throw new Error('Dati SQLite non validi')
      const config=JSON.parse(row.payload)
      validateConfig(config)
      return {config,revision:row.revision}
    },
    save(config,revision){
      validateConfig(config)
      return write.run(JSON.stringify(config),revision).changes===1
    },
    close(){db.close()}
  }
}
