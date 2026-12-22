import fs from "node:fs";
import path from "node:path";

import { stripMarkdown } from "../_config/markdownTitle.js";
import { explicitArchivePublicationDate } from "../_config/bibliography.js";
import { oncePerParse, readFrontMatter, readYaml as readYamlFile } from "../../scripts/lib/frontmatter.mjs";
import { walkFiles, isMarkdown } from "../../scripts/lib/walk.mjs";
import { NON_ARTICLE_SLUGS, archiveIssueIndexPath, normalizePath, normalizeUrl } from "../../scripts/lib/paths.mjs";
const ROOT = process.cwd();
const CONTENT_DIR = path.join(ROOT, "src", "content");
const METADATA_FILE = path.join(ROOT, "src", "_data", "metadata.yaml");

const walkMarkdown = (dir) => walkFiles(dir, { match: isMarkdown });

function stripHtml(value) {
	return String(value || "")
		.replace(/<[^>]*>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function markdownToPlainText(value) {
	return stripHtml(value)
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/^#{1,6}\s+/gm, "")
		.replace(/^[>\-*+]\s+/gm, "")
		.replace(/[*_~]{1,3}/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

// The slowest part of this file (~0.5 s for all bodies); see oncePerParse.
const bodyText = ({ body }) => markdownToPlainText(body);

function contentPath(prefix, slug, data) {
	if (typeof data.permalink === "string" && data.permalink.startsWith("/")) {
		return normalizePath(data.permalink);
	}
	return normalizePath(`${prefix}/${data.slug || slug}/`);
}

function normalizeDate(value) {
	if (!value) return "";
	const date =
		value instanceof Date
			? value
			: typeof value === "number"
				? new Date(value)
				: typeof value === "string"
					? new Date(value)
					: typeof value?.toISOString === "function"
						? new Date(value.toISOString())
						: new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return date.toISOString();
}

function normalizeTags(value) {
	const raw = Array.isArray(value) ? value : String(value || "").split(",");
	return [...new Set(raw.map((item) => String(item || "").trim()).filter(Boolean))];
}

function isPublished(data) {
	return data?.published !== false && data?.draft !== true;
}

function readMetadata() {
	const metadata = readYamlFile(METADATA_FILE);
	const standardConfig = metadata.standard_site || {};
	const siteUrl = normalizeUrl(standardConfig.url || metadata.url, "https://jcrt.org");
	const filesUrl = normalizeUrl(metadata.files_url || "https://files.jcrt.org", "https://files.jcrt.org");
	return {
		metadata,
		standardConfig,
		siteUrl,
		filesUrl,
		publicationSite: String(standardConfig.publication_at_uri || "").trim() || siteUrl,
	};
}

function readIssueMetadata(issueSlug, cache) {
	if (cache.has(issueSlug)) return cache.get(issueSlug);
	const issuePath = archiveIssueIndexPath(path.join(CONTENT_DIR, "archives"), issueSlug);
	if (!fs.existsSync(issuePath)) {
		cache.set(issueSlug, {});
		return {};
	}
	const { data } = readFrontMatter(issuePath);
	cache.set(issueSlug, data || {});
	return cache.get(issueSlug);
}

function archivePdfUrl(filesUrl, issueSlug, pdf) {
	const fileName = String(pdf || "").trim();
	if (!fileName || !fileName.toLowerCase().endsWith(".pdf")) return "";
	if (/^https:\/\//i.test(fileName)) return fileName;
	if (/^https?:\/\//i.test(fileName)) return "";
	const cleanFileName = fileName.replace(/^\/+/, "");
	return `${filesUrl}/archives/${issueSlug}/${cleanFileName}`;
}

function documentRecord({ site, path: documentPath, title, description, publishedAt, updatedAt, tags, textContent, pdfUrl }) {
	const record = {
		$type: "site.standard.document",
		site,
		path: documentPath,
		title,
		publishedAt,
	};
	if (description) record.description = description;
	if (updatedAt && updatedAt !== publishedAt) record.updatedAt = updatedAt;
	if (tags?.length) record.tags = tags;
	if (textContent) record.textContent = textContent;
	if (pdfUrl) record.pdfUrl = pdfUrl;
	return record;
}

function archiveDocuments(publicationSite, filesUrl) {
	const archivesRoot = path.join(CONTENT_DIR, "archives");
	const issueCache = new Map();
	return walkMarkdown(archivesRoot)
		.map((filePath) => {
			const rel = path.relative(archivesRoot, filePath);
			const parts = rel.split(path.sep);
			if (parts.length < 2) return null;
			const issueSlug = parts[0];
			const slug = path.basename(filePath, ".md");
			if (!issueSlug.includes(".") || NON_ARTICLE_SLUGS.has(slug.toLowerCase())) return null;

			const parsed = readFrontMatter(filePath);
			const { data } = parsed;
			if (!isPublished(data)) return null;

			const issueData = readIssueMetadata(issueSlug, issueCache);
			const explicitDate = explicitArchivePublicationDate(data, issueData);
			// Standard.site requires a complete timestamp.
			if (explicitDate && explicitDate.length < 10) return null;
			const publishedAt = normalizeDate(data.date) || normalizeDate(issueData.date) || normalizeDate(explicitDate || (data.year ? `${data.year}-01-01` : ""));
			const title = stripMarkdown(String(data.title || slug).trim());
			const description = stripHtml(data.description || data.abstract || "");

			return documentRecord({
				site: publicationSite,
				path: `/archives/${issueSlug}/${slug}/`,
				title,
				description,
				publishedAt,
				updatedAt: normalizeDate(data.updated || data.modified || data.lastmod),
				tags: normalizeTags(data.keywords),
				textContent: oncePerParse(parsed, bodyText),
				pdfUrl: archivePdfUrl(filesUrl, issueSlug, data.pdf),
			});
		})
		.filter(Boolean);
}

function blogDocuments(publicationSite) {
	return walkMarkdown(path.join(CONTENT_DIR, "blog"))
		.map((filePath) => {
			const slug = path.basename(filePath, ".md");
			const parsed = readFrontMatter(filePath);
			const { data } = parsed;
			if (!isPublished(data)) return null;
			const publishedAt = normalizeDate(data.date);
			return documentRecord({
				site: publicationSite,
				path: contentPath("/blog", slug, data),
				title: stripMarkdown(String(data.title || slug).trim()),
				description: stripHtml(data.description || data.excerpt || data.abstract || ""),
				publishedAt,
				updatedAt: normalizeDate(data.updated || data.modified || data.lastmod),
				tags: normalizeTags(data.tags),
				textContent: oncePerParse(parsed, bodyText),
			});
		})
		.filter(Boolean);
}

function theoryDocuments(publicationSite, filesUrl) {
	return ["posts", "live"].flatMap((directory) =>
		walkMarkdown(path.join(CONTENT_DIR, "religioustheory", directory)).map((filePath) => {
			const slug = path.basename(filePath, ".md");
			const parsed = readFrontMatter(filePath);
			const { data } = parsed;
			if (!isPublished(data)) return null;
			const publishedAt = normalizeDate(data.date);
			return documentRecord({
				site: publicationSite,
				path: contentPath(`/religioustheory/${directory}`, slug, data),
				title: stripMarkdown(String(data.title || slug).trim()),
				description: stripHtml(data.description || data.excerpt || data.abstract || ""),
				publishedAt,
				updatedAt: normalizeDate(data.updated || data.modified || data.lastmod),
				tags: normalizeTags([...(normalizeTags(data.categories)), ...(normalizeTags(data.tags))]),
				textContent: oncePerParse(parsed, bodyText),
				pdfUrl: String(data.pdf || "").trim() ? `${filesUrl}/religioustheory/${String(data.pdf).trim()}` : "",
			});
		}),
	).filter(Boolean);
}

function authorDocuments(publicationSite) {
	return walkMarkdown(path.join(CONTENT_DIR, "authors"))
		.map((filePath) => {
			const slug = path.basename(filePath, ".md");
			const parsed = readFrontMatter(filePath);
			const { data } = parsed;
			if (!isPublished(data)) return null;
			const publishedAt = normalizeDate(data.date) || normalizeDate("1999-01-01");
			const title = stripMarkdown(String(data.title || data.name || slug).trim());
			const description = stripHtml(data.description || data.bio || "");
			return documentRecord({
				site: publicationSite,
				path: `/authors/${data.slug || slug}/`,
				title,
				description,
				publishedAt,
				updatedAt: normalizeDate(data.updated || data.modified || data.lastmod),
				tags: normalizeTags(["author", ...(normalizeTags(data.tags))]),
				textContent: oncePerParse(parsed, ({ body }) => markdownToPlainText(body || data.bio || description)),
			});
		})
		.filter(Boolean);
}

function byPathThenDate(a, b) {
	return String(a.path).localeCompare(String(b.path)) || String(a.publishedAt).localeCompare(String(b.publishedAt));
}

// ponytail: see _data/tagIndex.js — freezing lets Eleventy's Merge skip the
// per-template deep copy of this ~12MB record set.
export default function standardSite() {
	return Object.freeze(buildStandardSite());
}

function buildStandardSite() {
	const { metadata, standardConfig, siteUrl, filesUrl, publicationSite } = readMetadata();
	const name = String(standardConfig.name || "The Journal for Cultural and Religious Theory").trim();
	const description = String(standardConfig.description || metadata.description || "").trim();
	const publication = {
		$type: "site.standard.publication",
		name,
		url: siteUrl,
		description,
	};
	if (standardConfig.did) publication.did = String(standardConfig.did).trim();
	if (standardConfig.publication_at_uri) publication.atUri = String(standardConfig.publication_at_uri).trim();

	const documents = [
		...archiveDocuments(publicationSite, filesUrl),
		...authorDocuments(publicationSite),
		...blogDocuments(publicationSite),
		...theoryDocuments(publicationSite, filesUrl),
	]
		.filter((record) => record.publishedAt)
		.sort(byPathThenDate);

	return {
		enabled: Boolean(standardConfig.enabled),
		publication,
		documents,
		manifest: {
			$type: "site.standard.manifest",
			publication,
			documentCount: documents.length,
			documents: documents.map((record) => ({
				path: normalizePath(record.path),
				title: record.title,
				publishedAt: record.publishedAt,
				...(record.pdfUrl ? { pdfUrl: record.pdfUrl } : {}),
			})),
		},
	};
}
