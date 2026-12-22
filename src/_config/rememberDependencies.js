// Local server only. To decide what a saved file affects, Eleventy walks its whole dependency
// graph again for every page it might rebuild. The 1,343 pages of tags/keyword-pages.njk all
// depend on every article, so one save took over 20 seconds. This remembers each walk until the
// graph changes. Safe to delete if a later Eleventy version does this itself.
import { DepGraph } from "dependency-graph";

export function rememberDependencies() {
	const graph = DepGraph.prototype;
	if (graph.remembersDependencies) return;
	graph.remembersDependencies = true;
	const walks = new WeakMap();

	const { dependenciesOf, addDependency, removeDependency, removeNode } = graph;
	graph.dependenciesOf = function (node, leavesOnly) {
		if (!walks.has(this)) walks.set(this, new Map());
		const known = walks.get(this);
		const key = `${Boolean(leavesOnly)}:${node}`;
		if (!known.has(key)) known.set(key, dependenciesOf.call(this, node, leavesOnly));
		return known.get(key).slice();
	};
	graph.addDependency = function (from, to) {
		if (!this.outgoingEdges.get(from)?.includes(to)) walks.delete(this);
		return addDependency.call(this, from, to);
	};
	graph.removeDependency = function (from, to) {
		walks.delete(this);
		return removeDependency.call(this, from, to);
	};
	graph.removeNode = function (node) {
		walks.delete(this);
		return removeNode.call(this, node);
	};
}
