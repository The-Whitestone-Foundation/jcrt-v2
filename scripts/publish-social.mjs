import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { setTimeout } from "node:timers/promises";

import standardSite from "../_data/standardSite.js";
import { parseFrontMatter } from "./lib/frontmatter.mjs";
import { documentPathFor } from "./lib/paths.mjs";

const LIMIT = 298;
const SITE_URL = "https://jcrt.org";
const STATE_FILE = new URL("../.social-publish-state.json", import.meta.url);
const CONTENT_PREFIXES = ["/archives/", "/blog/", "/religioustheory/posts/", "/religioustheory/live/"];
const graphemeSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

const graphemes = (value) => [...graphemeSegmenter.segment(String(value))].map(({ segment }) => segment);
const length = (value) => graphemes(value).length;

function stableTid(value) {
	const alphabet = "234567abcdefghijklmnopqrstuvwxyz";
	let number = crypto.createHash("sha256").update(value).digest().readBigUInt64BE();
	let tid = "";
	for (let i = 0; i < 13; i += 1) {
		tid = alphabet[Number(number & 31n)] + tid;
		number >>= 5n;
	}
	return tid;
}

function formatPost(document, now = new Date()) {
	const url = `${SITE_URL}${document.path}`;
	const old = now.getTime() - new Date(document.publishedAt).getTime() > 33 * 86_400_000;
	const prefix = old ? "#ICYMI " : "";
	const suffix = ` #acrel #aarsbl ${url}`;
	const cleanTitle = String(document.title).replace(/\s+/g, " ").trim();
	const available = LIMIT - length(prefix) - length(suffix);
	if (available < 2) throw new Error(`URL is too long for a social post: ${url}`);
	const titleParts = graphemes(cleanTitle);
	const title = titleParts.length <= available ? cleanTitle : `${titleParts.slice(0, available - 1).join("")}…`;
	const text = `${prefix}${title}${suffix}`;
	assert(length(text) <= LIMIT, `Post exceeds ${LIMIT} characters.`);
	return { text, url };
}

function facets(text, url) {
	const items = [
		[url, { $type: "app.bsky.richtext.facet#link", uri: url }],
		...["#ICYMI", "#acrel", "#aarsbl"]
			.filter((tag) => text.includes(tag))
			.map((tag) => [tag, { $type: "app.bsky.richtext.facet#tag", tag: tag.slice(1) }]),
	];
	return items.map(([value, feature]) => {
		const start = text.lastIndexOf(value);
		return {
			index: {
				byteStart: Buffer.byteLength(text.slice(0, start)),
				byteEnd: Buffer.byteLength(text.slice(0, start) + value),
			},
			features: [feature],
		};
	});
}

// Canonical site path for a repo-relative content file (the same rule every other script uses).
function documentPathForFile(file) {
	const relative = String(file).replace(/\\/g, "/").replace(/^\.?\//, "");
	if (!relative.startsWith("content/") || !relative.endsWith(".md")) return "";
	const data = fs.existsSync(relative) ? parseFrontMatter(fs.readFileSync(relative, "utf8")).data : {};
	return documentPathFor(relative.slice("content/".length), data);
}

function candidates(now = new Date()) {
	return standardSite().documents
		.filter((document) => CONTENT_PREFIXES.some((prefix) => document.path.startsWith(prefix)))
		.filter((document) => new Date(document.publishedAt) <= now)
		.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt) || a.path.localeCompare(b.path));
}

function nextDocument(published, now = new Date()) {
	return candidates(now).find((document) => !published.has(`${SITE_URL}${document.path}`));
}

// Only the documents these files map to, so a push publishes the posts it added
// rather than advancing the #ICYMI backlog.
function freshDocuments(files, published, now = new Date()) {
	const wanted = new Set(files.map((file) => documentPathForFile(file)).filter(Boolean));
	return candidates(now).filter(
		(document) => wanted.has(document.path) && !published.has(`${SITE_URL}${document.path}`),
	);
}

function changedFiles() {
	const index = process.argv.indexOf("--files");
	const raw = index === -1 ? process.env.SOCIAL_PUBLISH_FILES || "" : process.argv.slice(index + 1).join("\n");
	return raw
		.split(/[\n,]/)
		.map((file) => file.trim())
		.filter(Boolean);
}

function readState() {
	try {
		const state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
		return { mastodon: state.mastodon || [], bluesky: state.bluesky || [] };
	} catch (error) {
		if (error.code === "ENOENT") return { mastodon: [], bluesky: [] };
		throw error;
	}
}

async function requestJson(url, options) {
	for (let attempt = 0; ; attempt += 1) {
		const response = await fetch(url, options);
		const body = await response.text();
		if (response.status >= 500 && response.status <= 599 && attempt < 2) {
			await setTimeout(1000 * 2 ** attempt);
			continue;
		}
		let data;
		try {
			data = body ? JSON.parse(body) : {};
		} catch {
			data = null;
		}
		if (response.ok && data) return data;
		const detail = data ? data.error || data.message || body.slice(0, 300) : `non-JSON response: ${body.slice(0, 300)}`;
		// A 5xx that outlasts the retries is the server's outage, not ours; main() leaves the item queued.
		throw Object.assign(new Error(`${url} failed (${response.status}): ${detail}`), { transient: response.status >= 500 });
	}
}

async function publishMastodon(post) {
	const token = process.env.MASTODON_ACCESS_TOKEN;
	if (!token) throw new Error("MASTODON_ACCESS_TOKEN is required.");
	await requestJson("https://mastodon.social/api/v1/statuses", {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/x-www-form-urlencoded",
			"idempotency-key": crypto.createHash("sha256").update(post.url).digest("hex"),
		},
		body: new URLSearchParams({ status: post.text, visibility: "public" }),
	});
}

async function publishBluesky(post) {
	const password = process.env.ATPROTO_PASSWORD;
	if (!password) throw new Error("ATPROTO_PASSWORD is required.");
	const session = await requestJson("https://bsky.social/xrpc/com.atproto.server.createSession", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ identifier: process.env.ATPROTO_IDENTIFIER || "jcrt.org", password }),
	});
	await requestJson("https://bsky.social/xrpc/com.atproto.repo.putRecord", {
		method: "POST",
		headers: { authorization: `Bearer ${session.accessJwt}`, "content-type": "application/json" },
		body: JSON.stringify({
			repo: session.did,
			collection: "app.bsky.feed.post",
			rkey: stableTid(post.url),
			record: {
				$type: "app.bsky.feed.post",
				text: post.text,
				facets: facets(post.text, post.url),
				langs: ["en"],
				createdAt: new Date().toISOString(),
			},
			validate: true,
		}),
	});
}

async function main() {
	const state = readState();
	const files = changedFiles();
	const fresh = files.length > 0;
	const errors = [];
	for (const [name, publish] of [["mastodon", publishMastodon], ["bluesky", publishBluesky]]) {
		const published = new Set(state[name]);
		const documents = fresh ? freshDocuments(files, published) : [nextDocument(published)].filter(Boolean);
		if (!documents.length) {
			console.log(`[social] ${name}: nothing left to publish.`);
			continue;
		}
		for (const document of documents) {
			const post = formatPost(document);
			try {
				await publish(post);
				state[name].push(post.url);
				console.log(`[social] ${name}: ${post.text}`);
			} catch (error) {
				errors.push(Object.assign(new Error(`${name}: ${error.message}`), { transient: error.transient }));
			}
		}
	}
	fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
	// The unpublished item stays out of state, so the next scheduled run retries it.
	for (const error of errors.filter((error) => error.transient)) {
		console.log(`::warning::${error.message.split("\n")[0]} (will retry next run)`);
	}
	const fatal = errors.filter((error) => !error.transient);
	if (fatal.length) throw new AggregateError(fatal, fatal.map((error) => error.message).join("\n"));
}

async function selfTest() {
	const recent = { title: "é".repeat(400), path: "/blog/example/", publishedAt: new Date().toISOString() };
	const recentPost = formatPost(recent);
	assert.equal(length(recentPost.text), LIMIT);
	assert(!recentPost.text.startsWith("#ICYMI"));
	const oldPost = formatPost({ ...recent, publishedAt: "2000-01-01T00:00:00.000Z" });
	assert(oldPost.text.startsWith("#ICYMI "));
	assert.equal(length(oldPost.text), LIMIT);
	assert.equal(facets(recentPost.text, recentPost.url).at(-1).features[0].tag, "aarsbl");
	assert.match(stableTid(recentPost.url), /^[234567abcdefghijklmnopqrstuvwxyz]{13}$/);
	const newest = nextDocument(new Set());
	assert(newest && length(formatPost(newest).text) <= LIMIT);
	console.log(`[social] next: ${formatPost(newest).text}`);

	assert.equal(documentPathForFile("content/religioustheory/posts/hello.md"), "/religioustheory/posts/hello/");
	assert.equal(documentPathForFile("content/religioustheory/live/hello.md"), "/religioustheory/live/hello/");
	assert.equal(documentPathForFile("content/archives/25.2/valentini.md"), "/archives/25.2/valentini/");
	assert.equal(documentPathForFile("content/religioustheory/posts/hello.njk"), "");
	assert.equal(documentPathForFile("eleventy.config.js"), "");
	const theory = candidates().find((document) => document.path.startsWith("/religioustheory/posts/"));
	const theoryFile = `content${theory.path.replace(/\/$/, "")}.md`;
	const matched = freshDocuments([theoryFile, "README.md"], new Set());
	assert.deepEqual(matched.map((document) => document.path), [theory.path]);
	assert.deepEqual(freshDocuments([theoryFile], new Set([`${SITE_URL}${theory.path}`])), []);
	console.log(`[social] fresh match: ${formatPost(matched[0]).text}`);

	const originalFetch = globalThis.fetch;
	try {
		const url = "https://example.test/statuses";
		const options = { method: "POST", headers: { "idempotency-key": "same-post" }, body: "status=test" };
		let calls = 0;
		globalThis.fetch = async (requestedUrl, requestedOptions) => {
			assert.equal(requestedUrl, url);
			assert.equal(requestedOptions, options);
			calls += 1;
			return calls < 3
				? new Response("<!DOCTYPE html>Bad Gateway", { status: 502 })
				: Response.json({ id: "published" });
		};
		assert.deepEqual(await requestJson(url, options), { id: "published" });
		assert.equal(calls, 3);
		for (const [status, body, message, expectedCalls] of [
			[503, "<!DOCTYPE html>Unavailable", /failed \(503\): non-JSON response: <!DOCTYPE html>Unavailable/, 3],
			[401, '{"error":"Unauthorized"}', /failed \(401\): Unauthorized/, 1],
			[403, "<html>Forbidden</html>", /failed \(403\): non-JSON response:/, 1],
			[200, "<html>Unexpected page</html>", /failed \(200\): non-JSON response:/, 1],
		]) {
			calls = 0;
			globalThis.fetch = async () => {
				calls += 1;
				return new Response(body, { status });
			};
			await assert.rejects(requestJson(url, options), (error) => message.test(error.message) && error.transient === status >= 500);
			assert.equal(calls, expectedCalls);
		}
	} finally {
		globalThis.fetch = originalFetch;
	}
	console.log("Social publishing checks passed.");
}

if (process.argv.includes("--test")) await selfTest();
else main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
