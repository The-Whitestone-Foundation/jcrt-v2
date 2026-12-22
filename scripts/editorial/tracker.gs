/**
 * JCRT Editorial Tracker: the Apps Script bound to the "JCRT Editorial Tracker" Sheet.
 * This file is a mirror of what is pasted into Extensions > Apps Script. Edit both together.
 * The repo is public: IDs and addresses live in Script Properties, never in this file.
 *
 * Setup, once, as the Workspace user who owns the Sheet and the "JCRT Collaboration" folder:
 * 1. Project Settings > Script properties:
 *      SUBMISSIONS_RAW_ID  spreadsheet ID of the Formspree plugin sheet for the submissions form
 *      REVISIONS_RAW_ID    spreadsheet ID of the Formspree plugin sheet for the revisions form
 *      ROOT_FOLDER_ID      Drive folder ID of "JCRT Collaboration"
 *      NOTIFY_EMAIL        where digest() goes (editor@)
 *      COPY_FILES          "true" to copy uploaded files into Drive (only if Formspree file URLs are fetchable)
 *      FROM_EMAIL          optional: send-as alias for author emails, if the owner is not editor@ itself
 *      REPLY_TO            optional: where author replies go (editor@, so they land in Jelly)
 * 2. Run selfTest(), then setup() and authorise. setup() runs intake() every 10 minutes and digest()
 *    daily at 7; running it again replaces those triggers. onEdit needs no setup.
 *    digest() checks daily but emails only when something is new since its last check, or on Friday.
 *    It keeps what it has seen in the DIGEST_SEEN script property; delete that to treat everything as new.
 * Tabs are read by header name: Manuscripts, Reviews, Issues (Issues "Drive folder" holds the folder URL).
 * "Revisions log" is created and hidden on first run. Never edit the raw Formspree sheets.
 */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const TYPES = { 'Essay or blog post': 'Essay/blog', 'Special issue proposal': 'SI proposal' };
const DAY = 864e5;

// Pure logic, covered by selfTest().
function newId(rand = Math.random) { let s = ''; for (let i = 0; i < 8; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)]; return s; }
function uniqueId(ids, rand) { let id; do id = newId(rand); while (ids.has(id)); ids.add(id); return id; }
function normId(v) { return String(v || '').trim().toUpperCase(); }
function newSubmissions(raw, ids) {
  const seen = new Set(ids);
  return raw.filter(s => {
    const id = normId(s.submission_id);
    if (!id || seen.has(id) || !String(s.article_title || '').trim() || !String(s.abstract || '').trim()) return false;
    seen.add(id);
    return true;
  });
}
function matchRow(articleId, ids) { const id = normId(articleId); return id ? ids.indexOf(id) : -1; }
function revKey(v) { return [normId(v.article_id), v.email, v.revised_title, v.manuscript].join(' | '); }
function surname(name) { return String(name || '').trim().split(/\s+/).pop(); }
function typeOf(v) { v = String(v || '').trim(); return TYPES[v] || v; }
function folderId(url) { const m = String(url || '').match(/folders\/([\w-]+)|[?&]id=([\w-]+)/); return m ? m[1] || m[2] : ''; }
function issueFolder(type, issue, links) {
  issue = String(issue || '').trim();
  if (/book review/i.test(type)) return { name: 'Book reviews' };
  if (!issue || /general/i.test(issue)) return { name: 'General submissions' };
  return folderId(links[issue]) ? { id: folderId(links[issue]) } : { name: issue };
}
function digestDue(keys, seen, friday) { return friday || keys.some(k => !seen.includes(k)); }
function safe(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; } // no formulas from form input

// Sheets, Drive and Gmail.
function props() { return PropertiesService.getScriptProperties().getProperties(); }
function tab(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name), data = sh.getDataRange().getValues();
  const head = data[0].map(h => String(h).trim());
  const c = n => { const i = head.indexOf(n); if (i < 0) throw new Error(`${name} has no "${n}" column`); return i; };
  return { sh, head, data, c, get: (r, n) => data[r][c(n)],
    set: (r, n, v) => { data[r][c(n)] = v; sh.getRange(r + 1, c(n) + 1).setValue(safe(v)); } };
}
function raw(id) { // first sheet of a Formspree plugin spreadsheet, as objects keyed by lowercase header
  const data = SpreadsheetApp.openById(id).getSheets()[0].getDataRange().getValues();
  const head = data.shift().map(h => String(h).trim().toLowerCase());
  return data.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
function sub(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function copyFiles(urls, folder, base) { // returns the URLs that failed
  return String(urls || '').split(/[\s,]+/).filter(u => /^https?:/.test(u)).filter((u, i) => {
    try {
      const b = UrlFetchApp.fetch(u).getBlob(), ext = (String(b.getName() || u).split('?')[0].match(/\.\w{1,5}$/) || [''])[0];
      folder.createFile(b).setName(base + (i ? '-' + (i + 1) : '') + ext);
      return false;
    } catch (e) { return true; }
  });
}
function note(ms, r, failed) { if (failed.length) ms.set(r, 'Notes', [ms.get(r, 'Notes'), 'File copy failed, save from the Formspree email: ' + failed.join(' ')].filter(String).join('\n')); }
function mail(to, subject, body) {
  const p = props(), opts = { name: 'JCRT Editors' };
  if (p.FROM_EMAIL) opts.from = p.FROM_EMAIL;
  if (p.REPLY_TO) opts.replyTo = p.REPLY_TO;
  GmailApp.sendEmail(to, subject, body, opts);
}
function fmt(d) { return d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(d); }

function intake() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const p = props(), now = new Date(), copy = p.COPY_FILES === 'true', errors = [];
    const ms = tab('Manuscripts');
    ms.sh.getRange(1, ms.c('ID') + 1, ms.sh.getMaxRows()).setNumberFormat('@'); // IDs like 2E345678 stay text
    const ids = new Set(ms.data.slice(1).map(r => normId(r[ms.c('ID')])).filter(Boolean));
    const subs = raw(p.SUBMISSIONS_RAW_ID), byId = {};
    subs.forEach(s => byId[normId(s.submission_id)] = s);
    newSubmissions(subs, ids).forEach(s => {
      const id = normId(s.submission_id);
      const v = { ID: id, Received: now, Type: typeOf(s.submission_type), Issue: s.issue, Author: s.name, Surname: surname(s.name),
        Email: s.email, ORCID: s.orcid, Title: s.article_title, Stage: 'Received', 'Stage since': now, Round: 1 };
      const row = ms.head.map(h => safe(v[h] ?? ''));
      ms.sh.appendRow(row); ms.data.push(row); ids.add(id);
    });

    const is = tab('Issues'), links = {}, root = DriveApp.getFolderById(p.ROOT_FOLDER_ID);
    is.data.slice(1).forEach(r => links[String(r[is.c('Issue')]).trim()] = r[is.c('Drive folder')]);
    for (let r = 1; r < ms.data.length; r++) {
      if (!ms.data[r].some(v => v !== '')) continue;
      try {
        let id = normId(ms.get(r, 'ID'));
        if (!id) ms.set(r, 'ID', id = uniqueId(ids, Math.random));
        if (!ms.get(r, 'Drive folder')) {
          const f = issueFolder(ms.get(r, 'Type'), ms.get(r, 'Issue'), links);
          const dir = sub(f.id ? DriveApp.getFolderById(f.id) : sub(root, f.name), `${id} ${ms.get(r, 'Surname') || surname(ms.get(r, 'Author'))}`.trim());
          const sent = sub(dir, '01-submitted'); sub(dir, '02-for-reviewers');
          ms.set(r, 'Drive folder', dir.getUrl());
          if (copy && byId[id]) note(ms, r, copyFiles(byId[id].manuscript, sent, id + '_v1').concat(copyFiles(byId[id].cv, sent, id + '_cv')));
        }
        if (!ms.get(r, 'Ack sent') && ms.get(r, 'Email')) {
          ms.set(r, 'Ack sent', now); // written first so a crashed run never sends twice
          try {
            mail(ms.get(r, 'Email'), `[${id}] Submission received`, `Dear ${ms.get(r, 'Author')},\n\nThank you for submitting "${ms.get(r, 'Title')}" to the Journal for Cultural and Religious Theory.\n\nYour submission ID is ${id}. Please keep it: quote it in any correspondence, and use it to submit a revision at https://jcrt.org/revisions/\n\nThe JCRT editors`);
          } catch (e) { ms.set(r, 'Ack sent', ''); throw e; }
        }
      } catch (e) { errors.push(`Manuscripts row ${r + 1}: ${e.message}`); }
    }

    const ss = SpreadsheetApp.getActive();
    let log = ss.getSheetByName('Revisions log');
    if (!log) { log = ss.insertSheet('Revisions log'); log.appendRow(['Key', 'Processed', 'Article ID']); log.hideSheet(); }
    const done = new Set(log.getDataRange().getValues().map(r => String(r[0])));
    const msIds = ms.data.map(r => normId(r[ms.c('ID')]));
    raw(p.REVISIONS_RAW_ID).forEach(v => {
      const k = revKey(v), r = matchRow(v.article_id, msIds);
      if (done.has(k) || r < 1) return; // unmatched revisions are left for digest()
      log.appendRow([safe(k), now, msIds[r]]); done.add(k);
      const id = msIds[r], round = (Number(ms.get(r, 'Round')) || 1) + 1;
      ms.set(r, 'Round', round); ms.set(r, 'Stage', 'Revision received'); ms.set(r, 'Stage since', now);
      if (v.revised_title) ms.set(r, 'Title', v.revised_title);
      try {
        const fid = folderId(ms.get(r, 'Drive folder'));
        if (copy) note(ms, r, fid ? copyFiles(v.manuscript, sub(DriveApp.getFolderById(fid), '01-submitted'), `${id}_v${round}`) : [String(v.manuscript)]);
      } catch (e) { errors.push(`Revision file for ${id}: ${e.message}`); }
      try {
        mail(v.email, `[${id}] Revision received`, `Dear ${v.name},\n\nWe have received your revision of "${v.revised_title}" (${id}, round ${round}). The handling editor will be in touch.\n\nThe JCRT editors`);
      } catch (e) { errors.push(`Revision for ${id}: ${e.message}`); }
    });
    if (errors.length) throw new Error(errors.join('\n')); // surfaces in the trigger failure email
  } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

function onEdit(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== 'Manuscripts' || e.range.getRow() < 2) return;
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const stage = head.indexOf('Stage') + 1, since = head.indexOf('Stage since') + 1;
  if (stage && since && stage >= e.range.getColumn() && stage <= e.range.getLastColumn()) sh.getRange(e.range.getRow(), since, e.range.getNumRows()).setValue(new Date());
}

function digest() {
  const p = props(), now = new Date(), out = [], age = d => (now - new Date(d)) / DAY;
  const section = (title, lines) => { if (lines.length) out.push(title + '\n' + lines.join('\n')); };
  const rv = tab('Reviews'), R = rv.data.slice(1), g = (r, n) => r[rv.c(n)];
  section('Review invitations pending over 10 days:', R.filter(r => /^(pending)?$/i.test(g(r, 'Response')) && age(g(r, 'Invited')) > 10)
    .map(r => `  [${g(r, 'MS ID')}] ${g(r, 'Reviewer')}, invited ${fmt(g(r, 'Invited'))}`));
  section('Agreed reviews past due:', R.filter(r => /^y/i.test(g(r, 'Response')) && !g(r, 'Returned') && age(g(r, 'Due')) > 1)
    .map(r => `  [${g(r, 'MS ID')}] ${g(r, 'Reviewer')}, due ${fmt(g(r, 'Due'))}`));
  const ms = tab('Manuscripts'), M = ms.data.slice(1), m = (r, n) => r[ms.c(n)], stuck = {};
  section('New submissions in the last 7 days:', M.filter(r => age(m(r, 'Received')) <= 7)
    .map(r => `  [${m(r, 'ID')}] ${m(r, 'Author')}, "${m(r, 'Title')}", received ${fmt(m(r, 'Received'))}`));
  section('Revisions received in the last 7 days:', M.filter(r => m(r, 'Stage') === 'Revision received' && age(m(r, 'Stage since')) <= 7)
    .map(r => `  [${m(r, 'ID')}] ${m(r, 'Author')}, "${m(r, 'Title')}", round ${m(r, 'Round')}, received ${fmt(m(r, 'Stage since'))}`));
  M.filter(r => m(r, 'Stage') && !/^(Live|Closed)$/.test(m(r, 'Stage')) && age(m(r, 'Stage since') || m(r, 'Received')) > 30).forEach(r => {
    const ed = m(r, 'Handling editor') || '(unassigned)';
    (stuck[ed] = stuck[ed] || []).push(`    [${m(r, 'ID')}] ${m(r, 'Title')}: ${m(r, 'Stage')} since ${fmt(m(r, 'Stage since') || m(r, 'Received'))}`);
  });
  section('In the same stage over 30 days:', Object.keys(stuck).sort().map(k => `  ${k}\n${stuck[k].join('\n')}`));
  const log = SpreadsheetApp.getActive().getSheetByName('Revisions log');
  const done = new Set(log ? log.getDataRange().getValues().map(r => String(r[0])) : []);
  section('Revisions with no matching manuscript (fix the ID in Manuscripts, or paste the key into the hidden Revisions log to dismiss):',
    raw(p.REVISIONS_RAW_ID).filter(v => v.article_id && !done.has(revKey(v))).map(v => `  ${v.name} <${v.email}>: "${v.revised_title}"\n    key: ${revKey(v)}`));
  section('For social: Kev', M.filter(r => m(r, 'Stage') === 'Live' && age(m(r, 'Stage since')) <= 1)
    .map(r => `  [${m(r, 'ID')}] ${m(r, 'Author')}, "${m(r, 'Title')}" ${m(r, 'Published URL/DOI')}`));
  // Short hashes, because a script property holds 9 KB: room for about 900 lines.
  const keys = out.join('\n').split('\n').filter(Boolean)
    .map(l => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, l, Utilities.Charset.UTF_8)).slice(0, 8));
  const friday = Utilities.formatDate(now, Session.getScriptTimeZone(), 'u') === '5';
  if (digestDue(keys, (p.DIGEST_SEEN || '').split(' '), friday)) {
    mail(p.NOTIFY_EMAIL, `JCRT tracker digest ${fmt(now)}`, out.join('\n\n') || 'Nothing new and nothing overdue this week.');
  }
  PropertiesService.getScriptProperties().setProperty('DIGEST_SEEN', keys.join(' ')); // after the email, so a failed send retries
}

function setup() {
  ScriptApp.getProjectTriggers().filter(t => ['intake', 'digest'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('intake').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('digest').timeBased().everyDays(1).atHour(7).create();
}

function selfTest() {
  const ok = (c, msg) => { if (!c) throw new Error('selfTest failed: ' + msg); };
  for (let i = 0; i < 500; i++) { const id = newId(Math.random); ok(id.length === 8 && [...id].every(ch => ALPHABET.includes(ch)), 'id ' + id); }
  ok(newId(() => 0) === '22222222' && newId(() => 0.99999) === 'ZZZZZZZZ', 'id bounds');
  let k = 0; const ids = new Set(['AAAAAAAA']);
  ok(uniqueId(ids, () => (k++ < 8 ? 8.5 : 9.5) / 31) === 'BBBBBBBB' && ids.has('BBBBBBBB'), 'unique id skips a taken one');
  const s = (id, t = 'T', a = 'A') => ({ submission_id: id, article_title: t, abstract: a });
  ok(newSubmissions([s('AAAAAAAA'), s('bbbbbbbb'), s('BBBBBBBB'), s('CCCCCCCC', ''), s('DDDDDDDD', 'T', ' '), s('')], new Set(['AAAAAAAA']))
    .map(x => x.submission_id).join() === 'bbbbbbbb', 'dedupe and spam skip');
  const col = ['ID', 'AAAAAAAA', '', 'BBBBBBBB'];
  ok(matchRow('BBBBBBBB', col) === 3, 'revision match');
  ok(matchRow(' bbbbbbbb ', col) === 3, 'lowercase revision match');
  ok(matchRow('ZZZZZZZZ', col) === -1 && matchRow('', col) === -1, 'revision no match');
  const links = { '26.1': 'https://drive.google.com/drive/folders/1aB_c-D?usp=sharing' };
  ok(issueFolder('Article', '26.1', links).id === '1aB_c-D', 'known issue');
  ok(issueFolder('Article', 26.2, links).name === '26.2', 'issue with no link');
  ok(issueFolder('Article', 'General Submission', links).name === 'General submissions', 'general');
  ok(issueFolder('Book review', '26.1', links).name === 'Book reviews', 'book review');
  ok(surname(' Ada  Lovelace ') === 'Lovelace' && typeOf('Essay or blog post') === 'Essay/blog' && safe('=HYPERLINK()') === "'=HYPERLINK()", 'helpers');
  ok(digestDue(['a', 'b'], ['a'], false) && !digestDue(['a'], ['a', 'b'], false) && !digestDue([], [''], false), 'digest only when something is new');
  ok(digestDue(['a'], ['a'], true) && digestDue([], [''], true), 'digest every Friday');
  Logger.log('selfTest passed');
}
