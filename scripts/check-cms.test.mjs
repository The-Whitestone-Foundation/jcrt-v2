import test from "node:test";
import assert from "node:assert/strict";
import { cmsProblems } from "./check.mjs";

const fields = [
	{ name: "title", type: "string", required: true },
	{ name: "volume", type: "number" },
	{ name: "season", type: "select", options: { values: ["fall", { value: "w", label: "Winter" }] } },
	{ name: "keywords", type: "string", list: true },
	{ name: "menu", type: "object", fields: [{ name: "items", type: "object", list: true, fields: [{ name: "url", type: "string" }] }] },
];

test("a top-level undeclared key is kept by merge; one inside a list item is lost", () => {
	const { lost, blocked } = cmsProblems({ title: "A", nanoid: "x", menu: { extra: 1, items: [{ url: "/", icon: "y" }] } }, fields);
	assert.deepEqual(lost, ["menu.items[].icon"]);
	assert.deepEqual(blocked, []);
});

test("values the editor would refuse to save are reported", () => {
	assert.deepEqual(cmsProblems({ title: "A", volume: "24", season: "w", keywords: ["1942"] }, fields).blocked, []);
	assert.equal(cmsProblems({ volume: "x", season: "Spring", keywords: [1942] }, fields).blocked.length, 4);
});
