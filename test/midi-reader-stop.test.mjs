import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'

const python=spawnSync('python3',['--version']).status===0
const alive=pid=>{try{process.kill(pid,0);return true}catch{return false}}

test('Fermando il lettore MIDI con SIGTERM anche amidi viene chiuso e libera la porta',
  {skip:process.platform==='win32'||!python?'Serve un sistema POSIX con python3':false,timeout:8000},async()=>{
    const dir=await mkdtemp(join(tmpdir(),'smart-dmx-midi-'))
    try{
      const pidFile=join(dir,'amidi.pid')
      // amidi finto: annota il proprio PID e resta in ascolto senza scrivere, come con i soli byte di clock.
      await writeFile(join(dir,'amidi'),'#!/bin/sh\necho $$ > "'+pidFile+'"\nexec sleep 30\n')
      await chmod(join(dir,'amidi'),0o755)
      const reader=spawn('python3',['deploy/midi-xz.py','--port','hw:1,0,0','--json'],
        {env:{...process.env,PATH:dir+':'+process.env.PATH},stdio:['ignore','pipe','pipe']})
      let pid=0
      const end=Date.now()+4000
      while(!pid&&Date.now()<end){
        pid=Number(await readFile(pidFile,'utf8').catch(()=>'0'))
        await sleep(30)
      }
      assert.ok(pid>0,'amidi avviato')
      const exited=once(reader,'exit')
      reader.kill('SIGTERM')
      await exited
      const stopEnd=Date.now()+3000
      while(alive(pid)&&Date.now()<stopEnd)await sleep(30)
      assert.equal(alive(pid),false,'amidi non deve restare orfano')
    }finally{await rm(dir,{recursive:true,force:true})}
  })
