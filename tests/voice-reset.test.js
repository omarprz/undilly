import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// No network. Model the administrative CLI in a temporary directory.
test('El reinicio administrativo pide confirmación y verifica el contador antes de escribir', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'undilly-command-'))
  const usage = join(tmp, 'voice-usage.json')
  const log = join(tmp, 'actions')
  symlinkSync(process.execPath, join(tmp, 'node'))
  const jq = spawnSync('bash', ['-c', 'command -v jq'], { encoding: 'utf8' })
  assert.equal(jq.status, 0, 'Se requiere jq')
  symlinkSync(jq.stdout.trim(), join(tmp, 'jq'))
  const run = (args = [], input = '', change = '') =>
    spawnSync('/bin/bash', ['scripts/voice-reset.sh', ...args], {
      input,
      encoding: 'utf8',
      env: { PATH: tmp, TMP: tmp, CHANGE: change },
    })
  writeFileSync(usage, '{"used":1695}')
  writeFileSync(log, '')
  writeFileSync(
    join(tmp, 'fly'),
    `#!/usr/bin/env node
const fs=require('node:fs')
const args=process.argv.slice(2)
const file=process.env.TMP+'/voice-usage.json'
if(args[1]==='services'){
 fs.appendFileSync(process.env.TMP+'/actions',args[2]+' ')
 if(args[2]==='stop'&&process.env.CHANGE)fs.writeFileSync(file,'{"used":1740}')
}else if(args.includes('curl')){
 const {used}=JSON.parse(fs.readFileSync(file))
 console.log(JSON.stringify({used,limit:6000,remaining:6000-used}))
}else{
 const idx=args.indexOf('-e')
 if(idx===-1)process.exit(2)
 const child=require('node:child_process').spawnSync(process.execPath,['-e',args[idx+1].replace('/home/sprite/undilly/.data/voice-usage.json',file),args[idx+2]])
 process.exit(child.status)
}
`,
    { mode: 0o700 },
  )
  assert.equal(run(['--consultar'], 'REINICIAR\n').status, 0)
  assert.equal(run([], 'no\n').status, 0)
  assert.equal(readFileSync(log, 'utf8'), '')
  assert.equal(JSON.parse(readFileSync(usage)).used, 1695)
  assert.notEqual(run([], 'REINICIAR\n', 'changed').status, 0)
  assert.equal(JSON.parse(readFileSync(usage)).used, 1740)
  const result = run([], 'REINICIAR\n')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(log, 'utf8'), 'stop start stop start ')
  assert.equal(JSON.parse(readFileSync(usage)).used, 0)
})
