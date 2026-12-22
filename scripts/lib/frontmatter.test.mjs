import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cacheFrontMatterForBuild, oncePerParse, parseFrontMatter, readFrontMatter, readYaml } from "./frontmatter.mjs";

test("no front matter: body is the whole source, data is empty", () => {
	const result = parseFrontMatter("# Just markdown\n");
	assert.equal(result.hasFrontMatter, false);
	assert.deepEqual(result.data, {});
	assert.equal(result.body, "# Just markdown\n");
	assert.equal(result.bodyStart, 0);
});

test("block, bodyStart and body reconstruct the original file byte for byte", () => {
	const source = "---\ntitle: One\nnanoid: \"abc\"\n---\nBody text\n";
	const { block, bodyStart, body, data } = parseFrontMatter(source);
	assert.equal(data.title, "One");
	assert.equal(source.slice(bodyStart), body);
	assert.equal(`---\n${block}\n---\n${body}`, source);
});

test("YAML scalars keep their types: folded titles, bare dates, booleans", () => {
	const { data } = parseFrontMatter("---\ntitle: >-\n  Folded\n  title\ndate:\npublished: false\nyear: 2004\n---\n");
	assert.equal(data.title, "Folded title");
	assert.equal(data.date, null);
	assert.equal(data.published, false);
	assert.equal(data.year, 2004);
});

test("malformed YAML never throws; repairKeys retries without the named lines", () => {
	const broken = "---\ntitle: Ok\natproto: at://x'y: [\n---\n";
	assert.deepEqual(parseFrontMatter(broken).data, {});
	assert.equal(parseFrontMatter(broken, { repairKeys: ["atproto"] }).data.title, "Ok");
});

test("readYaml returns the fallback and reports the error", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-"));
	const file = path.join(dir, "x.yaml");
	fs.writeFileSync(file, "a: 1\n");
	assert.deepEqual(readYaml(file), { a: 1 });
	let reported = null;
	assert.deepEqual(readYaml(path.join(dir, "missing.yaml"), { fallback: { none: true }, onError: (e) => (reported = e) }), { none: true });
	assert.ok(reported);
});

test("readFrontMatter shares reads within one build and refreshes for the next", (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-cache-"));
	t.after(() => {
		cacheFrontMatterForBuild(false);
		fs.rmSync(dir, { recursive: true });
	});
	const file = path.join(dir, "entry.md");
	fs.writeFileSync(file, "---\ntitle: First\n---\n");
	cacheFrontMatterForBuild(true);
	const first = readFrontMatter(file);
	fs.writeFileSync(file, "---\ntitle: Changed\n---\n");
	assert.equal(readFrontMatter(file), first);
	cacheFrontMatterForBuild(true);
	assert.equal(readFrontMatter(file).data.title, "Changed");
});

test("watch mode keeps an unchanged file's parse across builds and re-reads a changed one", (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-watch-"));
	t.after(() => {
		cacheFrontMatterForBuild(false);
		fs.rmSync(dir, { recursive: true });
	});
	const file = path.join(dir, "entry.md");
	fs.writeFileSync(file, "---\ntitle: First\n---\nbody");
	cacheFrontMatterForBuild("watch");
	const first = readFrontMatter(file);
	let computed = 0;
	const text = (parsed) => oncePerParse(parsed, ({ body }) => (computed += 1, body.toUpperCase()));
	assert.equal(text(first), "BODY");
	cacheFrontMatterForBuild("watch");
	assert.equal(readFrontMatter(file), first);
	assert.equal(text(readFrontMatter(file)), "BODY");
	assert.equal(computed, 1);
	fs.writeFileSync(file, "---\ntitle: Changed\n---\nlonger body");
	cacheFrontMatterForBuild("watch");
	assert.equal(readFrontMatter(file).data.title, "Changed");
	assert.equal(text(readFrontMatter(file)), "LONGER BODY");
});
