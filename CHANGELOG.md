# Changelog

All notable changes to jcrt-v2 (jcrt.org). One version per commit; versions
increment by one per commit from 00.00.00 at the initial commit (two-digit
fields, carry at 100).

Generated and kept current by `npm run changelog` — do not renumber by hand.
Hand-written notes added under an entry are preserved; the generator only ever
appends entries for commits that are not yet listed.

## Unreleased — 2026-09-23 (working tree; fold these notes under the entry the next commit generates)
build: stop the Standard.site publishing loop; scripts/ 24 → 14 files; workflows 4 → 3
- Fixed: `publish-standard-site.yml` re-created every `site.standard.document` record on every
  content push (new record keys, ~1,666-file bot commits, a second full Netlify deploy per push,
  the PDS hourly write limit hit every run, 160+ "Rate Limit Exceeded" per run). Root cause:
  the staging step regenerated `.sequoia/content` without an `atUri:` line and sequoia-cli
  treats "hash changed, no atUri" as *create*. `scripts/sequoia.mjs stage` now emits the
  existing URI from `_data/standardSiteRecords.yaml` byte-for-byte as the CLI would
  (`scripts/sequoia.test.mjs` pins the format). Dry-run: 1,811 up to date, 11 never-published
  creates, 5 one-time updates, 0 re-creates. Descriptions containing `---` are escaped so the
  CLI's front-matter-end search can no longer land mid-string.
- Fixed: the bot commit no longer rewrites `atproto:` into 1,842 content files (nothing reads
  it; the CMS still declares the field so Decap keeps the line). Only the records map and
  `.sequoia-state.json` are committed; state-only commits carry `[skip netlify]`.
- Changed: `publish-standard-site.yml` runs on `main` only, checks out `ref: main` (a queued
  run must see the previous run's commit), puts the publication record on manual dispatch
  only, drops the never-fired quarterly schedule, the second `standard:check` and
  `standard:audit`, pushes with rebase-and-retry, uploads the state as an artifact on
  failure, 10-minute timeout. `sequoia-cli` pinned to 0.5.7 via `npx`.
- Changed: `sequoia.json` `bluesky.enabled: false`; `publish-social` is the only Bluesky poster.
- Added: `npm run sequoia:prune` (read-only listing) / `node scripts/sequoia.mjs prune --max N`
  to delete orphaned document records on the PDS, budget-aware. Dry-run found 76,239 records
  vs 1,816 live: 74,423 orphans. Run by hand, ≤ 8 × 4,000 per day, never during a publish run;
  do not run `sequoia:sync` until it is done.
- Removed: `indexnow.yml` (rebuilt the whole site on every push to read three sitemaps, and
  pinged before Netlify had deployed). Replaced by `plugins/indexnow`, a Netlify `onSuccess`
  plugin that submits only URLs new since the last deploy (watermark via `utils.cache`).
- Consolidated `scripts/`: `sequoia.mjs` {stage|publication|records|audit|prune} replaces five
  files; `check.mjs` {standard|cms|sitemaps|oai [--xsd]|bibliography} replaces five;
  `css.mjs` {purge|optimize} replaces `optimize-css.mjs` + the purgecss CLI step (PurgeCSS JS
  API, one process); pagefind moved into `build.mjs` (`_config/run-pagefind.js` deleted);
  `cloudflare-purge.mjs` folded into its plugin (unused purge-by-URL dropped);
  `check-zotero-import-shape.mjs` (no callers) deleted; `lib/paths.mjs` gained `sitemapLocs`.
  `check.mjs standard` no longer greps another script's source text. Every npm script name
  kept; `oai:validate` is `check.mjs oai --xsd`; `build.mjs --only` removed.
- Build: PurgeCSS skips the ~4,900 template-generated taxonomy term pages (one sample of each
  kept); purged CSS byte-identical, ~2.4 s off the local wall clock (22.8 s → 20.4 s).
  `.npm-cache` dropped from `netlify-plugin-cache` and `NPM_CONFIG_CACHE` removed (duplicated
  Netlify's own cache). `_data/tagIndex.js` logs its cache summary in build mode.
- Verified locally: 19 tests pass; `_site` byte-identical to the pre-change build except
  `admin/config.yml` (comment); every validator's stdout unchanged; `--serial` still works.

Round 2 (same day), after the first pass was committed as 8757b76d2:
- Fixed (deploy 2ec8ecb failed): Netlify treats every named export of a build plugin as a
  lifecycle event; `plugins/cloudflare-purge` exported `purgeEverything` and
  `plugins/indexnow` exported `submitIndexNow`. Both now export only `onSuccess`.
- Removed `scripts/build.mjs`. `build:netlify` is `npm test && nanoids:check && check.mjs pre
  && eleventy`; css purge/minify ∥ pagefind ∥ {sitemaps, oai, bibliography} run inside
  `eleventy.after` (production builds only) and a failing check fails the Eleventy process.
  Checks throw `CheckFailed` instead of setting an exit code. `--serial` is gone. The
  Google-verification-file park/restore around Pagefind is gone too: Pagefind never indexed
  it (no `[data-pagefind-body]`).
- Removed `scripts/generate-local-sitemaps.mjs` and the five generated files under
  `public/sitemaps/` (doaj-archives.xml, oai_dc.xml, oai-records.json, citations/*). They
  are built now: `_data/oaiFeeds.js` + `content/sitemaps/oai-feeds.11ty.js`, byte-identical
  to the last committed copies. `_data/sitemapIndex.js` keeps oai_dc/doaj out of the root
  index and lists the citation sitemaps without stat-ing files.
- Removed XSD validation (`--xsd`, xmllint path, `scripts/schemas/oai/`); `oai:validate` is
  the protocol check. Removed `sequoia.mjs audit` and `standard:audit`, `lib/nanoid.mjs`
  (inlined), `scripts/orcid-lookup.mjs` (paused; in history at 8757b76d2).
- Added, for the Lighthouse PWA audits: `<meta name="theme-color">`, a 512×512 PNG manifest
  icon (`public/images/logos/icon-512.png`, plus `start_url`/`scope`), and a no-cache service
  worker (`public/sw.js`, registered from `base.njk`, served with `max-age=0`).
- Result: `scripts/` 14 → 11 top-level files (build, check, css, sequoia, generate-nanoids,
  update-changelog, publish-social + 5 tests), `lib/` 8 → 7, no `schemas/`. Build 19.1 s local.

Round 3 (same day): under the 60-second Netlify build minute.
- Pagefind indexes only the pages that belong in search: a `--glob` built from the output
  directory (`pagefindGlob()` in `eleventy.config.js`) leaves out the ~4,900 taxonomy term
  pages (lists of articles the index already holds). 7.0–8.4 s → 4.1 s locally; fragments
  7,155 → 2,474.
- `publish-social.mjs --test` moved from `npm test` (and so from every Netlify build) to
  `publish-social.yml`, before the publish step. `build:netlify` calls its four commands
  directly instead of through `npm run`.
- Removed `netlify-plugin-cache` (netlify.toml + devDependency): the `.cache` round-trip cost
  about what rebuilding the tag index costs.
- Removed `plugins/cloudflare-purge` and `npm run cf:purge`: the UI-installed
  `netlify-purge-cloudflare-on-deploy` plugin already purges after every production deploy,
  so the two purged twice. UI plugins cannot be removed from the repo, so the in-repo copy
  went. Manual purge: Cloudflare dashboard → Caching → Purge Everything.
- Lighthouse plugin removed in the Netlify UI (11 s per deploy); Forms detection confirmed off.
- Measured on the 13:15 deploy: build command 28.2 s, deploy 10.6 s (650 files), "Netlify Build
  completed in 42.3s", 54.1 s end to end. One billed minute per deploy, down from two.

## [00.05.32] — 2027-01-02
chore: record published links for later.place [skip ci]
- Notes: chore: record published links for later.place [skip ci].

## [00.05.31] — 2027-01-01
chore: record published links for later.place [skip ci]
- Notes: chore: record published links for later.place [skip ci].

## [00.05.30] — 2027-01-01
chore: record published links for later.place [skip ci]
- Notes: chore: record published links for later.place [skip ci].

## [00.05.29] — 2026-12-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.05.28] — 2026-12-30
edit: JCRT 25.3 Smith final article details and byline
- Notes: edit: JCRT 25.3 Smith final article details and byline.

## [00.05.27] — 2026-12-29
adding neatstats
- Notes: adding neatstats.

## [00.05.26] — 2026-12-29
Update 2026-12-29-audience-and-algorithms.md
- Notes: Update 2026-12-29-audience-and-algorithms.md.

## [00.05.25] — 2026-12-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.05.24] — 2026-12-29
publish press release
- Notes: publish press release.

## [00.05.23] — 2026-12-29
fix: firehose feed absolute links, empty entries, unique id, autodiscovery
- Notes: fix: firehose feed absolute links, empty entries, unique id, autodiscovery.

## [00.05.22] — 2026-12-24
fix headers
- Notes: fix headers.

## [00.05.21] — 2026-12-23
build: add conference submission form and thank-you page
- Notes: build: add conference submission form and thank-you page.

## [00.05.20] — 2026-12-23
ci: read the Cloudflare zone ID from secrets
- Notes: ci: read the Cloudflare zone ID from secrets.

## [00.05.19] — 2026-12-22
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.05.18] — 2026-12-22
edit: JCRT 25.3 final titles and abstracts
- Notes: edit: JCRT 25.3 final titles and abstracts.

## [00.05.17] — 2026-12-22
remove live-site check, clear Cloudflare cache
- Notes: remove live-site check, clear Cloudflare cache.

## [00.05.16] — 2026-12-22
adding indexnow
- Notes: adding indexnow.

## [00.05.15] — 2026-12-22
memoizing tags pages
- Notes: memoizing tags pages.

## [00.05.14] — 2026-12-22
Update package.sh
- Notes: Update package.sh.

## [00.05.13] — 2026-12-22
optmize xmit build
- Notes: optmize xmit build.

## [00.05.12] — 2026-12-22
updating the XMIT_KEY
- Notes: updating the XMIT_KEY.

## [00.05.11] — 2026-12-22
Update privacy-policy.md
- Notes: Update privacy-policy.md.

## [00.05.10] — 2026-12-22
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.05.09] — 2026-12-21
dashboard v2
- Notes: dashboard v2.

## [00.05.08] — 2026-12-18
Record JCRT social links for later.place beginning in 2027
- Notes: Record JCRT social links for later.place beginning in 2027.

## [00.05.07] — 2026-12-17
post: announce JCRT 25.3 Durante on JCRT Bluesky and Mastodon
- Notes: post: announce JCRT 25.3 Durante on JCRT Bluesky and Mastodon.

## [00.05.06] — 2026-12-17
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.05.05] — 2026-12-17
ci: 2026-12-17-changelog
- Notes: ci: 2026-12-17-changelog.

## [00.05.04] — 2026-12-14
Update editors.md
- Notes: Update editors.md.

## [00.05.03] — 2026-12-14
Merge remote-tracking branch 'origin/main'
- Notes: Merge remote-tracking branch 'origin/main'.

## [00.05.02] — 2026-12-14
add new editors
- Notes: add new editors.

## [00.05.01] — 2026-12-14
add new editors
- Notes: add new editors.

## [00.05.00] — 2026-12-14
Add Kevin D Hujing as associate editor
- Notes: Add Kevin D Hujing as associate editor.

## [00.04.99] — 2026-12-13
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.98] — 2026-12-13
adding bios
- Notes: adding bios.

## [00.04.97] — 2026-12-13
Limit the page h-entry to post and article layouts
- Notes: Limit the page h-entry to post and article layouts.

## [00.04.96] — 2026-12-13
microformats: representative h-cards for JCRT (home) and authors; h-entry fixes
- Notes: microformats: representative h-cards for JCRT (home) and authors; h-entry fixes.

## [00.04.95] — 2026-12-11
repo organizing
- Notes: repo organizing.

## [00.04.94] — 2026-12-10
post: unique Mastodon text for JCRT 25.3 article posts
- Notes: post: unique Mastodon text for JCRT 25.3 article posts.

## [00.04.93] — 2026-12-10
post: announce JCRT 25.3 tonight
- Notes: post: announce JCRT 25.3 tonight.

## [00.04.92] — 2026-12-10
new posts
- Notes: new posts.

## [00.04.91] — 2026-12-10
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.90] — 2026-12-10
profile updates
- Notes: profile updates.

## [00.04.89] — 2026-12-10
:rocket: 25.3
- Notes: :rocket: 25.3.

## [00.04.88] — 2026-12-10
preparing 25.3
- Notes: preparing 25.3.

## [00.04.87] — 2026-12-09
revisions
- Notes: revisions.

## [00.04.86] — 2026-12-08
Enable JCRT manuscript revisions form
- Notes: Enable JCRT manuscript revisions form.

## [00.04.85] — 2026-12-08
updated forms
- Notes: updated forms.

## [00.04.84] — 2026-12-07
updating meta
- Notes: updating meta.

## [00.04.83] — 2026-11-27
Update netlify.toml
- Notes: Update netlify.toml.

## [00.04.82] — 2026-11-21
Create jcrt-aar-sbl-flyer.pdf
- Notes: Create jcrt-aar-sbl-flyer.pdf.

## [00.04.81] — 2026-11-13
removing XSLT
- Notes: removing XSLT.

## [00.04.80] — 2026-11-13
updating theme
- Notes: updating theme.

## [00.04.79] — 2026-10-31
patch
- Notes: patch.

## [00.04.78] — 2026-10-31
Update publish-social.mjs
- Notes: Update publish-social.mjs.

## [00.04.77] — 2026-10-29
Add thank-you pages for JCRT forms
- Notes: Add thank-you pages for JCRT forms.

## [00.04.76] — 2026-10-08
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.75] — 2026-10-08
Update david-roome.md
- Notes: Update david-roome.md.

## [00.04.74] — 2026-10-08
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.73] — 2026-10-08
Create david-roome.md
- Notes: Create david-roome.md.

## [00.04.72] — 2026-10-07
updating submission guidelines
- Notes: updating submission guidelines.

## [00.04.71] — 2026-10-06
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.70] — 2026-10-05
editors
- Notes: editors.

## [00.04.69] — 2026-10-02
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.68] — 2026-10-02
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.04.67] — 2026-10-01
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.04.66] — 2026-09-29
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.65] — 2026-09-29
update links
- Notes: update links.

## [00.04.64] — 2026-09-29
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.63] — 2026-09-28
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.04.62] — 2026-09-28
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.04.61] — 2026-09-29
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.60] — 2026-09-28
Update adam-dj-brett.md
- Notes: Update adam-dj-brett.md.

## [00.04.59] — 2026-09-28
Update theorizing-the-human-sciences-in-the-age-of-absolute-disruption.md
- Notes: Update theorizing-the-human-sciences-in-the-age-of-absolute-disruption.md.

## [00.04.58] — 2026-09-29
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.57] — 2026-09-28
new post
- Notes: new post.

## [00.04.56] — 2026-09-28
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.55] — 2026-09-28
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.04.54] — 2026-09-28
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.04.53] — 2026-09-27
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.52] — 2026-09-27
Update genealogy-enchantment-and-the-war-for-the-mind.md
- Notes: Update genealogy-enchantment-and-the-war-for-the-mind.md.

## [00.04.51] — 2026-09-24
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.50] — 2026-09-23
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.04.49] — 2026-09-23
Update config.yml
- Notes: Update config.yml.

## [00.04.48] — 2026-09-24
chore: sync Standard.site ATProto records [skip netlify]
- Notes: chore: sync Standard.site ATProto records [skip netlify].

## [00.04.47] — 2026-09-23
fix date
- Notes: fix date.

## [00.04.46] — 2026-09-23
adding schedule
- Notes: adding schedule.

## [00.04.45] — 2026-09-23
log updates
- Notes: log updates.

## [00.04.44] — 2026-09-23
trying to reduce build time to under 60 seconds
- Notes: trying to reduce build time to under 60 seconds.

## [00.04.43] — 2026-09-23
notes
- Notes: notes.

## [00.04.42] — 2026-09-23
fixing cloudflare deploy
- Notes: fixing cloudflare deploy.

## [00.04.41] — 2026-09-23
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.40] — 2026-09-23
site optimization
- Notes: site optimization.

## [00.04.39] — 2026-09-23
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.04.38] — 2026-09-23
Update carl-raschke.md
- Notes: Update carl-raschke.md.

## [00.04.37] — 2026-09-23
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.36] — 2026-09-23
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.04.35] — 2026-09-23
new post
- Notes: new post.

## [00.04.34] — 2026-09-23
new post
- Notes: new post.

## [00.04.33] — 2026-09-22
seo, zotero, bag-info update
- Notes: seo, zotero, bag-info update.

## [00.04.32] — 2026-09-21
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.31] — 2026-09-21
adjusting page numbers
- Notes: adjusting page numbers.

## [00.04.30] — 2026-09-21
bibliography check
- Notes: bibliography check.

## [00.04.29] — 2026-09-11
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.28] — 2026-09-11
regularizing names
- Notes: regularizing names.

## [00.04.27] — 2026-09-09
fix: serve the IndexNow key file as a bare key, and stop dropping rejected URLs
- Notes: fix: serve the IndexNow key file as a bare key, and stop dropping rejected URLs.

## [00.04.26] — 2026-09-09
fix: lowercase the /Copyright/ sitemap entry and make sitemaps:check case-strict
- Notes: fix: lowercase the /Copyright/ sitemap entry and make sitemaps:check case-strict.

## [00.04.25] — 2026-09-09
cms fix
- Notes: cms fix.

## [00.04.24] — 2026-09-09
Update 9781350602502.md
- Notes: Update 9781350602502.md.

## [00.04.23] — 2026-09-09
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.22] — 2026-09-09
doi patch
- Notes: doi patch.

## [00.04.21] — 2026-09-08
updating layout
- Notes: updating layout.

## [00.04.20] — 2026-09-05
optimizatiosn
- Notes: optimizatiosn.

## [00.04.19] — 2026-09-05
otpmizations
- Notes: otpmizations.

## [00.04.18] — 2026-09-03
Create 9781350602502.md
- Notes: Create 9781350602502.md.

## [00.04.17] — 2026-09-03
seo v2
- Notes: seo v2.

## [00.04.16] — 2026-09-03
opimization
- Notes: opimization.

## [00.04.15] — 2026-09-03
optmization
- Notes: optmization.

## [00.04.14] — 2026-09-03
edit: social posting upgrade
- Notes: edit: social posting upgrade.

## [00.04.13] — 2026-09-03
Update archive_article.njk
- Notes: Update archive_article.njk.

## [00.04.12] — 2026-09-03
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.11] — 2026-09-03
edit: new post
- Notes: edit: new post.

## [00.04.10] — 2026-09-03
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.09] — 2026-09-02
site modernizing
- Notes: site modernizing.

## [00.04.08] — 2026-09-01
major update and optimization
- Notes: major update and optimization.

## [00.04.07] — 2026-09-01
fix: generate seven-character nanoids
- Notes: fix: generate seven-character nanoids.

## [00.04.06] — 2026-09-01
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.05] — 2026-09-01
fix: extend Alencar nanoid
- Notes: fix: extend Alencar nanoid.

## [00.04.04] — 2026-09-01
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.03] — 2026-09-01
feat: use stable parent DOIs in article flyleafs
- Notes: feat: use stable parent DOIs in article flyleafs.

## [00.04.02] — 2026-08-31
fix: exclude OAI test from edge functions
- Notes: fix: exclude OAI test from edge functions.

## [00.04.01] — 2026-08-31
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.04.00] — 2026-08-31
fix: update Raschke article metadata
- Notes: fix: update Raschke article metadata.

## [00.03.99] — 2026-08-31
fixing oai integratoin
- Notes: fixing oai integratoin.

## [00.03.98] — 2026-08-31
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.97] — 2026-08-31
edit: new post
- Notes: edit: new post.

## [00.03.96] — 2026-08-31
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.95] — 2026-08-31
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.94] — 2026-08-31
doi annoucement
- Notes: doi annoucement.

## [00.03.93] — 2026-08-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.92] — 2026-08-30
adding dois and patching pdfs
- Notes: adding dois and patching pdfs.

## [00.03.91] — 2026-08-30
still having issues with changelog
- Notes: still having issues with changelog.

## [00.03.90] — 2026-08-30
fixing oai
- Notes: fixing oai.

## [00.03.89] — 2026-08-30
fixing author names
- Notes: fixing author names.

## [00.03.88] — 2026-08-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.87] — 2026-08-30
feat: sync KC Works DOI metadata
- Notes: feat: sync KC Works DOI metadata.

## [00.03.86] — 2026-08-30
edit: KC Works update
- Notes: edit: KC Works update.

## [00.03.85] — 2026-08-30
KC Works push
- Notes: KC Works push.

## [00.03.84] — 2026-08-30
adding dois
- Notes: adding dois.

## [00.03.83] — 2026-08-30
adding dois and orcids
- Notes: adding dois and orcids.

## [00.03.82] — 2026-08-30
orcid
- Notes: orcid.

## [00.03.81] — 2026-08-30
adding doi
- Notes: adding doi.

## [00.03.80] — 2026-08-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.79] — 2026-08-30
edit: prepping for KCWorks import
- Notes: edit: prepping for KCWorks import.

## [00.03.78] — 2026-08-30
design: center the post count and links row
- Notes: design: center the post count and links row.

## [00.03.77] — 2026-08-30
design: post count and social links dropdown share one line
- Notes: design: post count and social links dropdown share one line.

## [00.03.76] — 2026-08-30
design: author social links show main domain only, collapse into dropdown when multiple
- Notes: design: author social links show main domain only, collapse into dropdown when multiple.

## [00.03.75] — 2026-08-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.74] — 2026-08-30
edit: interlink all ten 25.2 author names to their author pages
- Notes: edit: interlink all ten 25.2 author names to their author pages.

## [00.03.73] — 2026-08-30
update: jcrt.org sitemap index and robots link the CDN sitemap at files.jcrt.org/sitemap.xml
- Notes: update: jcrt.org sitemap index and robots link the CDN sitemap at files.jcrt.org/sitemap.xml.

## [00.03.72] — 2026-08-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.71] — 2026-08-30
edit: front matter for citation generation
- Notes: edit: front matter for citation generation.

## [00.03.70] — 2026-08-29
ci: actions/checkout v6
- Notes: ci: actions/checkout v6.

## [00.03.69] — 2026-08-29
fix: mobile menu flash, full-width mobile header, book review PDF button
- Notes: fix: mobile menu flash, full-width mobile header, book review PDF button.

## [00.03.68] — 2026-08-30
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.67] — 2026-08-29
removing netlify forms
- Notes: removing netlify forms.

## [00.03.66] — 2026-08-29
edit: optmization fianl step
- Notes: edit: optmization fianl step.

## [00.03.65] — 2026-08-29
edit: yet more optimizing
- Notes: edit: yet more optimizing.

## [00.03.64] — 2026-08-29
edit: optmization time cont
- Notes: edit: optmization time cont.

## [00.03.63] — 2026-08-29
edit: more optimizing
- Notes: edit: more optimizing.

## [00.03.62] — 2026-08-29
optmization
- Notes: optmization.

## [00.03.61] — 2026-08-29
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.60] — 2026-08-29
optmize
- Notes: optmize.

## [00.03.59] — 2026-08-29
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.58] — 2026-08-29
orcid fix
- Notes: orcid fix.

## [00.03.57] — 2026-08-28
Update favicon.ico
- Notes: Update favicon.ico.

## [00.03.56] — 2026-08-28
OAI update
- Notes: OAI update.

## [00.03.55] — 2026-08-28
OAI-PMH 2.0
- Notes: OAI-PMH 2.0.

## [00.03.54] — 2026-08-26
xml update
- Notes: xml update.

## [00.03.53] — 2026-08-26
fix: add full archive publication dates
- Notes: fix: add full archive publication dates.

## [00.03.52] — 2026-08-26
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.51] — 2026-08-26
profile update
- Notes: profile update.

## [00.03.50] — 2026-08-26
author updates
- Notes: author updates.

## [00.03.49] — 2026-08-26
adding dois
- Notes: adding dois.

## [00.03.48] — 2026-08-27
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.47] — 2026-08-26
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.46] — 2026-08-26
version 25.2
- Notes: version 25.2.

## [00.03.45] — 2026-08-25
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.44] — 2026-08-25
25.2
- Notes: 25.2.

## [00.03.43] — 2026-08-25
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.42] — 2026-08-25
25.2
- Notes: 25.2.

## [00.03.41] — 2026-08-24
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.40] — 2026-08-24
urls
- Notes: urls.

## [00.03.39] — 2026-08-20
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.38] — 2026-08-19
fix: repoint Standard.site records after the Kev Grane rename
- Notes: fix: repoint Standard.site records after the Kev Grane rename.

## [00.03.37] — 2026-08-19
edit: Kev Grane
- Notes: edit: Kev Grane.

## [00.03.36] — 2026-08-19
adding template
- Notes: adding template.

## [00.03.35] — 2026-08-18
fix: credit real authors on 248 imported theory posts
- Notes: fix: credit real authors on 248 imported theory posts.

## [00.03.34] — 2026-08-18
ci: regenerate citations in jcrt-files on content push
- Notes: ci: regenerate citations in jcrt-files on content push.

## [00.03.33] — 2026-08-19
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.32] — 2026-08-18
Update 9780593493205.md
- Notes: Update 9780593493205.md.

## [00.03.31] — 2026-08-18
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.30] — 2026-08-18
edit: revise seo and content
- Notes: edit: revise seo and content.

## [00.03.29] — 2026-08-19
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.28] — 2026-08-18
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.27] — 2026-08-18
edit: book review
- Notes: edit: book review.

## [00.03.26] — 2026-08-18
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.25] — 2026-08-18
edit: book review
- Notes: edit: book review.

## [00.03.24] — 2026-08-18
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.23] — 2026-08-18
Update index.css
- Notes: Update index.css.

## [00.03.22] — 2026-08-18
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.21] — 2026-08-18
edit: fix link
- Notes: edit: fix link.

## [00.03.20] — 2026-08-17
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.19] — 2026-08-17
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.03.18] — 2026-08-17
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.17] — 2026-08-17
adding redirect
- Notes: adding redirect.

## [00.03.16] — 2026-08-17
Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md
- Notes: Update 2026-08-15-registration-now-open-religion-politics-and-cognitive-warfare.md.

## [00.03.15] — 2026-08-17
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.14] — 2026-08-16
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.13] — 2026-08-16
edit: conference registration
- Notes: edit: conference registration.

## [00.03.12] — 2026-08-15
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.11] — 2026-08-15
cleanup
- Notes: cleanup.

## [00.03.10] — 2026-08-14
edit: weiss
- Notes: edit: weiss.

## [00.03.09] — 2026-08-14
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.03.08] — 2026-08-14
edit: restoration
- Notes: edit: restoration.

## [00.03.07] — 2026-08-15
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.06] — 2026-08-14
edit: archival restoration
- Notes: edit: archival restoration.

## [00.03.05] — 2026-08-11
edit: further optimizations
- Notes: edit: further optimizations.

## [00.03.04] — 2026-08-12
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.03] — 2026-08-11
Update submissions.md
- Notes: Update submissions.md.

## [00.03.02] — 2026-08-12
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.03.01] — 2026-08-11
edit: update images
- Notes: edit: update images.

## [00.03.00] — 2026-08-11
Update indexnow.yml
- Notes: Update indexnow.yml.

## [00.02.99] — 2026-08-11
edit: build optimization
- Notes: edit: build optimization.

## [00.02.98] — 2026-08-11
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.02.97] — 2026-08-11
edit: book reviews
- Notes: edit: book reviews.

## [00.02.96] — 2026-08-11
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.95] — 2026-08-11
edit: book reviews
- Notes: edit: book reviews.

## [00.02.94] — 2026-08-05
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.93] — 2026-08-05
edit: updating categories
- Notes: edit: updating categories.

## [00.02.92] — 2026-08-04
fix: unescape multi-line bio YAML in peter-d-errico author frontmatter
- Notes: fix: unescape multi-line bio YAML in peter-d-errico author frontmatter.

## [00.02.91] — 2026-08-03
fix tax index
- Notes: fix tax index.

## [00.02.90] — 2026-08-03
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.02.89] — 2026-08-03
json update
- Notes: json update.

## [00.02.88] — 2026-08-03
Merge pull request #11 from The-Whitestone-Foundation/copilot/fix-publish-standard-site-job
- Notes: Merge pull request #11 from The-Whitestone-Foundation/copilot/fix-publish-standard-site-job.

## [00.02.87] — 2026-08-04
fix: harden standard site date normalization
- Notes: fix: harden standard site date normalization.

## [00.02.86] — 2026-08-04
Initial plan
- Notes: Initial plan.

## [00.02.85] — 2026-08-03
updating images
- Notes: updating images.

## [00.02.84] — 2026-08-03
update body
- Notes: update body.

## [00.02.83] — 2026-08-03
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.02.82] — 2026-08-03
nvm update
- Notes: nvm update.

## [00.02.81] — 2026-08-03
Merge pull request #10 from The-Whitestone-Foundation/copilot/fix-build-and-deploy-to-netlify
- Notes: Merge pull request #10 from The-Whitestone-Foundation/copilot/fix-build-and-deploy-to-netlify.

## [00.02.80] — 2026-08-04
fix: add missing nanoid to 2026-08-03-jcrt-dois.md to fix build
- Notes: fix: add missing nanoid to 2026-08-03-jcrt-dois.md to fix build.

## [00.02.79] — 2026-08-03
Update 2026-08-03-jcrt-dois.md
- Notes: Update 2026-08-03-jcrt-dois.md.

## [00.02.78] — 2026-08-03
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.02.77] — 2026-08-03
remove tem folders and files
- Notes: remove tem folders and files.

## [00.02.76] — 2026-08-04
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.75] — 2026-08-03
new post
- Notes: new post.

## [00.02.74] — 2026-07-25
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.73] — 2026-07-25
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.02.72] — 2026-07-25
edit: adding jcrt-live
- Notes: edit: adding jcrt-live.

## [00.02.71] — 2026-07-25
fix: finish JCRT Live import and dependency update
- Notes: fix: finish JCRT Live import and dependency update.

## [00.02.70] — 2026-07-25
edit: adding jcrt-live
- Notes: edit: adding jcrt-live.

## [00.02.69] — 2026-07-25
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.68] — 2026-07-24
updating emails
- Notes: updating emails.

## [00.02.67] — 2026-07-20
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.66] — 2026-07-19
updating metadata
- Notes: updating metadata.

## [00.02.65] — 2026-07-19
edit: adding fast subjects
- Notes: edit: adding fast subjects.

## [00.02.64] — 2026-07-19
edit: adding FAST subjects
- Notes: edit: adding FAST subjects.

## [00.02.63] — 2026-07-19
edit: adding FAST subjects cont
- Notes: edit: adding FAST subjects cont.

## [00.02.62] — 2026-07-19
edit: add FAST subjects
- Notes: edit: add FAST subjects.

## [00.02.61] — 2026-07-19
edit: adding subjects
- Notes: edit: adding subjects.

## [00.02.60] — 2026-07-19
edit: frontmatter cleanup & adding subjects
- Notes: edit: frontmatter cleanup & adding subjects.

## [00.02.59] — 2026-07-19
edit: making frontmatter consistent
- Notes: edit: making frontmatter consistent.

## [00.02.58] — 2026-07-19
edit: fix typos
- Notes: edit: fix typos.

## [00.02.57] — 2026-07-11
edit: bump package.json
- Notes: edit: bump package.json.

## [00.02.56] — 2026-07-10
updating soruces
- Notes: updating soruces.

## [00.02.55] — 2026-07-09
Update index.css
- Notes: Update index.css.

## [00.02.54] — 2026-07-09
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.53] — 2026-07-09
edit: 11ty upgrade
- Notes: edit: 11ty upgrade.

## [00.02.52] — 2026-07-09
perf: purge unused bootstrap CSS at build, drop bootstrap JS
- Notes: perf: purge unused bootstrap CSS at build, drop bootstrap JS.

## [00.02.51] — 2026-07-09
fix: drop autofocus on search input to avoid bundle-path race
- Notes: fix: drop autofocus on search input to avoid bundle-path race.

## [00.02.50] — 2026-07-09
Use sized thumbnails for Recent Journal Issues on homepage
- Notes: Use sized thumbnails for Recent Journal Issues on homepage.

## [00.02.49] — 2026-07-09
fix: pin component UI bundle-path to versioned pagefind path
- Notes: fix: pin component UI bundle-path to versioned pagefind path.

## [00.02.48] — 2026-07-09
feat: migrate search to Pagefind Component UI
- Notes: feat: migrate search to Pagefind Component UI.

## [00.02.47] — 2026-07-09
chore: drop pagefind path salt after Cloudflare cache purge
- Notes: chore: drop pagefind path salt after Cloudflare cache purge.

## [00.02.46] — 2026-07-09
fix: salt pagefind bundle path to bypass CDN-cached 404
- Notes: fix: salt pagefind bundle path to bypass CDN-cached 404.

## [00.02.45] — 2026-07-09
fix: remove pagefind index cache wrapper, always rebuild index
- Notes: fix: remove pagefind index cache wrapper, always rebuild index.

## [00.02.44] — 2026-07-09
fix: version pagefind bundle URLs to bypass stale CDN cache
- Notes: fix: version pagefind bundle URLs to bypass stale CDN cache.

## [00.02.43] — 2026-07-09
fix heading
- Notes: fix heading.

## [00.02.42] — 2026-07-09
Merge pull request #9 from The-Whitestone-Foundation/copilot/fix-pagefind-mistakes
- Notes: Merge pull request #9 from The-Whitestone-Foundation/copilot/fix-pagefind-mistakes.

## [00.02.41] — 2026-07-09
Initial plan
- Notes: Initial plan.

## [00.02.40] — 2026-07-09
Merge pull request #8 from The-Whitestone-Foundation/fix/dedupe-religioustheory-category-redirects
- Notes: Merge pull request #8 from The-Whitestone-Foundation/fix/dedupe-religioustheory-category-redirects.

## [00.02.39] — 2026-07-09
edit: reduce buildtime
- Notes: edit: reduce buildtime.

## [00.02.38] — 2026-07-08
Merge pull request #7 from The-Whitestone-Foundation/fix/dedupe-religioustheory-category-redirects
- Notes: Merge pull request #7 from The-Whitestone-Foundation/fix/dedupe-religioustheory-category-redirects.

## [00.02.37] — 2026-07-08
fix: add missing to field on cgi-bin 410 redirect rule
- Notes: fix: add missing to field on cgi-bin 410 redirect rule.

## [00.02.36] — 2026-07-08
fix: remove duplicate religioustheory category redirect block
- Notes: fix: remove duplicate religioustheory category redirect block.

## [00.02.35] — 2026-07-08
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.02.34] — 2026-07-08
update oai
- Notes: update oai.

## [00.02.33] — 2026-07-08
Merge pull request #5 from The-Whitestone-Foundation/copilot/fix-code-review-comment
- Notes: Merge pull request #5 from The-Whitestone-Foundation/copilot/fix-code-review-comment.

## [00.02.32] — 2026-07-08
Merge pull request #6 from The-Whitestone-Foundation/pagefind-15
- Notes: Merge pull request #6 from The-Whitestone-Foundation/pagefind-15.

## [00.02.31] — 2026-07-08
Upgrade pagefind to 1.5.2 for org-wide merged search
- Notes: Upgrade pagefind to 1.5.2 for org-wide merged search.

## [00.02.30] — 2026-07-09
fix: add missing CORS headers to /pagefind/* in _headers
- Notes: fix: add missing CORS headers to /pagefind/* in _headers.

## [00.02.29] — 2026-07-09
Initial plan
- Notes: Initial plan.

## [00.02.28] — 2026-07-08
Merge pull request #4 from The-Whitestone-Foundation/pagefind-cors
- Notes: Merge pull request #4 from The-Whitestone-Foundation/pagefind-cors.

## [00.02.27] — 2026-07-08
Allow cross-origin access to /pagefind/* for org-wide search
- Notes: Allow cross-origin access to /pagefind/* for org-wide search.

## [00.02.26] — 2026-07-08
add button
- Notes: add button.

## [00.02.25] — 2026-07-08
edit: style fix
- Notes: edit: style fix.

## [00.02.24] — 2026-07-09
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.23] — 2026-07-08
adding guidelines
- Notes: adding guidelines.

## [00.02.22] — 2026-07-05
update: adding metadata.json
- Notes: update: adding metadata.json.

## [00.02.21] — 2026-07-04
chore: sync Standard.site ATProto records
- Notes: chore: sync Standard.site ATProto records.

## [00.02.20] — 2026-07-04
Update submissions.md
- Notes: Update submissions.md.

## [00.02.19] — 2026-07-01
update: #atproto
- Notes: update: #atproto.

## [00.02.18] — 2026-07-01
edit: adding atproto uris
- Notes: edit: adding atproto uris.

## [00.02.17] — 2026-07-01
chore: publish Standard.site AT URIs
- Notes: chore: publish Standard.site AT URIs.

## [00.02.16] — 2026-07-01
fix: align Standard.site paths with Sequoia staging
- Notes: fix: align Standard.site paths with Sequoia staging.

## [00.02.15] — 2026-07-01
fix: create Standard.site publication before Sequoia publish
- Notes: fix: create Standard.site publication before Sequoia publish.

## [00.02.14] — 2026-07-01
build: standard.site
- Notes: build: standard.site.

## [00.02.13] — 2026-07-01
update: adding doi and noid to frontmatter. prepping KC Works integration.
- Notes: update: adding doi and noid to frontmatter. prepping KC Works integration..

## [00.02.12] — 2026-06-28
fix: updating records
- Notes: fix: updating records.

## [00.02.11] — 2026-06-28
Update waf.js
- Notes: Update waf.js.

## [00.02.10] — 2026-06-27
fixing webfirewall
- Notes: fixing webfirewall.

## [00.02.09] — 2026-06-27
Update metadata.yaml
- Notes: Update metadata.yaml.

## [00.02.08] — 2026-06-27
Convert Duotrope badges to WebP, add 3-tier fallback chain
- Notes: Convert Duotrope badges to WebP, add 3-tier fallback chain.

## [00.02.07] — 2026-06-27
Add Duotrope badge to sidebar with lazy load and local fallback
- Notes: Add Duotrope badge to sidebar with lazy load and local fallback.

## [00.02.06] — 2026-06-26
Fix favicon delivery, SEO metadata, and Search Console errors
- Notes: Fix favicon delivery, SEO metadata, and Search Console errors.

## [00.02.05] — 2026-06-25
zotero cleanup
- Notes: zotero cleanup.

## [00.02.04] — 2026-06-25
Merge codex/update-undici-markdown-it
- Notes: Merge codex/update-undici-markdown-it.

## [00.02.03] — 2026-06-23
Update undici and markdown-it
- Notes: Update undici and markdown-it.

## [00.02.02] — 2026-06-25
adding starndard.site and zotero using sequoia
- Notes: adding starndard.site and zotero using sequoia.

## [00.02.01] — 2026-06-25
Add favicon to root and update favicon link path
- Notes: Add favicon to root and update favicon link path.

## [00.02.00] — 2026-06-24
style tweaks
- Notes: style tweaks.

## [00.01.99] — 2026-06-24
Merge pull request #3 from mesinkasir/main
- Notes: Merge pull request #3 from mesinkasir/main.

## [00.01.98] — 2026-06-24
zotero
- Notes: zotero.

## [00.01.97] — 2026-06-24
ghost style
- Notes: ghost style.

## [00.01.96] — 2026-06-23
standard.site
- Notes: standard.site.

## [00.01.95] — 2026-06-22
Update seo.njk
- Notes: Update seo.njk.

## [00.01.94] — 2026-06-10
updating mobile nav
- Notes: updating mobile nav.

## [00.01.93] — 2026-06-10
updating mobile nav
- Notes: updating mobile nav.

## [00.01.92] — 2026-06-09
Update 2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality.md
- Notes: Update 2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality.md.

## [00.01.91] — 2026-06-09
style changes
- Notes: style changes.

## [00.01.90] — 2026-06-09
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.01.89] — 2026-06-09
layout update
- Notes: layout update.

## [00.01.88] — 2026-06-09
Merge pull request #2 from mesinkasir/main
- Notes: Merge pull request #2 from mesinkasir/main.

## [00.01.87] — 2026-06-09
content changes cont
- Notes: content changes cont.

## [00.01.86] — 2026-06-09
content changes
- Notes: content changes.

## [00.01.85] — 2026-06-03
v3.1.6
- Notes: v3.1.6.

## [00.01.84] — 2026-05-29
seo patches
- Notes: seo patches.

## [00.01.83] — 2026-05-14
update fix nav
- Notes: update fix nav.

## [00.01.82] — 2026-05-04
updating canonical urls
- Notes: updating canonical urls.

## [00.01.81] — 2026-04-30
fixed
- Notes: fixed.

## [00.01.80] — 2026-04-30
Merge pull request #1 from mesinkasir/main
- Notes: Merge pull request #1 from mesinkasir/main.

## [00.01.79] — 2026-04-30
fixing 404
- Notes: fixing 404.

## [00.01.78] — 2026-04-28
update authors info
- Notes: update authors info.

## [00.01.77] — 2026-04-23
reverse sort
- Notes: reverse sort.

## [00.01.76] — 2026-04-23
cache busting
- Notes: cache busting.

## [00.01.75] — 2026-04-23
Update 2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality.md
- Notes: Update 2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality.md.

## [00.01.74] — 2026-04-23
modifying layout
- Notes: modifying layout.

## [00.01.73] — 2026-04-22
updating template widths
- Notes: updating template widths.

## [00.01.72] — 2026-04-22
layout fix
- Notes: layout fix.

## [00.01.71] — 2026-04-22
Update 2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality.md
- Notes: Update 2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality.md.

## [00.01.70] — 2026-04-22
updating redirects
- Notes: updating redirects.

## [00.01.69] — 2026-04-22
Create Blog Posts “2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality”
- Notes: Create Blog Posts “2026-04-22-religion-politics-and-cognitive-warfare-information-interpretation-conspiracy-and-the-struggle-for-reality”.

## [00.01.68] — 2026-04-19
fix build errors
- Notes: fix build errors.

## [00.01.67] — 2026-04-19
fixing redirects
- Notes: fixing redirects.

## [00.01.66] — 2026-04-18
updating breadcrumbs v2
- Notes: updating breadcrumbs v2.

## [00.01.65] — 2026-04-18
addidng breadcrumbs
- Notes: addidng breadcrumbs.

## [00.01.64] — 2026-04-17
Update postscript.md
- Notes: Update postscript.md.

## [00.01.63] — 2026-04-17
updating JSON and optimizing redirects
- Notes: updating JSON and optimizing redirects.

## [00.01.62] — 2026-04-17
updating build scripts
- Notes: updating build scripts.

## [00.01.61] — 2026-04-17
Update sandra-bigtree.md
- Notes: Update sandra-bigtree.md.

## [00.01.60] — 2026-04-17
updating bios
- Notes: updating bios.

## [00.01.59] — 2026-04-17
updating files
- Notes: updating files.

## [00.01.58] — 2026-04-16
updating files
- Notes: updating files.

## [00.01.57] — 2026-04-16
25.1
- Notes: 25.1.

## [00.01.56] — 2026-04-09
Update preface.md
- Notes: Update preface.md.

## [00.01.55] — 2026-03-25
Fix OAI provider behavior and make CI validation resilient
- Notes: Fix OAI provider behavior and make CI validation resilient.

## [00.01.54] — 2026-03-25
indexnow fix
- Notes: indexnow fix.

## [00.01.53] — 2026-03-25
add alt endpoint
- Notes: add alt endpoint.

## [00.01.52] — 2026-03-25
oai optimization
- Notes: oai optimization.

## [00.01.51] — 2026-03-25
OAI optimization
- Notes: OAI optimization.

## [00.01.50] — 2026-03-24
indexnow
- Notes: indexnow.

## [00.01.49] — 2026-03-24
freaking sitemaps
- Notes: freaking sitemaps.

## [00.01.48] — 2026-03-24
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.01.47] — 2026-03-24
fixing sitemaps
- Notes: fixing sitemaps.

## [00.01.46] — 2026-03-24
Update badge for Sync Assets workflow in README
- Notes: Update badge for Sync Assets workflow in README.

## [00.01.45] — 2026-03-24
optimization and caching
- Notes: optimization and caching.

## [00.01.44] — 2026-03-24
adding datacite
- Notes: adding datacite.

## [00.01.43] — 2026-03-24
sitemaps updates
- Notes: sitemaps updates.

## [00.01.42] — 2026-03-24
possible sitmap fixes
- Notes: possible sitmap fixes.

## [00.01.41] — 2026-03-23
Update sitemaps.xml.njk
- Notes: Update sitemaps.xml.njk.

## [00.01.40] — 2026-03-23
Update pdf-sitemap.xml.njk
- Notes: Update pdf-sitemap.xml.njk.

## [00.01.39] — 2026-03-23
Update pdf-sitemap.xml.njk
- Notes: Update pdf-sitemap.xml.njk.

## [00.01.38] — 2026-03-23
Update pdf-sitemap.xml.njk
- Notes: Update pdf-sitemap.xml.njk.

## [00.01.37] — 2026-03-23
Update media-sitemap.xml.njk
- Notes: Update media-sitemap.xml.njk.

## [00.01.36] — 2026-03-23
sitemap optimization
- Notes: sitemap optimization.

## [00.01.35] — 2026-03-23
sitemaps
- Notes: sitemaps.

## [00.01.34] — 2026-03-23
Update sitemap.xml.njk
- Notes: Update sitemap.xml.njk.

## [00.01.33] — 2026-03-23
fixed sitemaps
- Notes: fixed sitemaps.

## [00.01.32] — 2026-03-23
seo filters
- Notes: seo filters.

## [00.01.31] — 2026-03-22
Update seo.njk
- Notes: Update seo.njk.

## [00.01.30] — 2026-03-21
fix build errors
- Notes: fix build errors.

## [00.01.29] — 2026-03-21
new feed
- Notes: new feed.

## [00.01.28] — 2026-03-21
filling in missing elements
- Notes: filling in missing elements.

## [00.01.27] — 2026-03-21
seo optimization
- Notes: seo optimization.

## [00.01.26] — 2026-03-21
SEO rules
- Notes: SEO rules.

## [00.01.25] — 2026-03-21
SEO optimization
- Notes: SEO optimization.

## [00.01.24] — 2026-03-21
optimization
- Notes: optimization.

## [00.01.23] — 2026-03-17
fixing missing content
- Notes: fixing missing content.

## [00.01.22] — 2026-03-17
fix css
- Notes: fix css.

## [00.01.21] — 2026-03-16
Update index.css
- Notes: Update index.css.

## [00.01.20] — 2026-03-16
Update archive-post.njk
- Notes: Update archive-post.njk.

## [00.01.19] — 2026-03-16
Update archive-post.njk
- Notes: Update archive-post.njk.

## [00.01.18] — 2026-03-16
Update archive-post.njk
- Notes: Update archive-post.njk.

## [00.01.17] — 2026-03-16
optmizing
- Notes: optmizing.

## [00.01.16] — 2026-03-16
updating and optimizing
- Notes: updating and optimizing.

## [00.01.15] — 2026-03-15
Fix archive article 404s: add explicit directory-index rewrite rule
- Notes: Fix archive article 404s: add explicit directory-index rewrite rule.

## [00.01.14] — 2026-03-15
Update _redirects
- Notes: Update _redirects.

## [00.01.13] — 2026-03-15
fixing redirect errors
- Notes: fixing redirect errors.

## [00.01.12] — 2026-03-15
fixing my accidential 404 errors mistake
- Notes: fixing my accidential 404 errors mistake.

## [00.01.11] — 2026-03-15
Fix archive 24.2 route stability for introduction modrow wagner
- Notes: Fix archive 24.2 route stability for introduction modrow wagner.

## [00.01.10] — 2026-03-15
eleventy config optimizations
- Notes: eleventy config optimizations.

## [00.01.09] — 2026-03-15
more optimizations
- Notes: more optimizations.

## [00.01.08] — 2026-03-15
upser updates
- Notes: upser updates.

## [00.01.07] — 2026-03-15
Optimize archive TOC: use collections.archives instead of collections.all
- Notes: Optimize archive TOC: use collections.archives instead of collections.all.

## [00.01.06] — 2026-03-15
Optimize build pipeline: remove Zod validation, streamline post-build
- Notes: Optimize build pipeline: remove Zod validation, streamline post-build.

## [00.01.05] — 2026-03-15
Fix PDF proxy: use named placeholders instead of globs
- Notes: Fix PDF proxy: use named placeholders instead of globs.

## [00.01.04] — 2026-03-15
Fix PDF proxy: add force flag for 200 proxy rule
- Notes: Fix PDF proxy: add force flag for 200 proxy rule.

## [00.01.03] — 2026-03-15
Disable sync-jcrt-files workflow: assets live in jcrt-files now
- Notes: Disable sync-jcrt-files workflow: assets live in jcrt-files now.

## [00.01.02] — 2026-03-15
Fix PDF proxy: use /*/*.pdf pattern for two-level paths
- Notes: Fix PDF proxy: use /*/*.pdf pattern for two-level paths.

## [00.01.01] — 2026-03-15
Remove local assets, migrate sitemaps to files.jcrt.org
- Notes: Remove local assets, migrate sitemaps to files.jcrt.org.

## [00.01.00] — 2026-03-15
Optimize: remove dead code, simplify sitemaps and assets
- Notes: Optimize: remove dead code, simplify sitemaps and assets.

## [00.00.99] — 2026-03-15
removig backup
- Notes: removig backup.

## [00.00.98] — 2026-03-15
Optimize build: static redirects, remove post-build scripts, fix siteFilesUrl
- Notes: Optimize build: static redirects, remove post-build scripts, fix siteFilesUrl.

## [00.00.97] — 2026-03-15
Move citation generation to jcrt-files, remove from build
- Notes: Move citation generation to jcrt-files, remove from build.

## [00.00.96] — 2026-03-15
Revert author page filtering — all authors get pages
- Notes: Revert author page filtering — all authors get pages.

## [00.00.95] — 2026-03-15
Phase 3: remove 816 pages, drop minify transform, move citations to post-build
- Notes: Phase 3: remove 816 pages, drop minify transform, move citations to post-build.

## [00.00.94] — 2026-03-15
chore: remove binary assets from git tracking
- Notes: chore: remove binary assets from git tracking.

## [00.00.93] — 2026-03-15
cleaning up buildtime and simplifying the repo
- Notes: cleaning up buildtime and simplifying the repo.

## [00.00.92] — 2026-03-15
continuing cdn transition
- Notes: continuing cdn transition.

## [00.00.91] — 2026-03-15
perf: optimize build pipeline for Netlify deployment
- Notes: perf: optimize build pipeline for Netlify deployment.

## [00.00.90] — 2026-03-14
Update README.md
- Notes: Update README.md.

## [00.00.89] — 2026-03-14
ci: make citations sync additive-only
- Notes: ci: make citations sync additive-only.

## [00.00.88] — 2026-03-14
ci: only trigger citation sync flow from archive content changes
- Notes: ci: only trigger citation sync flow from archive content changes.

## [00.00.87] — 2026-03-14
Update sync-jcrt-files.yml
- Notes: Update sync-jcrt-files.yml.

## [00.00.86] — 2026-03-14
Update README.md
- Notes: Update README.md.

## [00.00.85] — 2026-03-14
fix: make Decap archive uploads issue-relative
- Notes: fix: make Decap archive uploads issue-relative.

## [00.00.84] — 2026-03-14
fix: harden asset sync workflow and align Decap archives media paths
- Notes: fix: harden asset sync workflow and align Decap archives media paths.

## [00.00.83] — 2026-03-14
splitting jcrt-v2 and jcrt-files
- Notes: splitting jcrt-v2 and jcrt-files.

## [00.00.82] — 2026-03-14
pdf optimization
- Notes: pdf optimization.

## [00.00.81] — 2026-03-14
repo cleanup
- Notes: repo cleanup.

## [00.00.80] — 2026-03-14
repo simplification
- Notes: repo simplification.

## [00.00.79] — 2026-03-14
updates
- Notes: updates.

## [00.00.78] — 2026-03-14
adding metadata
- Notes: adding metadata.

## [00.00.77] — 2026-03-14
remove unneeded files
- Notes: remove unneeded files.

## [00.00.76] — 2026-03-14
optimizations for mobile
- Notes: optimizations for mobile.

## [00.00.75] — 2026-03-14
Apply PDF metadata updates for archive issue 25.1
- Notes: Apply PDF metadata updates for archive issue 25.1.

## [00.00.74] — 2026-03-14
Apply PDF metadata updates for archive issues 20.x-23.x
- Notes: Apply PDF metadata updates for archive issues 20.x-23.x.

## [00.00.73] — 2026-03-14
Apply PDF metadata updates for archive issues 16.x-19.x
- Notes: Apply PDF metadata updates for archive issues 16.x-19.x.

## [00.00.72] — 2026-03-14
Apply PDF metadata updates for archive issues 10.x-15.x
- Notes: Apply PDF metadata updates for archive issues 10.x-15.x.

## [00.00.71] — 2026-03-14
Apply PDF metadata updates for archive issues 04.x-09.x
- Notes: Apply PDF metadata updates for archive issues 04.x-09.x.

## [00.00.70] — 2026-03-14
Harden PDF metadata updater for bulk archive runs
- Notes: Harden PDF metadata updater for bulk archive runs.

## [00.00.69] — 2026-03-13
optimizations
- Notes: optimizations.

## [00.00.68] — 2026-03-12
social sharing
- Notes: social sharing.

## [00.00.67] — 2026-03-11
fxing xml
- Notes: fxing xml.

## [00.00.66] — 2026-03-11
Update package.json
- Notes: Update package.json.

## [00.00.65] — 2026-03-11
Add DOAJ Native XML feed for archives
- Notes: Add DOAJ Native XML feed for archives.

## [00.00.64] — 2026-03-11
Add DOAJ OAI_DC/PRISM metadata to archives PDFs and HTML pages
- Notes: Add DOAJ OAI_DC/PRISM metadata to archives PDFs and HTML pages.

## [00.00.63] — 2026-03-11
Update alencar.pdf
- Notes: Update alencar.pdf.

## [00.00.62] — 2026-03-11
Add OAI-PMH oai_dc.xml sitemap for /archives/ items
- Notes: Add OAI-PMH oai_dc.xml sitemap for /archives/ items.

## [00.00.61] — 2026-03-11
Add PDF metadata to all 24.2 articles
- Notes: Add PDF metadata to all 24.2 articles.

## [00.00.60] — 2026-03-11
Restore citation files with fixed multi-author entries and proper capitalization
- Notes: Restore citation files with fixed multi-author entries and proper capitalization.

## [00.00.59] — 2026-03-11
repo cleanup
- Notes: repo cleanup.

## [00.00.58] — 2026-03-11
fixing pagination
- Notes: fixing pagination.

## [00.00.57] — 2026-03-11
pagination
- Notes: pagination.

## [00.00.56] — 2026-03-11
Update README.md
- Notes: Update README.md.

## [00.00.55] — 2026-03-11
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.00.54] — 2026-03-11
fixing build
- Notes: fixing build.

## [00.00.53] — 2026-03-11
Update Author Profiles “adam-dj-brett”
- Notes: Update Author Profiles “adam-dj-brett”.

## [00.00.52] — 2026-03-11
adding pagination
- Notes: adding pagination.

## [00.00.51] — 2026-03-10
fixing internal links
- Notes: fixing internal links.

## [00.00.50] — 2026-03-10
optimizations
- Notes: optimizations.

## [00.00.49] — 2026-03-10
major updates to archives with recovery
- Notes: major updates to archives with recovery.

## [00.00.48] — 2026-03-10
major updates to archives with recovery
- Notes: major updates to archives with recovery.

## [00.00.47] — 2026-03-07
speeding up buildtime
- Notes: speeding up buildtime.

## [00.00.46] — 2026-03-07
firefohse fix
- Notes: firefohse fix.

## [00.00.45] — 2026-03-07
memoize, gate, and optimize build time
- Notes: memoize, gate, and optimize build time.

## [00.00.44] — 2026-03-07
optimizing jcrt
- Notes: optimizing jcrt.

## [00.00.43] — 2026-03-06
Update README.md
- Notes: Update README.md.

## [00.00.42] — 2026-03-06
Update config.yml
- Notes: Update config.yml.

## [00.00.41] — 2026-03-06
image optimization
- Notes: image optimization.

## [00.00.40] — 2026-03-06
adding tags
- Notes: adding tags.

## [00.00.39] — 2026-03-06
Update the-mythology-of-afterlife-beliefs-and-their-impact-on-religious-conflict-part-2-brigid-burke.md
- Notes: Update the-mythology-of-afterlife-beliefs-and-their-impact-on-religious-conflict-part-2-brigid-burke.md.

## [00.00.38] — 2026-03-06
fixing redirects
- Notes: fixing redirects.

## [00.00.37] — 2026-03-06
updating 01.1 and 01.2
- Notes: updating 01.1 and 01.2.

## [00.00.36] — 2026-03-06
updates
- Notes: updates.

## [00.00.35] — 2026-03-05
Update humans.txt.njk
- Notes: Update humans.txt.njk.

## [00.00.34] — 2026-03-05
adding the issue more visible in more places
- Notes: adding the issue more visible in more places.

## [00.00.33] — 2026-03-05
fixing religious theory
- Notes: fixing religious theory.

## [00.00.32] — 2026-03-05
adding and fixing summaries in religious theory
- Notes: adding and fixing summaries in religious theory.

## [00.00.31] — 2026-03-05
further patching of religious theory
- Notes: further patching of religious theory.

## [00.00.30] — 2026-03-05
patching religious theory
- Notes: patching religious theory.

## [00.00.29] — 2026-03-05
fixing tags
- Notes: fixing tags.

## [00.00.28] — 2026-03-05
normalizing capitalization
- Notes: normalizing capitalization.

## [00.00.27] — 2026-03-05
normalizing capitalization
- Notes: normalizing capitalization.

## [00.00.26] — 2026-03-05
Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2
- Notes: Merge branch 'main' of https://github.com/The-Whitestone-Foundation/jcrt-v2.

## [00.00.25] — 2026-03-04
Fix PDF link formatting in trinkauskaite.md
- Notes: Fix PDF link formatting in trinkauskaite.md.

## [00.00.24] — 2026-03-04
Fix PDF filename in trinkauskaite.md
- Notes: Fix PDF filename in trinkauskaite.md.

## [00.00.23] — 2026-03-04
Rename trinkauskait.pdf to trinkauskaite.pdf
- Notes: Rename trinkauskait.pdf to trinkauskaite.pdf.

## [00.00.22] — 2026-03-04
fixing headers
- Notes: fixing headers.

## [00.00.21] — 2026-03-04
fixing
- Notes: fixing.

## [00.00.20] — 2026-03-04
sidebar image fix
- Notes: sidebar image fix.

## [00.00.19] — 2026-03-04
Update index.njk
- Notes: Update index.njk.

## [00.00.18] — 2026-03-04
Update eleventy.config.js
- Notes: Update eleventy.config.js.

## [00.00.17] — 2026-03-04
fixing partials
- Notes: fixing partials.

## [00.00.16] — 2026-03-04
feed updates
- Notes: feed updates.

## [00.00.15] — 2026-03-04
Create googlebfdcfddbdbfcbd99.html
- Notes: Create googlebfdcfddbdbfcbd99.html.

## [00.00.14] — 2026-03-04
descriptive links
- Notes: descriptive links.

## [00.00.13] — 2026-03-04
fixed seo patch
- Notes: fixed seo patch.

## [00.00.12] — 2026-03-04
optimization
- Notes: optimization.

## [00.00.11] — 2026-03-04
fixing keywords and authors
- Notes: fixing keywords and authors.

## [00.00.10] — 2026-03-04
Google PageSpeed Optimization
- Notes: Google PageSpeed Optimization.

## [00.00.09] — 2026-03-04
Page speed optimization
- Notes: Page speed optimization.

## [00.00.08] — 2026-03-04
more seo tweaks
- Notes: more seo tweaks.

## [00.00.07] — 2026-03-03
more SEO modifications
- Notes: more SEO modifications.

## [00.00.06] — 2026-03-03
SEO updates
- Notes: SEO updates.

## [00.00.05] — 2026-03-03
schema optimization
- Notes: schema optimization.

## [00.00.04] — 2026-03-03
adding abstracts
- Notes: adding abstracts.

## [00.00.03] — 2026-03-03
updating the issue
- Notes: updating the issue.

## [00.00.02] — 2026-03-03
demo off
- Notes: demo off.

## [00.00.01] — 2026-03-03
🚀 initla commit
- Notes: 🚀 initla commit.

## [00.00.00] — 2026-03-03
Initial commit
- Notes: Initial commit.
