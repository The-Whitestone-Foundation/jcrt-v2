const slugOf = (term) => term.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const newestFirst = (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0) || a.title.localeCompare(b.title);

/**
 * One keyword list for the archive (front matter `keywords`), Religious Theory and the blog
 * (front matter `tags`). A keyword shared by two or more articles gets a page at /tags/<slug>/.
 * A keyword with one article is an entry on its letter page, linked straight to that article.
 * scripts/xmit/fix-jcrt.py keeps /archives/keywords/ and /religioustheory/tags/ working.
 */
export function unifiedKeywords(...domains) {
	const bySlug = new Map();
	const slugs = new Map();
	for (const { map } of domains) {
		for (const [term, posts] of Object.entries(map)) {
			const slug = slugOf(term);
			slugs.set(term, slug);
			if (!bySlug.has(slug)) bySlug.set(slug, { slug, label: term.replaceAll("-", " "), posts: new Map() });
			for (const post of posts) bySlug.get(slug).posts.set(post.url, post);
		}
	}
	const list = [...bySlug.values()]
		.map((keyword) => ({ ...keyword, posts: [...keyword.posts.values()].sort(newestFirst) }))
		.sort((a, b) => a.slug.localeCompare(b.slug));

	const groups = new Map();
	const urlBySlug = new Map();
	for (const keyword of list) {
		const letter = /^[0-9]/.test(keyword.slug) ? "0-9" : keyword.slug[0].toUpperCase();
		if (!groups.has(letter)) groups.set(letter, []);
		groups.get(letter).push(keyword);
		urlBySlug.set(keyword.slug, keyword.posts.length > 1 ? `/tags/${keyword.slug}/` : `/tags/${letter.toLowerCase()}/#${keyword.slug}`);
	}
	return {
		list,
		shared: list.filter((keyword) => keyword.posts.length > 1),
		letters: [...groups].map(([letter, keywords]) => ({ letter, keywords })),
		urls: Object.fromEntries([...slugs].map(([term, slug]) => [term, urlBySlug.get(slug)])),
	};
}
