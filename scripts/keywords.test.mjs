import assert from "node:assert/strict";
import test from "node:test";
import { unifiedKeywords } from "../src/_config/keywords.js";

test("keywords from every section merge into one list, and only shared ones get a page", () => {
	const a = { url: "/archives/1.1/a/", title: "A", date: "2001-01-01" };
	const b = { url: "/religioustheory/posts/b/", title: "B", date: "2020-01-01" };
	const { shared, urls, letters } = unifiedKeywords(
		{ map: { "slavoj-zizek": [a], once: [a] } },
		{ map: { "slavoj-žižek": [a, b], "1968": [b] } },
	);
	assert.deepEqual(shared.map((k) => [k.slug, k.posts.map((p) => p.title)]), [["slavoj-zizek", ["B", "A"]]]);
	assert.equal(urls["slavoj-žižek"], "/tags/slavoj-zizek/");
	assert.equal(urls.once, "/tags/o/#once");
	assert.equal(urls["1968"], "/tags/0-9/#1968");
	assert.deepEqual(letters.map((l) => l.letter), ["0-9", "O", "S"]);
});
