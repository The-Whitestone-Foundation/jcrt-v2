import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { changedUrls, fingerprint, KEY } from "./indexnow.mjs";

test("added, edited and removed pages are announced, unchanged ones are not", () => {
	assert.deepEqual(changedUrls({ same: "1", edited: "1", removed: "1" }, { same: "1", edited: "2", added: "1" }), ["added", "edited", "removed"]);
});

test("only the page's own content counts as an edit", () => {
	const page = (main, footer) => `<body><main><p>${main}</p></main><footer>${footer}</footer></body>`;
	assert.equal(fingerprint(page("Text", "2026")), fingerprint(page("Text", "2027")));
	assert.notEqual(fingerprint(page("Text", "2026")), fingerprint(page("New text", "2026")));
	assert.notEqual(fingerprint(page('<a href="/a/">x</a>', "")), fingerprint(page('<a href="/b/">x</a>', "")));
});

test("the key file holds the key", () => {
	assert.equal(fs.readFileSync(new URL(`../src/public/${KEY}.txt`, import.meta.url), "utf8").trim(), KEY);
});
