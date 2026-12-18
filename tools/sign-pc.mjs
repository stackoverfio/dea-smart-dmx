import {sign,createPrivateKey,createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {writeFile} from 'node:fs/promises'
import {basename} from 'node:path'
import {authenticate,message,target} from '../server/pc-package.mjs'

const [tag,file]=process.argv.slice(2)
const t=target(tag)
if(!t||basename(file)!==t.name)throw new Error('Nome file o tag non valido')
const hash=createHash('sha256')
for await(const chunk of createReadStream(file))hash.update(chunk)
const sha256=hash.digest('hex')
const parts=[]
for await(const part of process.stdin)parts.push(part)
const key=createPrivateKey({key:Buffer.from(Buffer.concat(parts).toString().trim(),'base64'),type:'pkcs8',format:'der'})
const signature=sign(null,message(tag,sha256),key).toString('base64')
authenticate({tag,sha256,signature},t.platform+'-v0.0.0'+(t.revision?'-r1':''))
await writeFile(file+'.sig',signature+'\n')
console.log(tag,sha256)
