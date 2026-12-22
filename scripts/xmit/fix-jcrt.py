from pathlib import Path
import tomllib, json, re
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
f.write_text(''.join(out))
