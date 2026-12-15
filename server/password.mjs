import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { requireThat } from './model.mjs'

const config={N:1<<15,r:8,p:3,maxmem:64*1024*1024}
let running=0

export class PasswordBusyError extends Error {
  constructor(){super('Attendi prima di riprovare')}
}

export function sameSecret(a,b) {
  return typeof a==='string' && Buffer.byteLength(a)===Buffer.byteLength(b)
    && timingSafeEqual(Buffer.from(a),Buffer.from(b))
}

export const validPassword = value => typeof value==='string' && value.length>=12 &&
  value.length<=128 && Buffer.byteLength(value)<=512

async function derive(value,salt) {
  if(running>=2)throw new PasswordBusyError()
  running++
  try{
    return await new Promise((resolve,reject)=>{
      scrypt(value,salt,32,config,(error,data)=>error?reject(error):resolve(data.toString('hex')))
    })
  }finally{running--}
}

export async function makePassword(value) {
  requireThat(validPassword(value),'Usa una password da 12 a 128 caratteri')
  const salt=randomBytes(16).toString('hex')
  return {salt,hash:await derive(value,Buffer.from(salt,'hex'))}
}

export async function matchesPassword(value,record) {
  if(!record || !validPassword(value))return false
  return sameSecret(await derive(value,Buffer.from(record.salt,'hex')),record.hash)
}
