// Rebuild from the official Linux toolchain. No credentials enter the compiler.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {copyFileSync,createReadStream,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const out=join(root,'.lean')
const scratch=mkdtempSync(join(tmpdir(),'depth-build-'))
const run=(command,...args)=>execFileSync(command,args,{stdio:'inherit'})
async function check(path,hash){
  const digest=createHash('sha256')
  for await(const chunk of createReadStream(path)) digest.update(chunk)
  if(digest.digest('hex')!==hash) throw Error('Unexpected SHA-256 for '+path)
}
async function get(file,local,url,hash){
  const path=join(scratch,file)
  if(local) copyFileSync(local,path)
  else run('curl','-fsSL','--proto','=https','--proto-redir','=https','--retry','2','--max-time','300','-o',path,url)
  await check(path,hash)
  return path
}
try{
  const archive=await get('lean.tar.zst',process.env.LEAN_ARCHIVE,
    'https://github.com/leanprover/lean4/releases/download/v4.8.0/lean-4.8.0-linux.tar.zst',
    'c1c6b8c431e0358de4ee75be3a1ced682fb6cedcef63c153adf268d267711a20')
  run('tar','--zstd','-xf',archive,'-C',scratch)
  const lean=join(scratch,'lean-4.8.0-linux')
  mkdirSync(join(scratch,'lean'))
  mkdirSync(join(scratch,'.lean'))
  for(const file of ['Depth.lean','check.sh','build.sh'])
    copyFileSync(join(root,'lean',file),join(scratch,'lean',file))
  if(process.platform==='linux'&&process.arch==='x64'){
    execFileSync('sh',[join(scratch,'lean/build.sh')],{stdio:'inherit',env:{PATH:lean+'/bin:/usr/bin:/bin'}})
  }else{
    // ARM hosts use Docker's x86_64 emulation with a separate amd64 loader.
    const arm=process.arch==='arm64'
    if(arm)await get('libc.deb',process.env.LEAN_LIBC,
      'https://deb.debian.org/debian/pool/main/g/glibc/libc6_2.36-9+deb12u14_amd64.deb',
      'ba4f88f73dbc3ae9055f3c20f4523bfdbaf1ad13ff95e258924f77d20b4fbedf')
    const setup=arm?'dpkg-deb -x /build/libc.deb /tmp; cp -r /tmp/lib/x86_64-linux-gnu /lib/; mkdir -p /lib64; ln -s /lib/x86_64-linux-gnu/ld-linux-x86-64.so.2 /lib64/ld-linux-x86-64.so.2; ':''
    run('docker','run','--rm','--network','none','-v',scratch+':/build','-v',lean+':/lean:ro',
      'debian@sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2',
      'sh','-ec',setup+'sh /build/lean/build.sh')
  }
  const executable=join(scratch,'.lean/depth')
  await check(executable,'4a6e86c524a0d5c9d35a86a98646dee0f77bcefea32add516bcca52c8ae55168')
  mkdirSync(out,{recursive:true})
  copyFileSync(executable,join(out,'depth'))
}finally{rmSync(scratch,{recursive:true,force:true})}
