// Markdown twin of every HTML page, written by jcrt.mjs to `<path>index.md`.
//
// It has its own URL on purpose. Content-negotiating on the page's URL gave the HTML and the
// Markdown one Cloudflare cache key, and browsers were served raw Markdown on /archives/25.2/.
// Discovery is the `<link rel="alternate" type="text/markdown">` in _includes/partials/seo.njk.

function decodeEntities(value) {
	return String(value || "")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&apos;/gi, "'")
		.replace(/&#39;/g, "'")
		.replace(/&#160;/gi, " ");
}

function stripTags(value) {
	return decodeEntities(value).replace(/<[^>]+>/g, "");
}

function inlineMarkdown(value) {
	let output = String(value || "");
	output = output.replace(/<a\b[^>]*href=(['"])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi, (_match, _quote, href, text) => {
		const label = inlineMarkdown(text);
		return label ? `[${label}](${href})` : href;
	});
	output = output.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_match, _tag, text) => `**${inlineMarkdown(text)}**`);
	output = output.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_match, _tag, text) => `*${inlineMarkdown(text)}*`);
	output = output.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_match, text) => `\`${stripTags(text).trim()}\``);
	output = output.replace(/<img\b[^>]*alt=(['"])(.*?)\1[^>]*>/gi, (_match, _quote, alt) => (alt ? `![${decodeEntities(alt)}]` : ""));
	output = output.replace(/<br\b[^>]*\/?>(?![^<]*>)/gi, "\n");
	return stripTags(output).replace(/\s+/g, " ").trim();
}

function markdownizeBlocks(html) {
	let output = String(html || "");

	output = output.replace(/<!--[\s\S]*?-->/g, "");
	output = output.replace(/<(script|style|noscript|template|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
	output = output.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_match, text) => {
		const code = decodeEntities(text.replace(/<code\b[^>]*>|<\/code>/gi, "").replace(/<[^>]+>/g, "")).trimEnd();
		return "\n\n```\n" + code + "\n```\n\n";
	});
	output = output.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_match, level, text) => `\n\n${"#".repeat(Number(level))} ${inlineMarkdown(text)}\n\n`);
	output = output.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_match, text) => `\n\n${inlineMarkdown(text)}\n\n`);
	output = output.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_match, text) => {
		const lines = inlineMarkdown(text)
			.split(/\n+/)
			.map((line) => line.trim())
			.filter(Boolean)
			.map((line) => `> ${line}`);
		return lines.length ? `\n\n${lines.join("\n")}\n\n` : "";
	});
	output = output.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_match, text) => `\n- ${inlineMarkdown(text)}\n`);
	output = output.replace(/<\/(?:ul|ol|div|section|article|main|header|footer|nav|aside|figure|figcaption|details|summary|table|thead|tbody|tfoot|tr|td|th)>/gi, "\n");
	output = output.replace(/<br\b[^>]*\/?>(?![^<]*>)/gi, "\n");
	output = output.replace(/<hr\b[^>]*\/?>(?![^<]*>)/gi, "\n\n---\n\n");
	output = output.replace(/<img\b[^>]*>/gi, (imageTag) => {
		const altMatch = imageTag.match(/\balt=(['"])(.*?)\1/i);
		const srcMatch = imageTag.match(/\bsrc=(['"])(.*?)\1/i);
		const altText = decodeEntities(altMatch?.[2] || "").trim();
		const src = decodeEntities(srcMatch?.[2] || "").trim();
		if (!src && !altText) return "";
		if (altText && src) return `![${altText}](${src})`;
		if (src) return `![](${src})`;
		return altText;
	});
	output = output.replace(/<[^>]+>/g, "");
	output = decodeEntities(output);
	output = output.replace(/[ \t]+\n/g, "\n");
	output = output.replace(/\n{3,}/g, "\n\n");
	return output.trim();
}

export default function toMarkdown(html) {
	const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
	return `${markdownizeBlocks(bodyMatch ? bodyMatch[1] : html)}\n`;
}
