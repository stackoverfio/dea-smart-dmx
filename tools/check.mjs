import { readdir, readFile, access } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
async function checkFolder(folder) {
  let count=0
  for(const entry of await readdir(folder,{withFileTypes:true})){
    const file=resolve(folder,entry.name)
    if(entry.isDirectory())count+=await checkFolder(file)
    if(entry.isFile()&&['.mjs','.js'].includes(extname(file))){
      const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'})
      if(result.status!==0) throw new Error('JavaScript non valido: '+file)
      const source=await readFile(file,'utf8')
      for(const match of source.matchAll(/from ['"](\.[^'"]+)['"]/g)) await access(new URL(match[1],pathToFileURL(file)))
      count++
    }
  }
  return count
}
let count=0
for(const folder of ['server','public','test','tools','e2e'])count+=await checkFolder(folder)
const manifest=JSON.parse(await readFile('public/manifest.webmanifest','utf8'))
for(const item of manifest.icons)await access('public'+item.src)
const sw=await readFile('public/sw.js','utf8')
for(const match of sw.matchAll(/'\/(.*?)'/g))await access('public/'+(match[1]||'index.html'))
console.log(count+' script verificati, manifest e asset PWA presenti')
