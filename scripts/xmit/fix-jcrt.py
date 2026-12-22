from pathlib import Path
import tomllib, json, re, shutil
p=Path(__file__).resolve().parents[2]/'_xmit/jcrt.org'
f=p/'xmit.toml'
parts=f.read_text().split('[[redirects]]')
out=[parts[0]]
for line in parts[1:]:
 rule=tomllib.loads(line)
 a=rule['from']
 if a.startswith(('^/authors/manuel-mejido-costoya/','^/authors/manuel-jesus-mejido','^/archives/02\\.2/taylor\\\\_','^/tags/([^/]+)','^/tags/$')):continue
 if a=='^/authors/([^/]+)/([^/]+)$':
  line=line.replace('^/authors/([^/]+)/([^/]+)$','^/authors/([^/]+)/([^/.]+)$')
 if a=='^/images/(.*)$':
  line=line.replace('^/images/(.*)$','^/images/((?:[^l].*|l[^o].*|lo[^g].*|log[^o].*|logo[^s].*|logos/[^s].*))$')
 out.append('[[redirects]]'+line)
out.append("""[[headers]]
on = '^/images/logos/site[.]webmanifest$'
name = "Content-Type"
value = "application/manifest+json"
""")
# /tags/ holds the one set of keyword pages. The two older addresses serve copies of the same files:
# their canonical link names /tags/, and xmit stores identical files once, so copies are not uploaded.
tags=p/'tags'
for old in ['archives/keywords','religioustheory/tags']:
 assert not (p/old).exists(),old
 shutil.copytree(tags,p/old)
# A keyword with one article has no page. Its addresses go to its entry on the letter page.
pages={d.name for d in tags.iterdir() if d.is_dir()}
letters=sorted(n for n in pages if len(n)==1 or n=='0-9')
assert len(pages)>500 and len(letters)>20,(len(pages),len(letters))
for l in letters:
 single=[n for n in re.findall(r'<li [^>]*id="([^"]+)"',(tags/l/'index.html').read_text()) if n not in pages]
 if single:
  out.append('[[redirects]]\nfrom = '+json.dumps('^/(?:tags|archives/keywords|religioustheory/tags)/('+'|'.join(single)+')/?$')+'\nto = '+json.dumps('/tags/'+l+'/#$1')+'\npermanent = false\n')
out.append('[[redirects]]\nfrom = "^/tags-sitemap[.]xml$"\nto = "/sitemaps/keywords/keywords-sitemap.xml"\npermanent = true\n')
f.write_text(''.join(out))
