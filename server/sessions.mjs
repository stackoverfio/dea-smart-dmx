import { createHash, randomBytes } from 'node:crypto'

export const SESSION_DAYS=[1,3,7,14,30]
export const DEFAULT_SESSION_DAYS=7
const DAY=86400000
// Il lastSeen in memoria è sempre aggiornato; su SD si scrive al massimo una volta al minuto per sessione.
const PERSIST_EVERY=60000
export const MAX_SESSIONS=128

export const hashToken=token=>createHash('sha256').update(String(token)).digest('base64url')
export const publicId=id=>id.slice(0,16)
export const cleanIp=ip=>String(ip??'').replace(/^::ffff:/,'').slice(0,64)

// Solo un'etichetta leggibile: lo user agent completo non viene salvato.
export function deviceLabel(agent='') {
  const ua=String(agent)
  const device=/iPad/.test(ua)?'iPad':/iPhone/.test(ua)?'iPhone':/Android/.test(ua)?'Android':
    /Macintosh/.test(ua)?(/Mobile\//.test(ua)?'iPad':'Mac'):/Windows/.test(ua)?'Windows':/Linux/.test(ua)?'Linux':'Dispositivo'
  const browser=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/(Chrome|CriOS)\//.test(ua)?'Chrome':
    /Safari\//.test(ua)?'Safari':''
  return browser?device+' · '+browser:device
}

export class SessionStore {
  constructor(storage) {
    this.storage=storage
    this.items=new Map(storage.sessions().map(row=>[row.id,{...row,persistedSeen:row.lastSeen}]))
    const days=Number(storage.setting('sessionDays'))
    this.days=SESSION_DAYS.includes(days)?days:DEFAULT_SESSION_DAYS
  }
  get ttl(){return this.days*DAY}
  setDays(days) {
    if(!SESSION_DAYS.includes(days))throw new Error('Durata delle sessioni non valida')
    this.days=days
    this.storage.setSetting('sessionDays',days)
  }
  create({passwordHash,ip,agent},now=Date.now()) {
    const token=randomBytes(32).toString('base64url')
    const session={id:hashToken(token),passwordHash,created:now,lastSeen:now,ip:cleanIp(ip),agent:deviceLabel(agent),name:'',
      persistedSeen:now}
    this.items.set(session.id,session)
    this.storage.saveSession(session)
    return {token,session}
  }
  find(token){return token?this.items.get(hashToken(token))??null:null}
  get(id){return this.items.get(id)??null}
  byPublicId(id){return [...this.items.values()].find(s=>publicId(s.id)===id)??null}
  get size(){return this.items.size}
  expired(session,now,connected){return !connected&&now-session.lastSeen>this.ttl}
  touch(session,now=Date.now(),ip=undefined) {
    session.lastSeen=Math.max(session.lastSeen,now)
    if(ip)session.ip=cleanIp(ip)
    if(now-session.persistedSeen>=PERSIST_EVERY)this.persist(session)
  }
  persist(session) {
    if(!this.items.has(session.id))return
    this.storage.touchSession(session.id,session.lastSeen,session.ip)
    session.persistedSeen=session.lastSeen
  }
  update(session){this.storage.updateSession(session)}
  remove(id) {
    this.items.delete(id)
    this.storage.deleteSession(id)
  }
  oldest(){return [...this.items.values()].sort((a,b)=>a.lastSeen-b.lastSeen)[0]??null}
  flush(){for(const session of this.items.values())if(session.lastSeen>session.persistedSeen)this.persist(session)}
}
