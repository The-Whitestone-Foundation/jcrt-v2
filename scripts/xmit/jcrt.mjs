import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {Worker} from 'node:worker_threads'
import redirects from './redirects.mjs'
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
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const redir=(a,b,permanent=true)=>'[[redirects]]\nfrom = '+JSON.stringify(a)+'\nto = '+JSON.stringify(b)+'\npermanent = '+permanent+'\n'
let first='[[headers]]\non = "^/.*index[.]md$"\nname = "Content-Type"\nvalue = "text/markdown; charset=utf-8"\n'
for(const [a,b] of redirects)first+=redir('^'+esc(a)+'$',b)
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
// One thread converts the pages in about 5 s; one per core takes about 2 s on four cores.
const pages=fs.readdirSync('.',{recursive:true}).filter(file=>path.basename(file)==='index.html'&&!file.startsWith('admin/')&&!fs.existsSync(file.replace(/html$/,'md')))
const threads=Math.min(os.availableParallelism(),8)
await Promise.all(Array.from({length:threads},(_,i)=>new Promise((done,fail)=>
 new Worker(new URL('./markdown-worker.mjs',import.meta.url),{workerData:pages.filter((_,j)=>j%threads===i)})
  .on('error',fail).on('exit',code=>code?fail(new Error('Markdown thread stopped with code '+code)):done()))))
console.log(pages.length,'markdown pages')
