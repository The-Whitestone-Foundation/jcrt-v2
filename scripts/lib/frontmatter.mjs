// Front matter and YAML helpers shared by scripts/ and _data/. One parser, one contract:
// parseFrontMatter always returns an object, never throws, and gives callers both the
// parsed data and the raw block/body offsets so they can rewrite a file without
// re-serialising YAML (generate-nanoids.mjs depends on that).
import fs from "node:fs";
import * as yaml from "js-yaml";

const FRONT_MATTER = /^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/;
let buildCache;
let watchCache;
const derived = new WeakMap();

// true: parses are shared by every caller in this build. "watch": also keep, from one build to
// the next, the parse of every file whose mtime and size are unchanged (a save re-reads one file,
// not 2,000). false: off.
export function cacheFrontMatterForBuild(enabled) {
	buildCache = enabled ? new Map() : undefined;
	watchCache = enabled === "watch" ? (watchCache ?? new Map()) : undefined;
}

// Standalone commands read fresh data on every call.
export function readFrontMatter(filePath) {
	const cached = buildCache?.get(filePath);
	if (cached) return cached;
	const stat = watchCache && fs.statSync(filePath);
	const kept = watchCache?.get(filePath);
	let parsed;
	if (kept && kept.mtimeMs === stat.mtimeMs && kept.size === stat.size) {
		parsed = kept.parsed;
	} else {
		parsed = parseFrontMatter(fs.readFileSync(filePath, "utf8"));
		watchCache?.set(filePath, { parsed, mtimeMs: stat.mtimeMs, size: stat.size });
	}
	buildCache?.set(filePath, parsed);
	return parsed;
}

/** Work derived from one parse (the plain text of a body), done once for as long as the parse is kept. */
export function oncePerParse(parsed, compute) {
	if (!derived.has(parsed)) derived.set(parsed, compute(parsed));
	return derived.get(parsed);
}

/**
 * @param {string} source  full file contents
 * @param {{ repairKeys?: string[] }} [options]  keys whose lines are stripped and the block
 *        re-parsed once if the YAML is malformed (used for a broken `atproto:` line)
 * @returns {{ hasFrontMatter: boolean, data: any, body: string, block: string, bodyStart: number }}
 */
export function parseFrontMatter(source, { repairKeys = [] } = {}) {
	const text = String(source ?? "");
	const match = text.startsWith("---") ? text.match(FRONT_MATTER) : null;
	if (!match) return { hasFrontMatter: false, data: {}, body: text, block: "", bodyStart: 0 };

	const block = match[1];
	let data = {};
	try {
		data = yaml.load(block) || {};
	} catch {
		if (repairKeys.length) {
			const stripped = block.replace(new RegExp(`^(?:${repairKeys.join("|")}):[^\\n]*(?:\\n|$)`, "gm"), "");
			try {
				data = yaml.load(stripped) || {};
			} catch {
				data = {};
			}
		}
	}
	return { hasFrontMatter: true, data, body: text.slice(match[0].length), block, bodyStart: match[0].length };
}

/** Load a YAML file; on any error call onError (if given) and return fallback. */
export function readYaml(filePath, { fallback = {}, onError } = {}) {
	try {
		return yaml.load(fs.readFileSync(filePath, "utf8")) || fallback;
	} catch (error) {
		if (onError) onError(error);
		return fallback;
	}
}
