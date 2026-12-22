import { bibliographyPage, loadBibliography, parsePageRange, jsonLd } from './src/_config/bibliography.js';
import "./src/_config/polyfills.js";

import { feedPlugin } from "@11ty/eleventy-plugin-rss";
import pluginSyntaxHighlight from "@11ty/eleventy-plugin-syntaxhighlight";
import * as yaml from "js-yaml";
import markdownIt from "markdown-it";
import markdownItAnchor from "markdown-it-anchor";
import markdownItFootnote from "markdown-it-footnote";
import pluginTOC from "eleventy-plugin-toc";
import pluginFilters from "./src/_config/filters.js";
import { authorSlug, splitAuthors } from "./src/_config/authorSlug.js";
import { renderInlineMarkdown, stripMarkdown } from "./src/_config/markdownTitle.js";
import Image from "@11ty/eleventy-img";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { DateTime } from "luxon";
import { cacheFrontMatterForBuild } from "./scripts/lib/frontmatter.mjs";

const require = createRequire(import.meta.url);
const osCompat = require("node:os");
if (typeof osCompat.availableParallelism !== "function") {
	osCompat.availableParallelism = () => {
		try {
			const cpuCount = osCompat.cpus?.().length || 1;
			return Math.max(1, cpuCount);
		} catch {
			return 1;
		}
	};
}

const imageDimensionCache = new Map();
const resolveImagePathCache = new Map();
const metadataYamlPath = path.join(process.cwd(), "src", "_data", "metadata.yaml");
const cacheDirPath = path.join(process.cwd(), ".cache");
const TIME_ZONE = "America/New_York";
const siteFilesUrl = getFilesUrlFromMetadata();

function getSiteUrlFromMetadata() {
	const raw = fs.readFileSync(metadataYamlPath, "utf8");
	const parsed = yaml.load(raw);
	const url = String(parsed?.url || "").trim();
	if (!url) {
		throw new Error("Missing `url` in _data/metadata.yaml");
	}
	return url;
}

function getFilesUrlFromMetadata() {
	const raw = fs.readFileSync(metadataYamlPath, "utf8");
	const parsed = yaml.load(raw);
	return String(parsed?.files_url || "https://files.jcrt.org").trim().replace(/\/+$/, "");
}

function readJpegSize(buffer) {
	if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
	let offset = 2;
	while (offset + 9 < buffer.length) {
		if (buffer[offset] !== 0xff) {
			offset += 1;
			continue;
		}
		const marker = buffer[offset + 1];
		offset += 2;
		if (marker === 0xd8 || marker === 0xd9) continue;
		if (offset + 1 >= buffer.length) break;
		const segmentLength = buffer.readUInt16BE(offset);
		if (segmentLength < 2 || offset + segmentLength > buffer.length) break;
		const isSof =
			(marker >= 0xc0 && marker <= 0xc3) ||
			(marker >= 0xc5 && marker <= 0xc7) ||
			(marker >= 0xc9 && marker <= 0xcb) ||
			(marker >= 0xcd && marker <= 0xcf);
		if (isSof && offset + 7 < buffer.length) {
			const height = buffer.readUInt16BE(offset + 3);
			const width = buffer.readUInt16BE(offset + 5);
			if (width > 0 && height > 0) return { width, height };
		}
		offset += segmentLength;
	}
	return null;
}

function readSvgSize(filePath) {
	const raw = fs.readFileSync(filePath, "utf8");
	const widthMatch = raw.match(/\bwidth=["']?([0-9.]+)(px)?["']?/i);
	const heightMatch = raw.match(/\bheight=["']?([0-9.]+)(px)?["']?/i);
	if (widthMatch && heightMatch) {
		const width = Math.round(Number.parseFloat(widthMatch[1]));
		const height = Math.round(Number.parseFloat(heightMatch[1]));
		if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
			return { width, height };
		}
	}
	const viewBoxMatch = raw.match(/\bviewBox=["']\s*([0-9.+-]+)[,\s]+([0-9.+-]+)[,\s]+([0-9.+-]+)[,\s]+([0-9.+-]+)\s*["']/i);
	if (viewBoxMatch) {
		const width = Math.round(Number.parseFloat(viewBoxMatch[3]));
		const height = Math.round(Number.parseFloat(viewBoxMatch[4]));
		if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
			return { width, height };
		}
	}
	return null;
}

function getImageDimensionsFromPath(filePath) {
	const ext = path.extname(filePath).toLowerCase();
	if (ext === ".svg") return readSvgSize(filePath);

	const buffer = fs.readFileSync(filePath);
	if (ext === ".png" && buffer.length > 24) {
		const width = buffer.readUInt32BE(16);
		const height = buffer.readUInt32BE(20);
		if (width > 0 && height > 0) return { width, height };
	}
	if (ext === ".gif" && buffer.length > 10) {
		const width = buffer.readUInt16LE(6);
		const height = buffer.readUInt16LE(8);
		if (width > 0 && height > 0) return { width, height };
	}
	if (ext === ".jpg" || ext === ".jpeg") {
		return readJpegSize(buffer);
	}
	return null;
}

function resolveImagePath(src) {
	if (!src || typeof src !== "string") return null;
	const normalized = src.split("?")[0].split("#")[0].trim();
	if (resolveImagePathCache.has(normalized)) {
		return resolveImagePathCache.get(normalized);
	}
	if (!normalized || /^https?:\/\//i.test(normalized) || normalized.startsWith("data:")) return null;
	const withoutLeadingSlash = normalized.startsWith("/") ? normalized.slice(1) : normalized;
	const publicPath = path.join(process.cwd(), "src", "public", withoutLeadingSlash);
	if (fs.existsSync(publicPath)) {
		resolveImagePathCache.set(normalized, publicPath);
		return publicPath;
	}
	const rootPath = path.join(process.cwd(), "src", withoutLeadingSlash);
	if (fs.existsSync(rootPath)) {
		resolveImagePathCache.set(normalized, rootPath);
		return rootPath;
	}
	resolveImagePathCache.set(normalized, null);
	return null;
}

function escapeHtmlAttr(value) {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

function decodeHtmlEntities(value) {
	return String(value || "")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&apos;/gi, "'")
		.replace(/&#39;/g, "'");
}

function normalizeInlineText(value) {
	return decodeHtmlEntities(value)
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function firstMatchText(content, pattern) {
	const match = content.match(pattern);
	return normalizeInlineText(match?.[1] || "");
}

function fallbackAltForHtml(content, outputPath) {
	const title = firstMatchText(content, /<h1\b[^>]*>([\s\S]*?)<\/h1>/i)
		|| firstMatchText(content, /<title\b[^>]*>([\s\S]*?)<\/title>/i);
	if (title) return title;
	const basename = path.basename(outputPath || "", ".html").replace(/[-_]+/g, " ").trim();
	return basename || "JCRT image";
}

function isDecorativeImageTag(imgTag) {
	return /\b(?:aria-hidden|role)\s*=\s*["'](?:true|presentation|none)["']/i.test(imgTag)
		|| /\bclass\s*=\s*["'][^"']*(?:decorative|spacer|tracking-pixel|pixel)[^"']*["']/i.test(imgTag)
		|| /\bsrc\s*=\s*["'][^"']*(?:black\.gif|spacer\.gif|tracking|pixel)[^"']*["']/i.test(imgTag);
}

function ensureImageAltAttributes(content, outputPath) {
	// `fallbackAltForHtml` scans the whole page, so compute it lazily: almost every
	// <img> already carries an alt, and then it is never needed at all.
	let fallbackAlt = null;
	const getFallbackAlt = () => (fallbackAlt ??= escapeHtmlAttr(fallbackAltForHtml(content, outputPath)));
	return content.replace(/<img\b[^>]*>/gi, (imgTag) => {
		const hasAlt = /\balt\s*=/i.test(imgTag);
		const hasEmptyAlt = hasAlt && /\balt\s*=\s*(['"])\s*\1/i.test(imgTag);
		if (hasAlt && !hasEmptyAlt) return imgTag;
		if (isDecorativeImageTag(imgTag)) {
			if (hasAlt) return imgTag;
			return imgTag.replace(/\s*\/?>$/, (ending) => ending.includes("/>") ? ' alt="" />' : ' alt="">');
		}
		if (hasEmptyAlt) {
			return imgTag.replace(/\balt\s*=\s*(['"])\s*\1/i, `alt="${getFallbackAlt()}"`);
		}
		return imgTag.replace(/\s*\/?>$/, (ending) => ending.includes("/>") ? ` alt="${getFallbackAlt()}" />` : ` alt="${getFallbackAlt()}">`);
	});
}

function demoteRedundantH1s(content) {
	// Only 1 page in ~7,000 has a second <h1>; skip the scan for the rest.
	const firstH1 = content.indexOf("<h1");
	if (firstH1 < 0 || content.indexOf("<h1", firstH1 + 3) < 0) return content;
	let h1Count = 0;
	return content.replace(/<\/?h1\b[^>]*>/gi, (tag) => {
		if (/^<h1\b/i.test(tag)) {
			h1Count += 1;
			if (h1Count === 1) return tag;
			return tag.replace(/^<h1\b/i, "<h2");
		}
		if (h1Count <= 1) return tag;
		return tag.replace(/^<\/h1\b/i, "</h2");
	});
}

function resolveServedImageUrl(src, fallback = "/images/jcrt-open-graph.webp") {
	const candidate = String(src || fallback || "").trim();
	if (!candidate) return `${siteFilesUrl}/images/jcrt-open-graph.webp`;
	if (/^(https?:)?\/\//i.test(candidate) || candidate.startsWith("data:")) return candidate;
	if (resolveImagePath(candidate)) return candidate;
	return `${siteFilesUrl}${candidate.startsWith("/") ? "" : "/"}${candidate}`;
}

function parseWidths(input, fallback = [320, 480, 640]) {
	if (Array.isArray(input)) {
		const normalized = input
			.map((v) => Number.parseInt(v, 10))
			.filter((v) => Number.isFinite(v) && v > 0);
		if (normalized.length > 0) return [...new Set(normalized)].sort((a, b) => a - b);
	}
	if (typeof input === "string") {
		const normalized = input
			.split(",")
			.map((v) => Number.parseInt(v.trim(), 10))
			.filter((v) => Number.isFinite(v) && v > 0);
		if (normalized.length > 0) return [...new Set(normalized)].sort((a, b) => a - b);
	}
	return fallback;
}

const responsiveThumbCache = new Map();

async function renderResponsiveThumb(src, options = {}) {
	const {
		alt = "",
		className = "",
		sizes = "100vw",
		widths = [320, 480, 640],
		loading = "lazy",
		fetchpriority = "low",
		decoding = "async",
		fallbackSrc = "/images/jcrt-open-graph.webp",
		style = "",
	} = options;

	const skipImageProcessing = Boolean(process.env.SKIP_IMAGE_PROCESSING);
	const resolvedFallback = resolveServedImageUrl(fallbackSrc, "/images/jcrt-open-graph.webp");
	const candidate = String(src || "").trim();
	let finalSrc = candidate && candidate !== "null" && candidate !== "undefined" ? candidate : resolvedFallback;
	let filePath = resolveImagePath(finalSrc);

	if (!filePath) {
		// No local file — serve directly from files CDN
		const cdnSrc = /^https?:\/\//i.test(finalSrc) ? finalSrc : `${siteFilesUrl}${finalSrc.startsWith("/") ? "" : "/"}${finalSrc}`;
		finalSrc = cdnSrc;
		filePath = null;
	}

	const fallbackOnError = `if(this.dataset.fallbackAttempted){this.onerror=null;this.src='${resolvedFallback}';}else{this.dataset.fallbackAttempted='1';this.removeAttribute('srcset');this.src=this.dataset.fallbackSrc||'${resolvedFallback}';}`;
	const safeAlt = escapeHtmlAttr(alt);
	const safeClass = escapeHtmlAttr(className);
	const safeStyle = escapeHtmlAttr(style);
	const safeSizes = escapeHtmlAttr(sizes);
	const safeFallbackSrc = escapeHtmlAttr(finalSrc);
	const safeLoading = escapeHtmlAttr(loading);
	const safeFetchpriority = escapeHtmlAttr(fetchpriority);
	const safeDecoding = escapeHtmlAttr(decoding);

	const fallbackAttrs = (() => {
		const fileDims = filePath ? getImageDimensionsFromPath(filePath) : null;
		const width = fileDims?.width || 640;
		const height = fileDims?.height || 360;
		return `width="${width}" height="${height}"`;
	})();

	// If image processing is skipped or no local file, serve directly
	if (skipImageProcessing || !filePath) {
		return `<img src="${safeFallbackSrc}" alt="${safeAlt}" class="${safeClass}" style="${safeStyle}" ${fallbackAttrs} sizes="${safeSizes}" loading="${safeLoading}" fetchpriority="${safeFetchpriority}" decoding="${safeDecoding}" data-fallback-src="${safeFallbackSrc}" onerror="${fallbackOnError}">`;
	}

	if (typeof osCompat.availableParallelism !== "function") {
		return `<img src="${safeFallbackSrc}" alt="${safeAlt}" class="${safeClass}" style="${safeStyle}" ${fallbackAttrs} sizes="${safeSizes}" loading="${safeLoading}" fetchpriority="${safeFetchpriority}" decoding="${safeDecoding}" data-fallback-src="${safeFallbackSrc}" onerror="${fallbackOnError}">`;
	}

	// Memoize eleventy-img processing: same image+widths → same HTML skeleton.
	const parsedWidths = parseWidths(widths);
	const cacheKey = `${filePath}|${parsedWidths.join(",")}`;
	let pictureHtml = responsiveThumbCache.get(cacheKey);

	if (!pictureHtml) {
		const metadata = await Image(filePath, {
			widths: parsedWidths,
			formats: ["webp", "jpeg"],
			outputDir: "./.cache/thumbnails",
			urlPath: "/images/thumbnails",
			sharpOptions: {
				animated: true,
			},
		});

		pictureHtml = Image.generateHTML(
			metadata,
			{
				alt: "",
				class: "",
				sizes: "",
				loading: "lazy",
				fetchpriority: "low",
				decoding: "async",
				style: "",
				"data-fallback-src": "",
				onerror: "",
			},
			{
				whitespaceMode: "inline",
			}
		);
		responsiveThumbCache.set(cacheKey, pictureHtml);
	}

	// Patch the cached HTML skeleton with per-call attributes.
	return pictureHtml
		.replace(/alt=""/, `alt="${safeAlt}"`)
		.replace(/class=""/, `class="${safeClass}"`)
		.replace(/sizes=""/, `sizes="${safeSizes}"`)
		.replace(/loading="lazy"/, `loading="${safeLoading}"`)
		.replace(/fetchpriority="low"/, `fetchpriority="${safeFetchpriority}"`)
		.replace(/decoding="async"/, `decoding="${safeDecoding}"`)
		.replace(/style=""/, `style="${safeStyle}"`)
		.replace(/data-fallback-src=""/, `data-fallback-src="${safeFallbackSrc}"`)
		.replace(/onerror=""/, `onerror="${fallbackOnError}"`);
}

function createMemoizedRenderer(renderFn, maxEntries = 2000) {
	const cache = new Map();
	return (input) => {
		const key = String(input || "");
		if (cache.has(key)) return cache.get(key);
		const rendered = renderFn(key);
		cache.set(key, rendered);
		if (cache.size > maxEntries) cache.clear();
		return rendered;
	};
}


function archiveIssueSortKey(inputPath, url) {
	// Prefer the directory segment under `content/archives/`.
	// Examples:
	// - content/archives/08.3/index.njk  => major=8, minor=3
	// - content/archives/15/index.njk    => major=15, minor=0
	const raw =
		typeof inputPath === "string" && inputPath.includes("content/archives/")
			? inputPath.split("content/archives/")[1]?.split("/")[0]
			: null;
	const issue = (raw || "").trim().replace(/[^0-9.]/g, "");
	if (!issue) return { major: 0, minor: 0, issue: "", url: url || "" };
	const parts = issue.split(".");
	const major = Number.parseInt(parts[0] || "0", 10) || 0;
	const minor = Number.parseInt(parts[1] || "0", 10) || 0;
	return { major, minor, issue, url: url || "" };
}

// Table-of-contents sort key for one archive article. Ported verbatim from the twelve
// `{% set %}` statements `_includes/partials/archive_issue_toc.njk` used to run on all 831
// archive items for each of 68 issue pages. Behaviour must match exactly, including
// `String.replace` with a string pattern replacing only the first occurrence.
function archiveTocSortKey(data = {}) {
	const volume = String(data.volume ?? "").trim();
	const issue = String(data.issue ?? "").trim();
	const article = String(data.article_number ?? "").trim();

	const volumeKey = volume ? volume.padStart(2, "0") : "99";
	const issueKey = issue ? issue.padStart(2, "0") : "99";
	const articleKey = article ? article.padStart(2, "0") : "99";

	const firstPage = String(data.pages ?? "").split("-")[0].trim();
	const pagesNumber = firstPage.replace("S", "").replace("s", "").replace("P", "").replace("p", "").trim();
	const fallbackKey = String(data.sort_id || pagesNumber || "999999").padStart(6, "0");

	return volumeKey + issueKey + articleKey + fallbackKey;
}

// Favicons are served from files.jcrt.org — no local generation needed.

function isPublishedItem(data = {}, runMode = process.env.ELEVENTY_RUN_MODE) {
	// Explicit publish flag has highest priority.
	if (data.published === false) return false;
	if (data.published === true) return true;
	// Keep existing draft behavior for build mode.
	if (data.draft === true && runMode === "build") return false;
	return true;
}

/** @param {import("@11ty/eleventy").UserConfig} eleventyConfig */
// Pagefind indexes the HTML under _site. Only elements inside [data-pagefind-body] are indexed,
// so the Google verification file (no such element) never enters the index; nothing needs to
// be hidden from it. Do not rename files under _site here: Eleventy is still finishing writes.
//
// Its cost is reading and parsing HTML, not indexing (measured: marking pages ignorable saved
// nothing; leaving them out of the file glob halved the run). The ~1,450 taxonomy *term* pages
// (one tag / keyword / category each) are lists of articles the index already holds, so they
// are left out. Letter-index pages (names of one to three characters) and every other section
// stay in. The glob is built from the output directory, so a new section is indexed by default.
const TAXONOMY_DIRS = ["tags", "religioustheory/categories"];
function pagefindGlob() {
	const parts = ["*.html"];
	const dirsIn = (dir) => fs.readdirSync(`_site/${dir}`, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => (dir === "." ? e.name : `${dir}/${e.name}`));
	const visit = (dir) => {
		for (const sub of dirsIn(dir)) {
			if (TAXONOMY_DIRS.includes(sub)) {
				parts.push(`${sub}/*.html`, `${sub}/{?,??,???}/**/*.html`);
			} else if (TAXONOMY_DIRS.some((t) => t.startsWith(`${sub}/`))) {
				parts.push(`${sub}/*.html`);
				visit(sub);
			} else {
				parts.push(`${sub}/**/*.html`);
			}
		}
	};
	visit(".");
	return `{${parts.join(",")}}`;
}

async function runPagefind(onReading) {
	const { createIndex, close } = await import("pagefind");
	const check = ({ errors }) => {
		if (errors.length) throw new Error(`Pagefind: ${errors.join("; ")}`);
	};
	try {
		const created = await createIndex({
			forceLanguage: "en",
			rootSelector: "[data-pagefind-body]",
			excludeSelectors: [".tag-list", "aside", "[data-pagefind-ignore]", ".keywords", ".categories"],
		});
		check(created);
		const added = created.index.addDirectory({ path: "_site", glob: pagefindGlob() });
		onReading?.();
		check(await added);
		check(await created.index.writeFiles({ outputPath: "_site/pagefind" }));
	} finally {
		await close();
	}
}

export default async function (eleventyConfig) {
	// Pages without a date take it from Git. The default is when the file was created on disk,
	// which in a GitHub build is the build time, so every such page changed on every deploy.
	// One `git log` for all of src: Eleventy's own "git Last Modified" starts Git once per page.
	const gitDates = new Map();
	let gitDate;
	const gitLog = execFileSync("git", ["-c", "core.quotePath=off", "log", "--no-renames", "--format=@%at", "--name-only", "--", "src"], { encoding: "utf8", maxBuffer: 2 ** 28 });
	for (const line of gitLog.split("\n")) {
		if (/^@\d+$/.test(line)) gitDate = new Date(Number(line.slice(1)) * 1000).toISOString();
		else if (line && !gitDates.has(line)) gitDates.set(line, gitDate);
	}
	eleventyConfig.addDateParsing(function (date) {
		const file = this.page.inputPath;
		if (!date && !/\d{4}-\d{2}-\d{2}/.test(file) && fs.existsSync(file)) {
			return gitDates.get(path.posix.normalize(file)) ?? "git Last Modified";
		}
	});
	// Performance optimizations
	eleventyConfig.setQuietMode(!process.env.DEBUG?.includes("Benchmark"));

	// Add Luxon-powered date filter for Nunjucks
	eleventyConfig.addFilter("luxonDate", function(dateObj, format = "yyyy-MM-dd", zone = TIME_ZONE) {
		if (!dateObj) return "";
		let dt;
		if (dateObj instanceof Date) {
			dt = DateTime.fromJSDate(dateObj, { zone });
		} else if (typeof dateObj === "string") {
			dt = DateTime.fromISO(dateObj, { zone });
		} else {
			return String(dateObj);
		}
		if (!dt.isValid) return "";
		return dt.toFormat(format);
	});
	
	// `modified:` in front matter replaces `date`, so the shown date, every collection
	// sort, feeds and sitemaps all follow the edit date. Uses gray-matter's own js-yaml
	// (v4; the top-level one is v5) so parsing is otherwise unchanged.
	const frontMatterYaml = createRequire(require.resolve("@11ty/gray-matter"))("js-yaml");
	eleventyConfig.setFrontMatterParsingOptions({
		engines: {
			yaml: (str) => {
				const data = frontMatterYaml.load(str);
				if (data?.modified) data.date = data.modified;
				return data;
			},
		},
	});

	eleventyConfig.addDateParsing(function (dateValue) {
		let localDate;
		if (dateValue instanceof Date) {
			localDate = DateTime.fromJSDate(dateValue, { zone: "utc" }).setZone(TIME_ZONE, { keepLocalTime: true });
		} else if (typeof dateValue === "string") {
			const trimmedDate = dateValue.trim();
			const isIsoLike = /^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(trimmedDate);
			if (!isIsoLike) return undefined;
			localDate = DateTime.fromISO(trimmedDate, { zone: TIME_ZONE });
		}
		if (localDate?.isValid === false) {
			throw new Error(
				`Invalid \`date\` value (${dateValue}) is invalid for ${this.page.inputPath}: ${localDate.invalidReason}`
			);
		}
		return localDate;
	});

	eleventyConfig.addPlugin(pluginFilters);
	const isLeanBuild = Boolean(process.env.LEAN_BUILD);
	const isLocalBuild = process.env.LOCAL_BUILD === "1";
	const isBenchMode = process.env.BENCH_11TY === "1";
	const benchIssue = String(process.env.BENCH_ISSUE || "24.2").trim();
	const siteBaseUrl = getSiteUrlFromMetadata();
	eleventyConfig.addGlobalData("isLeanBuild", isLeanBuild);
	// Versioned pagefind bundle path so a pagefind upgrade changes asset URLs
	// and bypasses stale CDN copies of pagefind.js (scripts/xmit/jcrt.mjs makes the copy).
	// Read directly: the pagefind package's "exports" map hides package.json.
	eleventyConfig.addGlobalData(
		"pagefindVersion",
		JSON.parse(fs.readFileSync(path.join(process.cwd(), "node_modules", "pagefind", "package.json"), "utf8")).version,
	);
	eleventyConfig.addGlobalData("isBenchMode", isBenchMode);
	eleventyConfig.addGlobalData("benchIssue", benchIssue);

	if (isBenchMode) {
		const archivesRoot = path.join(process.cwd(), "src", "content", "archives");
		try {
			const issueDirs = fs
				.readdirSync(archivesRoot, { withFileTypes: true })
				.filter((d) => d.isDirectory())
				.map((d) => d.name);
			for (const issue of issueDirs) {
				if (issue !== benchIssue) {
					eleventyConfig.ignores.add(`archives/${issue}/**`);
				}
			}
		} catch {
			// Ignore if archives root is not readable.
		}
		eleventyConfig.ignores.add("blog/**");
		eleventyConfig.ignores.add("religioustheory/**");
		eleventyConfig.ignores.add("feed/**");
	}
	if (process.env.USE_LATEST_ISSUE === "1") {
		const archivesRoot = path.join(process.cwd(), "src", "content", "archives");
		let latestIssue = "";
		try {
			const issueDirs = fs
				.readdirSync(archivesRoot, { withFileTypes: true })
				.filter((d) => d.isDirectory())
				.map((d) => d.name)
				.filter((name) => /^\d+(?:\.\d+)?$/.test(name))
				.sort((a, b) => {
					const aKey = archiveIssueSortKey(`content/archives/${a}/index.njk`, "");
					const bKey = archiveIssueSortKey(`content/archives/${b}/index.njk`, "");
					return (bKey.major + bKey.minor / 10) - (aKey.major + aKey.minor / 10);
				});
			latestIssue = issueDirs[0] || "";
		} catch {
			// Ignore if archives root is not readable.
		}
		if (latestIssue) {
			eleventyConfig.addPreprocessor("latest-issue-scope", "*", (data) => {
				const inputPath = String(data?.page?.inputPath || "").replaceAll("\\", "/");
				const marker = "/content/";
				const idx = inputPath.indexOf(marker);
				const rel = idx >= 0 ? inputPath.slice(idx + marker.length) : "";
				if (!rel) return;
				if (rel === "archives/index.njk") return;
				if (rel.startsWith("archives/")) {
					if (rel.startsWith(`archives/${latestIssue}/`)) return;
					return false;
				}
			});
		}
	}
	// HTML minification removed — the regex-based transform added per-page
	// overhead across 2,000+ pages.
	// Single HTML pass. Eleventy charges every addTransform a full string copy and
	// an async boundary per page; at ~7,000 pages that overhead dwarfs the regex
	// work these two do, so they share one transform. Order is unchanged:
	// alt attributes first (its fallback reads the original first <h1>), then h1 demotion.
	eleventyConfig.addTransform("jcrt-html", function (content, outputPath) {
		if (!outputPath || !outputPath.endsWith(".html") || typeof content !== "string") {
			return content;
		}
		return demoteRedundantH1s(ensureImageAltAttributes(content, outputPath));
	});

	// Citations and favicons are on files.jcrt.org — no eleventy.before work needed.

	// Removed manual authors.json loading. Eleventy will auto-load _data/authors.yaml and _data/authors.json as global data.
	eleventyConfig.addPreprocessor("drafts", "*", (data) => {
		if (!isPublishedItem(data)) return false;
	});
	if (isBenchMode) {
		eleventyConfig.addPreprocessor("bench-scope", "*", (data) => {
			const inputPath = String(data?.page?.inputPath || "").replaceAll("\\", "/");
			const marker = "/content/";
			const idx = inputPath.indexOf(marker);
			const rel = idx >= 0 ? inputPath.slice(idx + marker.length) : "";
			if (!rel) return;

			if (rel.startsWith("blog/")) return false;
			if (rel.startsWith("religioustheory/")) return false;
			if (rel.startsWith("authors/")) return false;
			if (rel.startsWith("feed/")) return false;

			if (rel.startsWith("archives/")) {
				const keepExact = new Set([
					"archives/index.njk",
				]);
				if (keepExact.has(rel)) return;
				if (rel.startsWith(`archives/${benchIssue}/`)) return;
				return false;
			}
		});
	}
	if (isLocalBuild) {
		eleventyConfig.addPreprocessor("local-build-scope", "*", (data) => {
			const inputPath = String(data?.page?.inputPath || "").replaceAll("\\", "/");
			return ["/content/archives/", "/content/blog/", "/content/religioustheory/posts/"].some((segment) => inputPath.includes(segment)) ? false : undefined;
		});
	}
	if (isLeanBuild) {
		const leanSkippedInputs = new Set([
			"tags/keyword-pages.njk",
			"religioustheory/category-pages.njk",
			"sitemap.xml.njk",
			"sitemaps/keywords/keywords-sitemap.xml.njk",
			"sitemaps/religioustheory/religioustheory-sitemap.xml.njk",
			"feed/firehose.njk",
			"feed/religioustheory/feed.xml.njk",
			"feed/feed.xml.njk",
			"feed/feed.rss.njk",
			"feed/twtxt.txt.njk",
		]);
		eleventyConfig.addPreprocessor("lean-build-scope", "*", (data) => {
			const inputPath = String(data?.page?.inputPath || "").replaceAll("\\", "/");
			const marker = "/content/";
			const idx = inputPath.indexOf(marker);
			const rel = idx >= 0 ? inputPath.slice(idx + marker.length) : "";
			if (leanSkippedInputs.has(rel)) return false;
		});
	}
	
	// dev mode
	if (process.env.QUICK_DEV) {
		const { rememberDependencies } = await import("./src/_config/rememberDependencies.js");
		rememberDependencies();
		eleventyConfig.addPreprocessor("collections", "limit-dev", (collections) => {
			const folders = ["archives", "blog", "religioustheory"];
			folders.forEach((name) => {
				if (collections[name]) collections[name] = collections[name].slice(0, 5);
			});

			if (collections.all) {
				Object.keys(collections).forEach((tagName) => {
					if (Array.isArray(collections[tagName])) {
						collections[tagName] = collections[tagName].slice(0, 5);
					}
				});
			}
		});
		console.log("🚀 QUICK_DEV MODE: Active (Everything limited to 5)");
		console.log("🔗 Open: http://localhost:4000");
	}

	// Pagefind runs once in `npm run build` (after `_site` is built).
	// standardSiteRecords.yaml is one flat map of ~1,850 paths. As a plain object Eleventy freezes
	// it and, in --incremental, wraps it in a read-tracking Proxy; every paginated page then pays
	// an Object.isFrozen walk of all its keys per data read (measured: 1.5 ms each, ~0.9 s per
	// save, ~3.8 s of the first dev build). A class instance is passed through as is.
	class PathLookup {}
	eleventyConfig.addDataExtension("yaml,yml", (contents, filePath) => {
		const data = yaml.load(contents);
		return filePath.endsWith("standardSiteRecords.yaml") ? Object.assign(new PathLookup(), data) : data;
	});
	// Assets (docs, PDFs, citations) are served via files.jcrt.org
	// through the redirects in public/_redirects.
	// Copy the entire public/ tree (including favicon.ico, .well-known, sitemaps, etc.)
	// so nothing in public/ is accidentally omitted from _site/.
	eleventyConfig
		.addPassthroughCopy({ "src/public": "." })
		.addPassthroughCopy({ "src/css/bs.css": "css/bs.css" });
	// Thumbnails generated by eleventy-img are cached in .cache/thumbnails
	// and copied into _site so they are served directly (before proxy rules).
	eleventyConfig.addPassthroughCopy({ ".cache/thumbnails": "images/thumbnails" });
	// Passthrough runs before templates render, so thumbnails first generated in this run
	// would otherwise only reach _site on the next build.
	eleventyConfig.on("eleventy.after", ({ dir }) => {
		if (fs.existsSync(".cache/thumbnails")) {
			fs.cpSync(".cache/thumbnails", `${dir.output}/images/thumbnails`, { recursive: true });
		}
	});

	eleventyConfig.addWatchTarget("src/css/**/*.css");

	// The sidebar is driven entirely by `metadata.sidebar.*` global data — it has no
	// per-page inputs, and hashing the rendered `<section id="sidebar-container">` across a
	// 300-page sample yields exactly one distinct rendering. Rendering it once and reusing
	// the string skips ~7,000 redundant passes over ensureImage/preferWebp/imageAttrs/iconId,
	// and makes it structurally impossible for the sidebar to drift between pages.
	let memoizedSidebar = null;
	eleventyConfig.addShortcode("sidebar", function () {
		if (memoizedSidebar !== null) return memoizedSidebar;
		if (!this.env || typeof this.env.render !== "function") {
			throw new Error(
				"sidebar shortcode: Nunjucks environment unavailable; cannot render partials/sidebar.njk"
			);
		}
		memoizedSidebar = this.env.render("partials/sidebar.njk", this.ctx);
		return memoizedSidebar;
	});

	// Same contract as `sidebar` above: `partials/head_static.njk` holds the part of the
	// <head> that is constant for a whole build (favicons, site-wide alternate/sitemap
	// links, the critical + typography <style> blocks and the versioned CSS links). It was
	// ~105 of seo.njk's 470 lines, re-evaluated on all ~7,000 pages. If you add a per-page
	// variable to that partial, this memoization will serve stale markup to every page.
	let memoizedHeadStatic = null;
	eleventyConfig.addShortcode("headStatic", function () {
		if (memoizedHeadStatic !== null) return memoizedHeadStatic;
		if (!this.env || typeof this.env.render !== "function") {
			throw new Error(
				"headStatic shortcode: Nunjucks environment unavailable; cannot render partials/head_static.njk"
			);
		}
		memoizedHeadStatic = this.env.render("partials/head_static.njk", this.ctx);
		return memoizedHeadStatic;
	});

	eleventyConfig.addShortcode("button", (label, href, variant = "primary") => {
		const safeLabel = escapeHtmlAttr(label);
		const safeHref = escapeHtmlAttr(href);
		const safeVariant = String(variant || "primary").replace(/[^a-z0-9-]/gi, "") || "primary";
		return `<a href="${safeHref}" class="btn btn-${safeVariant} rounded-pill px-4" aria-label="${safeLabel}">${safeLabel}</a>`;
	});

	eleventyConfig.addPlugin(pluginSyntaxHighlight, {
		preAttributes: { tabindex: 0 },
	});
	// Icons are an inline SVG sprite (partials/icon-sprite.njk); the old @11ty/font-awesome
	// PostHTML transform was 57s / 82% of the build. HTML transforms stay expensive at this
	// page count, so none of Eleventy's optional HTML plugins are enabled.
	const md = new markdownIt({
		html: true,
		breaks: true,
		linkify: true,
	});

	let options = {
		html: true,
		breaks: true,
		linkify: true,
		permalink: true,
		typographer: true,
		permalinkClass: "direct-link",
		permalinkSymbol: "#",
	};

	let markdownLib = markdownIt(options)
		.use(markdownItFootnote);
	eleventyConfig.setLibrary("md", markdownLib);
	eleventyConfig.amendLibrary("md", (mdLib) => {
		const slugifyFilter = eleventyConfig.getFilter("slugify");
		const slugifyCache = new Map();
		const cachedSlugify = (text) => {
			const key = String(text || "");
			if (slugifyCache.has(key)) return slugifyCache.get(key);
			const value = slugifyFilter(key);
			slugifyCache.set(key, value);
			if (slugifyCache.size > 10000) slugifyCache.clear();
			return value;
		};
		mdLib.use(markdownItAnchor, {
			permalink: markdownItAnchor.permalink.ariaHidden({
				placement: "after",
				class: "header-anchor",
				symbol: "",
				ariaHidden: false,
			}),
			level: [1, 2, 3, 4],
			slugify: cachedSlugify,
		});

		const setTokenAttrIfMissing = (token, name, value) => {
			if (!token || !name) return;
			const current = token.attrGet(name);
			if (current !== null && current !== undefined && String(current).trim() !== "") return;
			token.attrSet(name, value);
		};

		const defaultImageRule =
			mdLib.renderer.rules.image ||
			((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

		mdLib.renderer.rules.image = (tokens, idx, options, env, self) => {
			const token = tokens[idx];
			setTokenAttrIfMissing(token, "loading", "lazy");
			setTokenAttrIfMissing(token, "decoding", "async");
			return defaultImageRule(tokens, idx, options, env, self);
		};
	});
	eleventyConfig.addPlugin(pluginTOC, {
		tags: ["h2", "h3", "h4", "h5"],
		id: "toci",
		class: "list-group",
		ul: true,
		flat: true,
		wrapper: "div",
	});

	eleventyConfig.addFilter("authorSlug", authorSlug);
	eleventyConfig.addFilter("splitAuthors", splitAuthors);

	// Convert FA class like "fa-brands fa-facebook" → symbol ID "fa-facebook"
	eleventyConfig.addFilter("iconId", function (faClass) {
		if (!faClass) return "";
		const parts = (faClass || "").trim().split(/\s+/);
		return parts.find(p => p.startsWith("fa-") && !["fa-solid","fa-brands","fa-regular","fa-light","fa-thin","fa-duotone"].includes(p)) || parts[parts.length - 1] || "";
	});

	// Prefix local asset paths with files_url for CDN-direct serving
	// Absolutize an asset path for contexts that require a full URL (og:image,
	// twitter:image, JSON-LD logos). Assets with a local copy under public/ are served
	// from this origin, so they must be absolutized against the site URL — pointing them
	// at the CDN would advertise a host that no longer holds the canonical copy.
	eleventyConfig.addFilter("assetUrl", function (value) {
		if (!value) return value;
		const src = String(value).trim();
		if (!src || src === "null" || src === "undefined") return src;
		if (/^(https?:)?\/\//i.test(src) || src.startsWith("data:")) return src;
		const withLeadingSlash = src.startsWith("/") ? src : `/${src}`;
		const base = resolveImagePath(src) ? siteBaseUrl : siteFilesUrl;
		return `${base}${withLeadingSlash}`;
	});

	eleventyConfig.addFilter("xmlEscape", function (value) {
		if (value === null || value === undefined) return "";
		return String(value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;");
	});
	// Parse "123-456" page range into {start, end}
	eleventyConfig.addFilter("parsePageRange", parsePageRange);
	eleventyConfig.addFilter("jsonLd", jsonLd);
	let bibliographyIndex;
	const getBibliography = () => (bibliographyIndex ||= loadBibliography());
	eleventyConfig.on("eleventy.before", async ({ runMode, outputMode }) => {
		bibliographyIndex = null;
		const production = runMode === "build" && outputMode === "fs";
		cacheFrontMatterForBuild(production || "watch");
		if (!production) return;
		const [{ ensureNanoids }, { pre }] = await Promise.all([
			import("./scripts/generate-nanoids.mjs"),
			import("./scripts/check.mjs"),
		]);
		ensureNanoids({ check: true });
		await pre(getBibliography());
	});

	// Production post-build, in-process (there is no separate orchestrator): purge + minify the
	// CSS, index with Pagefind, and run the three checks that read _site. The three are
	// independent, so they overlap. A throw here fails the Eleventy process (exit 1), which is
	// what gates the deploy. Dev/serve runs skip all of it.
	eleventyConfig.on("eleventy.after", async ({ runMode, outputMode }) => {
		if (runMode !== "build" || outputMode !== "fs") return;
		const started = Date.now();
		const timed = async (name, work) => {
			const t = Date.now();
			await work();
			return `${name} ${((Date.now() - t) / 1000).toFixed(1)}s`;
		};
		// Pagefind is a separate process, and the checks and the purge below are ~5 s of mostly
		// synchronous work on this thread: started together, Pagefind waited ~2 s just to be told
		// which directory to read. Hand it the directory first (measured on a clean _site, where
		// Pagefind is the longest step: 8.8 s -> 7.4 s for the three).
		let pagefindReading;
		const reading = new Promise((resolve) => (pagefindReading = resolve));
		const pagefind = timed("pagefind", () => runPagefind(pagefindReading));
		await Promise.race([reading, pagefind]);
		const [{ purgeFiles, optimizeFiles }, { sitemaps, oai, bibliography }] = await Promise.all([
			import("./scripts/css.mjs"),
			import("./scripts/check.mjs"),
		]);
		const times = await Promise.all([
			timed("css", async () => { await purgeFiles(); optimizeFiles(); }),
			pagefind,
			timed("checks", async () => { await sitemaps(); await oai([]); await bibliography([], getBibliography()); }),
		]);
		cacheFrontMatterForBuild(false);
		console.log(`[build] after Eleventy: ${times.join(" ∥ ")} (${((Date.now() - started) / 1000).toFixed(1)}s wall)`);
	});
	eleventyConfig.addFilter("bibliographyPage", (page, collections, title) =>
		bibliographyPage(getBibliography(), page, collections, title));
	eleventyConfig.addFilter("preferWebp", function (value) {
		if (!value) return value;
		const src = String(value);
		const m = src.match(/^([^?#]+)([?#].*)?$/);
		if (!m) return src;
		const pathname = m[1];
		const suffix = m[2] || "";
		if (!/\.(jpe?g|png)$/i.test(pathname)) return src;
		const webpPathname = pathname.replace(/\.(jpe?g|png)$/i, ".webp");
		if (!/^(https?:)?\/\//i.test(pathname) && !resolveImagePath(webpPathname)) return src;
		return webpPathname + suffix;
	});
	eleventyConfig.addFilter("ensureImage", function (value, fallback = "/images/jcrt-open-graph.webp") {
		// Resolve the fallback the same way as any other image: serve it from this origin
		// when a local copy exists, and only fall back to the CDN when it does not. This
		// used to hardcode the CDN, which meant the placeholder shown when an image fails
		// was itself hosted on the host whose outage caused the failure.
		const defaultImage = resolveServedImageUrl(fallback, "/images/jcrt-open-graph.webp");
		if (!value) return defaultImage;

		const src = String(value).trim();
		if (!src || src === "null" || src === "undefined") return defaultImage;
		if (/^(https?:)?\/\//i.test(src) || src.startsWith("data:")) return src;

		// If local file exists, use local path; otherwise use CDN URL
		if (resolveImagePath(src)) return src;
		return `${siteFilesUrl}${src.startsWith("/") ? "" : "/"}${src}`;
	});
	eleventyConfig.addShortcode("imageAttrs", function (src, fallbackWidth = 1200, fallbackHeight = 630) {
		const fallback = {
			width: Number.parseInt(fallbackWidth, 10) || 1200,
			height: Number.parseInt(fallbackHeight, 10) || 630,
		};
		const cacheKey = `${src || ""}|${fallback.width}|${fallback.height}`;
		if (imageDimensionCache.has(cacheKey)) return imageDimensionCache.get(cacheKey);

		const filePath = resolveImagePath(src);
		const dims = filePath ? getImageDimensionsFromPath(filePath) : null;
		const width = dims?.width || fallback.width;
		const height = dims?.height || fallback.height;
		const attrs = `width="${width}" height="${height}"`;
		imageDimensionCache.set(cacheKey, attrs);
		return attrs;
	});
	eleventyConfig.addNunjucksAsyncShortcode(
		"responsiveThumb",
		async function (
			src,
			alt = "",
			className = "",
			sizes = "100vw",
			widths = "320,480,640",
			loading = "lazy",
			fetchpriority = "low",
			fallbackSrc = "/images/jcrt-open-graph.webp",
			style = ""
		) {
			return renderResponsiveThumb(src, {
				alt,
				className,
				sizes,
				widths,
				loading,
				fetchpriority,
				decoding: "async",
				fallbackSrc,
				style,
			});
		}
	);
	eleventyConfig.addFilter("htmlEntityDecode", function (value) {
		if (value === null || value === undefined) return "";
		let s = String(value);

		// Fast path for the common entities we see in URLs.
		s = s
			.replace(/&amp;/g, "&")
			.replace(/&lt;/g, "<")
			.replace(/&gt;/g, ">")
			.replace(/&quot;/g, '"')
			.replace(/&apos;/g, "'")
			.replace(/&#39;/g, "'");

		// Decode numeric entities.
		s = s
			.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
				try {
					return String.fromCodePoint(parseInt(hex, 16));
				} catch {
					return _;
				}
			})
			.replace(/&#([0-9]+);/g, (_, num) => {
				try {
					return String.fromCodePoint(parseInt(num, 10));
				} catch {
					return _;
				}
		});
		return s;
	});
	eleventyConfig.addFilter("stripQueryAndHash", function (value) {
		if (value === null || value === undefined) return "";
		const s = String(value).trim();
		if (!s) return s;
		return s.split("#")[0].split("?")[0];
	});

	eleventyConfig.addGlobalData("sitemapBaseUrl", () => siteBaseUrl);

	const authorLookupCache = new WeakMap();
	function getAuthorLookupMap(authorsCollection) {
		if (!Array.isArray(authorsCollection)) return null;

		let lookup = authorLookupCache.get(authorsCollection);
		if (lookup) return lookup;

		lookup = new Map();
		for (const author of authorsCollection) {
			if (!author) continue;
			const directKey = (author.data?.key || author.fileSlug || "").trim();
			if (directKey) lookup.set(directKey, author);

			const fileSlug = (author.fileSlug || "").trim();
			if (fileSlug) lookup.set(fileSlug, author);

			const name = (author.data?.name || author.data?.title || "").trim();
			const nameSlug = authorSlug(name);
			if (nameSlug) lookup.set(nameSlug, author);

			const keySlug = authorSlug(directKey);
			if (keySlug) lookup.set(keySlug, author);
		}

		authorLookupCache.set(authorsCollection, lookup);
		return lookup;
	}
	eleventyConfig.addFilter("getAuthorObj", (authorsCollection, authorKey) => {
		if (!authorKey || !authorsCollection) return null;
		const lookup = getAuthorLookupMap(authorsCollection);
		if (!lookup) return null;

		const rawKey = String(authorKey).trim();
		if (!rawKey) return null;

		return lookup.get(rawKey) || lookup.get(authorSlug(rawKey)) || null;
	});
	eleventyConfig.addCollection("authors", function (collectionApi) {
		return collectionApi
			.getFilteredByGlob("src/content/authors/*.md")
			.filter((item) => isPublishedItem(item?.data))
			.sort((a, b) => {
				const nameA = (a.data.name || a.data.title || "").toLowerCase();
				const nameB = (b.data.name || b.data.title || "").toLowerCase();
				return nameA.localeCompare(nameB);
			});
	});
	eleventyConfig.addCollection("theoryPosts", function(collectionApi) {
	  return collectionApi.getFilteredByGlob("src/content/religioustheory/**/*")
	    .filter(item => {
	      if (!isPublishedItem(item?.data)) return false;
	      const isRootIndex = item.inputPath.endsWith("religioustheory/index.html") || 
	                          item.inputPath.endsWith("religioustheory/index.njk") ||
	                          item.inputPath.endsWith("religioustheory/index.md");     
	      const validExtensions = [".md", ".njk", ".html"];
	      const isFile = validExtensions.some(ext => item.inputPath.endsWith(ext));
	      const hasTag = item.data.tags && item.data.tags.includes("theoryPosts");
	      return !isRootIndex && isFile && hasTag;
	    });
	});

	// Homepage "Recent News" strip: blog posts and Religious Theory posts interleaved,
	// newest first. Both are editorial short-form content, so the homepage treats them as
	// one stream; /archives/ articles stay out (they have their own section above).
	eleventyConfig.addCollection("homeNews", function (collectionApi) {
		const getTime = (item) => {
			const raw = item?.data?.date ?? item?.date;
			if (!raw) return 0;
			const d = raw instanceof Date ? raw : new Date(raw);
			const ms = d.getTime();
			return Number.isFinite(ms) ? ms : 0;
		};

		const blogPosts = collectionApi
			.getFilteredByGlob("src/content/blog/*.md")
			.filter((item) => isPublishedItem(item?.data));

		const theoryPosts = collectionApi
			.getFilteredByGlob("src/content/religioustheory/posts/*.md")
			.filter((item) => isPublishedItem(item?.data));

		return [...blogPosts, ...theoryPosts].sort((a, b) => getTime(b) - getTime(a));
	});

	// Archive PDFs, images, and binary assets are served from
	// files.jcrt.org via redirects — no passthrough copy needed.
	eleventyConfig.addCollection("archives", function (collectionApi) {
		if (isBenchMode) {
			return collectionApi
				.getFilteredByGlob(`src/content/archives/${benchIssue}/**/*.md`)
				.filter((item) => item.fileSlug !== "index" && isPublishedItem(item?.data));
		}
		return collectionApi
			.getFilteredByGlob("src/content/archives/**/*.md")
			.filter((item) => item.fileSlug !== "index" && isPublishedItem(item?.data));
	});

	eleventyConfig.addCollection("archivesToc", function (collectionApi) {
		const items = collectionApi
			.getAll()
			.filter((p) => {
				if (!isPublishedItem(p?.data)) return false;
				const ip = String(p?.inputPath || "");
				return /^\.\/src\/content\/archives\/[^/]+\/index\.(?:njk|md)$/.test(ip) && p?.url;
			})
			.map((p) => {
				const key = archiveIssueSortKey(p.inputPath, p.url);
				return { p, key };
			});

		items.sort((a, b) => {
			if (a.key.major !== b.key.major) return a.key.major - b.key.major;
			if (a.key.minor !== b.key.minor) return a.key.minor - b.key.minor;
			return String(a.key.url).localeCompare(String(b.key.url));
		});

		return items.map((x) => x.p);
	});

	// Articles bucketed by issue directory, so templates stop rescanning a whole collection
	// once per issue. `content/archives/index.njk` used to sort all ~2,000 entries of
	// collections.all per issue per page (~1.8M ops); `partials/archive_issue_toc.njk`
	// scanned all 831 archive items on each of 68 issue pages, recomputing the sort key for
	// the ~820 it then discarded.
	//
	// Keys match what both templates already derive: `./src/content/archives/<issue>/`.
	// getFilteredByGlob preserves collections.all ordering, so a template that stable-sorts
	// this bucket gets the same result as stable-sorting the full collection and filtering.
	eleventyConfig.addCollection("archiveArticlesByIssue", function (collectionApi) {
		const buckets = {};

		for (const item of collectionApi.getFilteredByGlob("src/content/archives/**/*.md")) {
			if (!isPublishedItem(item?.data)) continue;

			const inputPath = String(item?.inputPath || "");
			const lastSlash = inputPath.lastIndexOf("/");
			if (lastSlash < 0) continue;
			// Issue index pages are not articles; the templates excluded them inline.
			if (inputPath.slice(lastSlash + 1) === "index.md") continue;

			const dir = inputPath.slice(0, lastSlash + 1);
			(buckets[dir] ||= { articles: [], toc: [] }).articles.push(item);
		}

		// Two orders, because the two callers sort differently and the rendered output must
		// not shift. `articles` keeps collections.all order for `archives/index.njk`, which
		// applies its own `sort(…, 'data.articleNumber')`. `toc` is pre-sorted by the key
		// `archive_issue_toc.njk` used to rebuild per entry -- Nunjucks' sort compares with
		// `<`/`>` and is stable, so this matches it exactly.
		for (const bucket of Object.values(buckets)) {
			bucket.toc = bucket.articles
				.map((entry) => ({ entry, key: archiveTocSortKey(entry.data) }))
				.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
				.map((x) => x.entry);
		}

		return buckets;
	});

	eleventyConfig.addCollection("blog", function (collectionApi) {
		return collectionApi
			.getFilteredByGlob("src/content/blog/*.md")
			.filter((item) => isPublishedItem(item?.data))
			.sort((a, b) => b.date - a.date);
	});

	eleventyConfig.addCollection("feed", function (collectionApi) {
		const getDataDateMs = (item) => {
			const raw = item?.data?.date;
			if (!raw) return 0;
			const d = raw instanceof Date ? raw : new Date(raw);
			const ms = d.getTime();
			return Number.isFinite(ms) ? ms : 0;
		};
		const getSortTime = (item) => {
			const url = String(item?.url || "");
			const dataDateMs = getDataDateMs(item);
			if (url.startsWith("/archives/")) {
				if (dataDateMs > 0) return dataDateMs;
				const year = Number.parseInt(item?.data?.year, 10);
				if (Number.isFinite(year) && year > 0) return Date.UTC(year, 0, 1);
				return 0;
			}
			if (dataDateMs > 0) return dataDateMs;
			const d = item?.date;
			if (!(d instanceof Date)) return 0;
			const ms = d.getTime();
			return Number.isFinite(ms) ? ms : 0;
		};

		const getSourcePriority = (item) => {
			const url = String(item?.url || "");
			if (url.startsWith("/archives/")) return 0;
			if (url.startsWith("/blog/")) return 1;
			if (url.startsWith("/religioustheory/")) return 2;
			return 3;
		};

		const normalizeFeedItem = (item, fallbackTitle) => {
			const title = item?.data?.title ? String(item.data.title) : "";
			const sortMs = getSortTime(item);
			const normalizedDate =
				sortMs > 0
					? new Date(sortMs)
					: item?.date instanceof Date
						? item.date
						: new Date(0);
			// Feed titles are plain text. Copy rather than mutate: these items are
			// the shared collection objects, and stripping in place would strip
			// the emphasis out of every page that renders the same title.
			return {
				url: item?.url,
				date: normalizedDate,
				// Feed templates read the body after Eleventy renders the source page.
				get content() {
					return item.content ?? item.data.description ?? "";
				},
				data: {
					...(item?.data || {}),
					title: title.trim() ? stripMarkdown(title) : fallbackTitle,
				},
				inputPath: item?.inputPath,
				fileSlug: item?.fileSlug,
			};
		};

		const archives = collectionApi
			.getFilteredByGlob("src/content/archives/**/*.md")
			.filter((p) => p.fileSlug !== "index" && isPublishedItem(p?.data))
			.filter((p) => p?.url && p.url.startsWith("/archives/"))
			.filter((p) => !getBibliography().records[p.url]?.releaseDatePending);

		const blog = collectionApi
			.getFilteredByGlob("src/content/blog/*.md")
			.filter((p) => isPublishedItem(p?.data))
			.map((p) => {
				if (p?.url) return p;
				const slug =
					p?.fileSlug || path.basename(String(p?.inputPath || ""), path.extname(String(p?.inputPath || "")));
				return { ...p, url: `/blog/${slug}/` };
			});

		const religioustheory = [
			...collectionApi.getFilteredByGlob("src/content/religioustheory/posts/*.md"),
			...collectionApi.getFilteredByGlob("src/content/religioustheory/live/*.md"),
		]
			.filter((p) => isPublishedItem(p?.data))
			.filter((p) => p?.url && p.url.startsWith("/religioustheory/"));

		const byKey = new Map();
		for (const item of [...archives, ...blog, ...religioustheory]) {
			const key = item?.url || item?.inputPath;
			if (!key || byKey.has(key)) continue;
			byKey.set(key, item);
		}

		const newestFirst = [...byKey.values()]
			.sort((a, b) => {
				const timeDiff = getSortTime(b) - getSortTime(a);
				if (timeDiff !== 0) return timeDiff;
				const priorityDiff = getSourcePriority(a) - getSourcePriority(b);
				if (priorityDiff !== 0) return priorityDiff;
				return String(a?.url || "").localeCompare(String(b?.url || ""));
			})
			.slice(0, 200)
			.map((item) => normalizeFeedItem(item, item?.fileSlug || item?.url || "Untitled"));

		// Feed plugin template reverses the collection before rendering entries.
		return [...newestFirst].reverse();
	});
	const mdLib = markdownIt({
		html: true,
		breaks: true,
		linkify: true,
	});
	const renderMd = createMemoizedRenderer((content) => mdLib.render(content || ""));
	const renderMarkdownify = createMemoizedRenderer((content) => md.render(content));
	eleventyConfig.addFilter("md", (content) => renderMd(content || ""));
	// Inline markdown in titles: `mdInline` for display (mark it `| safe`),
	// `stripMd` for <title>, meta tags, feeds, sitemaps and citation records.
	eleventyConfig.addFilter("mdInline", (content) => renderInlineMarkdown(content));
	eleventyConfig.addFilter("stripMd", (content) => stripMarkdown(content));
	eleventyConfig.addFilter("markdownify", (content) => {
		if (!content) return "";
		return renderMarkdownify(content);
	});

	// creativitas code

	if (!isBenchMode) {
		eleventyConfig.addPlugin(feedPlugin, {
			type: "atom",
			outputPath: "/feed/feed.xml",
			templateData: {
				eleventyNavigation: {
					key: "Feed",
					order: 10,
				},
			},
			collection: {
				name: "feed",
				limit: 50,
			},
			metadata: {
				language: "en",
				title: "Editorial",
				subtitle: "Editorial 11ty.",
				base: siteBaseUrl,
				author: {
					name: "Editorial Board of JCRT",
				},
			},
		});

		eleventyConfig.addPlugin(feedPlugin, {
			type: "rss",
			outputPath: "/feed/feed.rss",
			templateData: {
				eleventyNavigation: {
					key: "Feed (RSS)",
					order: 11,
				},
			},
			collection: {
				name: "feed",
				limit: 50,
			},
			metadata: {
				language: "en",
				title: "Editorial",
				subtitle: "Editorial 11ty.",
				base: siteBaseUrl,
				author: {
					name: "Editorial Board of JCRT",
				},
			},
		});
	}
	eleventyConfig.watchIgnores.add("errors.txt");
	eleventyConfig.ignores.add("_drafts/**");
	eleventyConfig.ignores.add("submissions/**");
	eleventyConfig.ignores.add("**/* copy.md");
}

export const config = {
	markdownTemplateEngine: "njk",

	htmlTemplateEngine: "njk",

	dir: {
		input: "src/content",
		includes: "../_includes", // default: "_includes" (`input` relative)
		data: "../_data", // default: "_data" (`input` relative)
	},
};
