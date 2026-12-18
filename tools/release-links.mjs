import {readFile,writeFile} from 'node:fs/promises'
import {compareVersions,isPrerelease,validVersion} from '../server/version.mjs'

const start='<!-- releases:start -->', end='<!-- releases:end -->'
const platforms={pi:'Raspberry Pi 4 e 5 · 64 bit',debian:'Debian · amd64',windows:'Windows 10 e 11 · x64',macos:'macOS'}
const compare=(a,b)=>compareVersions(a.version,b.version)||a.revision-b.revision

function candidate(row){
  if(row?.draft||!Array.isArray(row?.assets))return null
  const tag=row.tag_name
  const match=/^(?:(debian|windows|macos)-)?v(\d+\.\d+\.\d+(?:-beta\.\d+)?)(?:-r([1-9]\d{0,5}))?$/.exec(tag)
  if(!match)return null
  const [,platform='pi',version,rev]=match
  if(!validVersion(version)||(platform==='debian')!==Boolean(rev))return null
  const beta=Boolean(row.prerelease)||isPrerelease(version)
  const files=row.assets.filter(a=>a.state==='uploaded'&&a.size>0).map(a=>a.name)
  const downloads=[]
  function add(name,label){
    if(files.includes(name))downloads.push({name,label})
  }
  if(platform==='pi')add('Smart-DMX-Raspberry.zip',beta?'ZIP beta':'ZIP stabile')
  if(platform==='windows')add('DEA-Smart-DMX-Windows-x64.exe','Installer .exe')
  if(platform==='debian'){
    const zip=files.find(n=>/^DEA-Debian-mini-PC-[a-zA-Z0-9._-]+\.zip$/.test(n)&&n.endsWith('-r'+rev+'.zip'))
    if(zip)add(zip,'ZIP con pacchetto .deb e guida')
    else add('dea-smart-dmx_'+version+'-'+rev+'_amd64.deb','Pacchetto .deb')
  }
  if(platform==='macos'){
    add('DEA-Smart-DMX-Mac-AppleSilicon.dmg','Apple Silicon')
    add('DEA-Smart-DMX-Mac-Intel.dmg','Intel')
    add('DEA-Smart-DMX-Mac-Universal.dmg','Universal')
  }
  if(!downloads.length)return null
  return {tag,platform,version,revision:Number(rev||0),beta,downloads}
}

export function render(releases,repo='stackoverfio/dea-smart-dmx'){
  if(!Array.isArray(releases)||!releases.length||!/^[\w.-]+\/[\w.-]+$/.test(repo))throw new Error('Dati GitHub non validi')
  const base='https://github.com/'+repo+'/releases/'
  const rows=releases.map(candidate).filter(Boolean).sort((a,b)=>compare(b,a))
  const table=['| Piattaforma | Versione e note di rilascio | Download |','| --- | --- | --- |']
  for(const [id,title] of Object.entries(platforms)){
    const stable=rows.find(r=>r.platform===id&&!r.beta)
    const beta=rows.find(r=>r.platform===id&&r.beta)
    const shown=[stable,beta&&(!stable||compare(beta,stable)>0)?beta:null].filter(Boolean)
    const versions=[],links=[]
    for(const item of shown){
      const channel=item.beta?(isPrerelease(item.version)?'':' beta'):' stabile'
      const label=item.version+channel+(item.revision?' · rev. '+item.revision:'')
      versions.push('['+label+']('+base+'tag/'+item.tag+')')
      for(const file of item.downloads){
        const suffix=shown.length>1&&id!=='pi'?(item.beta?' beta':' stabile'):''
        links.push('['+file.label+suffix+']('+base+'download/'+item.tag+'/'+file.name+')')
      }
    }
    table.push('| '+title+' | '+(versions.join(' · ')||'Coming soon')+' | '+(links.join(' · ')||'—')+' |')
  }
  return table.join('\n')
}

export function update(readme,table){
  const first=readme.indexOf(start), last=readme.indexOf(end)
  if(first<0||last<=first||first!==readme.lastIndexOf(start)||last!==readme.lastIndexOf(end))
    throw new Error('Delimitatori README mancanti, invertiti o duplicati')
  const newline=readme.includes('\r\n')?'\r\n':'\n'
  return readme.slice(0,first+start.length)+newline+table.replaceAll('\n',newline)+newline+readme.slice(last)
}

if(import.meta.main){
  let raw=''
  process.stdin.setEncoding('utf8')
  for await(const part of process.stdin)raw+=part
  const table=render(JSON.parse(raw.replace(/^\uFEFF/,'')).flat(),process.env.GITHUB_REPOSITORY)
  const original=await readFile('README.md','utf8')
  const result=update(original,table)
  if(result!==original)await writeFile('README.md',result)
}
