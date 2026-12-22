import fs from 'node:fs'
import path from 'node:path'
import markdown from '../../netlify/edge-functions/markdown-for-agents.js'
import {renderPrimoListRecordsResponse} from '../lib/oai-pmh.mjs'
const dir=path.join(import.meta.dirname,'../../_xmit/jcrt.org')
process.chdir(dir)
const index=JSON.parse(fs.readFileSync('sitemaps/oai-records.json','utf8'))
fs.mkdirSync('sitemap',{recursive:true})
fs.writeFileSync('sitemap/oai_dc.xml',renderPrimoListRecordsResponse({records:index.records}))
console.log('Primo',index.records.length)
const conf='xmit.toml'
let toml=fs.readFileSync(conf,'utf8')
toml=toml.replaceAll('^/religioustheory/([^/]+)/([^/]+)/([^/]+)','^/religioustheory/([0-9]{4})/([0-9]{1,2})/([0-9]{1,2})').replaceAll('^/religioustheory/([^/]+)/([^/]+)','^/religioustheory/([0-9]{4})/([0-9]{1,2})')
const map=new Map()
for (const file of ['archive-legacy-redirects','asset-canonical-redirects']) {
 const code=fs.readFileSync(path.join(import.meta.dirname,'../../netlify/edge-functions',file+'.js'),'utf8')
 for(const m of code.matchAll(/\[("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")\]/g)){
  let a=JSON.parse(m[1]),b=JSON.parse(m[2])
  if(a===b)continue
  if(b.startsWith('/citations/'))b='https://files.jcrt.org'+b
  map.set(a,b)
 }
}
map.set('/Copyright/','/copyright/')
map.set('/metadata-sitemap.xml','/sitemap.xml')
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const redir=(a,b,permanent=true)=>'[[redirects]]\nfrom = '+JSON.stringify(a)+'\nto = '+JSON.stringify(b)+'\npermanent = '+permanent+'\n'
let first='[[headers]]\non = "^/.*index[.]md$"\nname = "Content-Type"\nvalue = "text/markdown; charset=utf-8"\n'
for(const [a,b] of map)first+=redir('^'+esc(a)+'$',b)
first+=redir('^/oai/?$','/sitemaps/oai_dc.xml',false)
const parts=toml.split('[[redirects]]')
toml=parts.shift()+first+parts.map(s=>'[[redirects]]'+s).join('')+redir('^/archives/([^/]+)/([^/]+)[.](shtml|html)$','/archives/$1/$2/')
fs.writeFileSync(conf,toml)
const version=fs.readFileSync('index.html','utf8').match(/pagefind\/v\/([0-9.]+)\//)[1]
const temp='versioned-search'
fs.cpSync('pagefind',temp,{recursive:true})
fs.mkdirSync('pagefind/v',{recursive:true})
fs.renameSync(temp,'pagefind/v/'+version)
console.log('Pagefind',version)
let n=0
for(const file of fs.readdirSync('.',{recursive:true})){
 if(path.basename(file)!=='index.html'||file.startsWith('admin/'))continue
 const out=file.replace(/html$/,'md')
 if(fs.existsSync(out))continue
 const res=await markdown(new Request('https://jcrt.org/'+out),{rewrite:async()=>new Response(fs.readFileSync(file),{headers:{'content-type':'text/html'}})})
 fs.writeFileSync(out,await res.text())
 n++
}
console.log(n,'markdown pages')
