#!/usr/bin/env node
//
// generate-nanoids.mjs — ensure every content page carries a stable nanoid on
// line 2 of its front matter. New ids use the configured default length.
//
//   node scripts/generate-nanoids.mjs            bulk: fill every content/**/*.md
//                                                that is missing an id
//   node scripts/generate-nanoids.mjs --staged   only fill git-staged content md,
//                                                then re-stage them (pre-commit hook)
//   node scripts/generate-nanoids.mjs --check     report missing ids / duplicates and
//                                                exit non-zero; write nothing (CI guard)
//
// Existing ids are never changed, so ids are permanent once committed. New ids
// are deduped against every id already in use across content/.
//
// Ordering (bulk mode): content/index.md receives the first id, then the
// remaining files are processed by folder, alphabetically.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { nanoid } from "nanoid";
import { walkFiles, isMarkdown } from "./lib/walk.mjs";

// Id length, repo-wide. The default nanoid alphabet is URL-safe (A-Za-z0-9_-, 64 symbols);
// 64^7 ≈ 4.4e12, and new ids are deduped against every id in use, so a repeat is impossible.
const NANOID_SIZE = 7;
const newNanoid = () => nanoid(NANOID_SIZE);

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_DIR = path.join(REPO_ROOT, "src", "content");

const walk = (dir) => walkFiles(dir, { match: isMarkdown });

// Inspect the front matter block for a nanoid key.
//   hasFrontmatter — the file opens with a `---` fenced block
//   nanoidLine     — 0-based index of the `nanoid:` line, or null if absent
//   value          — the current id (quotes stripped), or "" if the key is empty
function inspect(lines) {
	if ((lines[0] ?? "").replace(/\r$/, "") !== "---") {
		return { hasFrontmatter: false, nanoidLine: null, value: "" };
	}
	let fmEnd = -1;
	for (let i = 1; i < lines.length; i++) {
		if (lines[i].replace(/\r$/, "") === "---") {
			fmEnd = i;
			break;
		}
	}
	if (fmEnd === -1) return { hasFrontmatter: false, nanoidLine: null, value: "" };
	for (let i = 1; i < fmEnd; i++) {
		const m = lines[i].match(/^nanoid:\s*(.*)$/);
		if (m) {
			const value = m[1].trim().replace(/^["']|["']$/g, "").trim();
			return { hasFrontmatter: true, nanoidLine: i, value };
		}
	}
	return { hasFrontmatter: true, nanoidLine: null, value: "" };
}

// content/index.md first, then everything else by folder, alphabetically.
function order(files) {
	const rel = (f) => path.relative(CONTENT_DIR, f);
	const index = files.filter((f) => rel(f) === "index.md");
	const rest = files
		.filter((f) => rel(f) !== "index.md")
		.sort((a, b) => rel(a).localeCompare(rel(b), "en"));
	return [...index, ...rest];
}

function stagedContentMd() {
	const res = spawnSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACM"], {
		cwd: REPO_ROOT,
		encoding: "utf8",
	});
	return new Set(
		String(res.stdout || "")
			.split(/\r?\n/)
			.map((s) => s.trim())
			.filter((p) => p.startsWith("src/content/") && p.endsWith(".md"))
			.map((p) => path.join(REPO_ROOT, p)),
	);
}

export function ensureNanoids({ check = false, staged = false } = {}) {
	if (!fs.existsSync(CONTENT_DIR)) {
		throw new Error(`[nanoids] content dir not found: ${CONTENT_DIR}`);
	}

	const allFiles = walk(CONTENT_DIR);

	// Build the in-use id set across ALL content (needed for dedupe even in
	// --staged mode) and flag any duplicates already committed.
	const used = new Set();
	const duplicates = [];
	const missingIds = new Map();
	for (const file of allFiles) {
		const lines = fs.readFileSync(file, "utf8").split("\n");
		const info = inspect(lines);
		const { value } = info;
		if (!value) {
			missingIds.set(file, { lines, info });
			continue;
		}
		if (used.has(value)) duplicates.push({ file, value });
		else used.add(value);
	}

	let targets = [...missingIds.keys()];
	if (staged) {
		const stagedFiles = stagedContentMd();
		targets = targets.filter((file) => stagedFiles.has(file));
	}

	const assigned = [];
	const missing = [];
	const noFrontmatter = [];

	for (const file of order(targets)) {
		const { lines, info } = missingIds.get(file);
		if (!info.hasFrontmatter) {
			noFrontmatter.push(file);
			continue;
		}

		if (check) {
			missing.push(file);
			continue;
		}

		let id;
		do {
			id = newNanoid();
		} while (used.has(id));
		used.add(id);

		if (info.nanoidLine !== null) {
			lines[info.nanoidLine] = `nanoid: "${id}"`;
		} else {
			lines.splice(1, 0, `nanoid: "${id}"`); // line 2, just after the opening ---
		}
		fs.writeFileSync(file, lines.join("\n"));
		assigned.push({ file, id });
	}

	const rel = (f) => path.relative(REPO_ROOT, f);
	for (const d of duplicates) console.warn(`[nanoids] DUPLICATE id ${d.value} -> ${rel(d.file)}`);
	for (const f of noFrontmatter) console.warn(`[nanoids] no front matter, skipped: ${rel(f)}`);

	if (check) {
		for (const f of missing) console.error(`[nanoids] MISSING nanoid: ${rel(f)}`);
		if (missing.length || duplicates.length) {
			throw new Error(
				`[nanoids] check failed: ${missing.length} missing, ${duplicates.length} duplicate(s). ` +
					`Run \`npm run nanoids:generate\` and commit the result.`,
			);
		}
		console.log(`[nanoids] check passed: all content pages have a unique id (new ids use ${NANOID_SIZE} characters).`);
		return;
	}

	if (staged && assigned.length) {
		spawnSync("git", ["add", "--", ...assigned.map((a) => rel(a.file))], {
			cwd: REPO_ROOT,
			stdio: "inherit",
		});
	}

	for (const a of assigned) console.log(`[nanoids] ${a.id}  ${rel(a.file)}`);
	console.log(
		`[nanoids] assigned ${assigned.length} id(s); ${used.size} total in use` +
			(duplicates.length ? `; ${duplicates.length} duplicate(s) need attention` : ""),
	);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const flags = new Set(process.argv.slice(2));
	try {
		ensureNanoids({ check: flags.has("--check"), staged: flags.has("--staged") });
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
