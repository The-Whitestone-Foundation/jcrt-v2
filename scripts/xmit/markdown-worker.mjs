// One of the threads jcrt.mjs starts. It writes the Markdown twin of each page it was given.
import fs from 'node:fs'
import {workerData} from 'node:worker_threads'
import toMarkdown from './markdown.mjs'
for(const file of workerData)fs.writeFileSync(file.replace(/html$/,'md'),toMarkdown(fs.readFileSync(file,'utf8')))
