import { useEffect, useState } from "react";

export type Presentation = {
	/** directory name below public/ */
	id: string;
	/** slide files relative to public/, in order, optionally "#<slides>" */
	slides: string[];
};

export function fetchPresentations(): Promise<Presentation[]> {
	return fetch("/presentations.json").then((r) =>
		r.ok ? r.json() : Promise.reject(new Error(r.statusText)),
	);
}

/**
 * A file may contain several slides: each top-level heading ("# ...")
 * outside of a code fence starts a new slide.
 */
export function splitSlides(markdown: string): string[] {
	const slides: string[] = [];
	let current: string[] = [];
	let fence: string | null = null;
	const flush = () => {
		const text = current.join("\n").trim();
		if (text) slides.push(text);
		current = [];
	};
	for (const line of markdown.split(/\r?\n/)) {
		const m = line.match(/^\s*(```+|~~~+)/);
		if (m) {
			if (!fence) fence = m[1][0];
			else if (m[1][0] === fence) fence = null;
		}
		if (!fence && /^# /.test(line)) flush();
		current.push(line);
	}
	flush();
	return slides;
}

/** "1-3,5" -> 0-based indices; keeps those of `slides` (all if empty). */
export function selectSlides(slides: string[], sel?: string): string[] {
	if (!sel) return slides;
	const keep = new Set<number>();
	for (const part of sel.split(",")) {
		const [a, b = a] = part.split("-").map((n) => Number(n.trim()));
		for (let i = a; i <= b; i++) keep.add(i - 1);
	}
	return slides.filter((_, i) => keep.has(i));
}

/** Makes relative image URLs absolute against the file's directory. */
export function rebaseUrls(markdown: string, dir: string): string {
	const base = `/${dir.split("/").map(encodeURIComponent).join("/")}/`;
	const fix = (u: string) =>
		/^([a-z]+:|\/|#)/i.test(u) ? u : base + u.replace(/^\.\//, "");
	let fence: string | null = null;
	return markdown
		.split("\n")
		.map((line) => {
			const m = line.match(/^\s*(```+|~~~+)/);
			if (m) {
				if (!fence) fence = m[1][0];
				else if (m[1][0] === fence) fence = null;
				return line;
			}
			if (fence) return line;
			return line
				.replace(/(!\[[^\]]*\]\(\s*)([^)\s]+)/g, (_, pre, u) => pre + fix(u))
				.replace(/(<img\b[^>]*\bsrc=["'])([^"']+)/gi, (_, pre, u) => pre + fix(u));
		})
		.join("\n");
}

/** Loads all files of a presentation and returns its slides in order. */
export function useSlides(p: Presentation | null) {
	const [loaded, setLoaded] = useState<{ id: string; slides: string[] } | null>(
		null,
	);

	useEffect(() => {
		if (!p) return;
		let cancelled = false;
		Promise.all(
			p.slides.map((entry) => {
				const [file, sel] = entry.split("#");
				const dir = file.slice(0, file.lastIndexOf("/"));
				return fetch(`/${file.split("/").map(encodeURIComponent).join("/")}`)
					.then((r) => (r.ok ? r.text() : Promise.reject()))
					.then((t) => selectSlides(splitSlides(rebaseUrls(t, dir)), sel))
					.catch(() => [`**Error loading ${file}**`]);
			}),
		).then((parts) => {
			if (!cancelled) setLoaded({ id: p.id, slides: parts.flat() });
		});
		return () => {
			cancelled = true;
		};
	}, [p]);

	return p && loaded?.id === p.id ? loaded.slides : null;
}

export type TocNode = {
	title: string;
	/** 0-based index of the slide containing the heading */
	slide: number;
	level: number;
	children: TocNode[];
	/** chapter entry generated from the common title prefix, not a heading */
	synthetic?: boolean;
};

const stripInline = (s: string) =>
	s
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/[`*_~]/g, "")
		.trim();

/** Builds a hierarchical table of contents from the headings of all slides. */
export function buildToc(slides: string[]): TocNode[] {
	const roots: TocNode[] = [];
	const stack: TocNode[] = [];
	slides.forEach((slide, slideIndex) => {
		let fence: string | null = null;
		for (const line of slide.split(/\r?\n/)) {
			const f = line.match(/^\s*(```+|~~~+)/);
			if (f) {
				if (!fence) fence = f[1][0];
				else if (f[1][0] === fence) fence = null;
				continue;
			}
			if (fence) continue;
			const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
			if (!m) continue;
			const node: TocNode = {
				title: stripInline(m[2]),
				slide: slideIndex,
				level: m[1].length,
				children: [],
			};
			while (stack.length && stack[stack.length - 1].level >= node.level)
				stack.pop();
			(stack.length ? stack[stack.length - 1].children : roots).push(node);
			stack.push(node);
		}
	});
	return groupChapters(mergeSameTitle(roots));
}

/** Consecutive top-level headings with an identical title become one entry. */
function mergeSameTitle(nodes: TocNode[]): TocNode[] {
	const out: TocNode[] = [];
	for (const n of nodes) {
		const prev = out[out.length - 1];
		if (prev && prev.title === n.title) prev.children.push(...n.children);
		else out.push({ ...n, children: [...n.children] });
	}
	return out;
}

// "2.1 React Einführung / Überblick" -> number "2.1", chapter, rest
// "21.7.1 Next.js / Rendering / CSR" -> three-part number adds a subchapter
const CHAPTER_RE = /^(\d+(?:\.\d+){0,2})\s+(.+?)\s+\/\s+(.+)$/;
// unnumbered: "React Patterns / P1 - Foo" -> chapter, rest
const TOPIC_RE = /^(.+?)\s+\/\s+(.+)$/;

/**
 * Top-level titles of the form "<n.m> <Chapter> / <Title>" are grouped below
 * a synthetic "<n> <Chapter>" entry (even when interrupted by other entries)
 * and shortened to "<n.m> <Title>". Unnumbered "<Topic> / <Title>" entries are
 * grouped below "<Topic>" (an existing heading of that name is reused).
 */
function groupChapters(nodes: TocNode[]): TocNode[] {
	const out: TocNode[] = [];
	const numbered = new Map<string, TocNode>();
	for (const n of nodes) {
		const m = n.title.match(CHAPTER_RE);
		if (m) {
			const parts = m[1].split(".");
			const key = `${parts[0]} ${m[2]}`;
			const rest = m[3].split(/\s+\/\s+/);
			// "<a.b.c> <Chap> / <Sub> / <Title>" nests below "<a.b> <Sub>"
			const sub = parts.length === 3 && rest.length > 1 ? rest[0] : null;
			const item = { ...n, title: `${m[1]} ${rest[rest.length - 1]}` };
			let group = numbered.get(key);
			if (!group) {
				group = {
					title: key,
					slide: n.slide,
					level: 0,
					children: [],
					synthetic: true,
				};
				numbered.set(key, group);
				out.push(group);
			}
			if (sub) {
				const subKey = `${key}|${parts[1]} ${sub}`;
				let g = numbered.get(subKey);
				if (!g) {
					g = {
						title: `${parts[0]}.${parts[1]} ${sub}`,
						slide: n.slide,
						level: 0,
						children: [],
						synthetic: true,
					};
					numbered.set(subKey, g);
					group.children.push(g);
				}
				g.children.push(item);
			} else group.children.push(item);
			continue;
		}
		const t = n.title.match(TOPIC_RE);
		if (t) {
			const prev = out[out.length - 1];
			if (prev && prev.title === t[1] && !numbered.has(t[1])) {
				prev.children.push({ ...n, title: t[2] });
				continue;
			}
			out.push({
				title: t[1],
				slide: n.slide,
				level: 0,
				children: [{ ...n, title: t[2] }],
				synthetic: true,
			});
			continue;
		}
		out.push(n);
	}
	return out;
}

/** A slide whose first heading starts with "Agenda". */
export function isAgendaSlide(slide: string): boolean {
	const m = slide.match(/^#{1,6}\s+(.+)$/m);
	return !!m && /^agenda\b/i.test(m[1].trim());
}
