/**
 * Tell IndexNow (Bing and friends) which pages a deploy added, edited or removed. The last step
 * of .github/workflows/xmit-deploy.yml runs it, once the build in _site is live.
 *
 *   npm run indexnow:submit -- --dry-run    print what would be sent, send nothing
 *
 * .indexnow-urls.json (gitignored) holds a fingerprint of every page as last announced; the
 * workflow keeps it between deploys as the artifact "indexnow-state". Without that file every
 * page is sent. A refused request throws and leaves the file alone, so the next deploy sends
 * those pages again.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { sitemapLocs } from "./lib/paths.mjs";

const HOST = "jcrt.org";
// Public by protocol: it is served at https://jcrt.org/<key>.txt from src/public/<key>.txt.
export const KEY = "c1cf137ca1024d45a2c0308f2468052e";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS_PER_REQUEST = 10000;
const STATE_FILE = ".indexnow-urls.json";
// The sitemaps that list pages (not PDFs, citations or feeds). Every address in them is a
// canonical one; the older keyword addresses that copy or redirect to /tags/ are in none.
const SITEMAPS = [
	"sitemaps/sitemap.xml",
	"authors-sitemap.xml",
	"religioustheory/sitemap.xml",
	"religioustheory/authors-sitemap.xml",
	"religioustheory/categories-tags-sitemap.xml",
	"sitemaps/keywords/keywords-sitemap.xml",
];

/** Hash of the page's <main>, so a new footer, stylesheet or menu is not an edit. */
export function fingerprint(html) {
	const main = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/i)?.[1] ?? html;
	return createHash("sha256").update(main).digest("hex").slice(0, 16);
}

/** { url: fingerprint } for every page in the sitemaps. */
function readPages(siteDir) {
	const pages = {};
	for (const sitemap of SITEMAPS) {
		// A missing sitemap throws: skipping it would announce all its pages as removed.
		for (const url of sitemapLocs(fs.readFileSync(path.join(siteDir, sitemap), "utf8"))) {
			const { host, pathname } = new URL(url);
			if (host !== HOST || !pathname.endsWith("/") || pages[url]) continue;
			pages[url] = fingerprint(fs.readFileSync(path.join(siteDir, decodeURIComponent(pathname), "index.html"), "utf8"));
		}
	}
	return pages;
}

/** Added, edited and removed URLs; IndexNow wants all three. */
export function changedUrls(previous, current) {
	return [...new Set([...Object.keys(previous), ...Object.keys(current)])].filter((url) => previous[url] !== current[url]).sort();
}

async function submit(urlList) {
	const response = await fetch(ENDPOINT, {
		method: "POST",
		headers: { "content-type": "application/json; charset=utf-8" },
		body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) throw new Error(`[indexnow] ${response.status} from ${ENDPOINT}: ${(await response.text()).slice(0, 300)}`);
	console.log(`[indexnow] ${response.status}: ${urlList.length} URL(s) accepted.`);
}

if (import.meta.main) {
	const current = readPages("_site");
	const previous = fs.existsSync(STATE_FILE) ? (JSON.parse(fs.readFileSync(STATE_FILE, "utf8")).pages ?? {}) : {};
	const changed = changedUrls(previous, current);
	console.log(`[indexnow] ${changed.length} of ${Object.keys(current).length} page(s) added, edited or removed.`);
	console.log(changed.slice(0, 50).join("\n"));
	if (!process.argv.includes("--dry-run")) {
		for (let i = 0; i < changed.length; i += MAX_URLS_PER_REQUEST) await submit(changed.slice(i, i + MAX_URLS_PER_REQUEST));
		fs.writeFileSync(STATE_FILE, JSON.stringify({ pages: current }));
	}
}
