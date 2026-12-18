import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign,createHash} from 'node:crypto'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {authenticate,message,newer,pick,saveVerified,target} from '../server/pc-package.mjs'
import {PcOta} from '../server/pc-ota.mjs'

const win='windows-v0.7.0-beta.2', deb='debian-v0.6.1-beta.1-r4'
const digest='a'.repeat(64)
function release(tag){
  const {name,url}=target(tag)
  return {tag_name:tag,prerelease:tag.includes('beta'),assets:['','.sig'].map(end=>({
    name:name+end,browser_download_url:url+end,digest:'sha256:'+digest,state:'uploaded',size:128}))}
}

test('OTA PC separa piattaforme, revisioni, beta e release stabili',()=>{
  const list=[release(win),release(deb),release('debian-v0.6.1-beta.1-r12'),{tag_name:'v99.0.0'}]
  assert.equal(pick(list,deb,'beta').revision,12)
  assert.equal(pick(list,deb,'stable'),null)
  assert.equal(pick(list,win,'beta'),null)
  list.push(release('windows-v0.7.0'))
  assert.equal(pick(list,win,'stable').version,'0.7.0')
  assert.equal(newer('debian-v0.6.0-r99',deb),false)
  assert.equal(newer(deb,deb),false)
  for(const tag of ['windows-v0.8.0-r2','debian-v1.2.3','windows-v1.0.1/../evil','debian-v1.0.0-r0'])
    assert.equal(target(tag),null)
})

test('OTA ignora bozze, allegati senza firma, digest mancante e URL estranei',()=>{
  const candidate=release('windows-v0.7.0')
  const [file,sig]=candidate.assets
  for(const row of [{...candidate,draft:true},{...candidate,assets:[file]},
    {...candidate,assets:[{...file,digest:null},sig]},
    {...candidate,assets:[{...file,browser_download_url:'https://example.org/file'},sig]}])
    assert.equal(pick([row],win,'stable'),null)
})

test('Ed25519 lega impronta, versione e piattaforma. Blocca replay e chiavi estranee',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const tag='debian-v0.6.1-beta.1-r5'
  const signature=sign(null,message(tag,digest),privateKey).toString('base64')
  const proof={tag,sha256:digest,signature}
  assert.equal(authenticate(proof,deb,publicKey).revision,5)
  assert.throws(()=>authenticate(proof,deb))
  assert.throws(()=>authenticate(proof,win,publicKey))
  assert.throws(()=>authenticate(proof,tag,publicKey))
  assert.throws(()=>authenticate({...proof,tag:'debian-v0.6.1-r1'},deb,publicKey))
  assert.throws(()=>authenticate({...proof,sha256:'b'.repeat(64)},deb,publicKey))
})

test('Download in streaming rifiuta file alterati o già presenti',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'dea-ota-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'update.part'), hash=createHash('sha256').update('abc').digest('hex')
  await saveVerified([Buffer.from('a'),Buffer.from('bc')],hash,file)
  assert.equal(await readFile(file,'utf8'),'abc')
  await assert.rejects(saveVerified([],hash,file))
  await assert.rejects(saveVerified([Buffer.from('oops')],hash,file+'2'),/SHA-256/)
})

test('Canale persistente e installazione limitata alla versione proposta',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'dea-ota-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const ota=new PcOta(dir,win,null)
  await ota.setChannel('beta')
  assert.equal(new PcOta(dir,win,null).channel,'beta')
  await assert.rejects(ota.schedule(deb))
  await assert.rejects(ota.scheduleUpload(digest))
  await assert.rejects(ota.receive(null,{length:1}))
  const tag='windows-v0.7.1'
  t.mock.method(globalThis,'fetch',async url=>String(url).includes('api.github.com')?
    Response.json([release(tag)]):new Response('invalid'))
  await ota.refresh()
  assert.equal(ota.status().release.tag,tag)
  await assert.rejects(ota.schedule(win))
  await ota.schedule(tag)
  await assert.rejects(ota.setChannel('stable'))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(ota.job.state,'failed')
  assert.match(ota.job.error,/Firma/)
})
