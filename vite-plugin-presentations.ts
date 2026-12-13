import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

export type PresentationManifestEntry = {
	id: string;
	/** slide file paths relative to public/, optionally with "#<slides>" */
	slides: string[];
};

const byName = (a: string, b: string) =>
	a.localeCompare(b, undefined, { numeric: true });

/**
 * Every sub-directory of public/ is a presentation:
 * - normal: its .md files, sorted by file name
 * - virtual: a presentation.json listing slide files (see resolveVirtual)
 * The list is exposed as /presentations.json (served in dev, emitted on build).
 */
export function presentations(): Plugin {
	const publicDir = path.resolve(__dirname, "public");

	function scan(): PresentationManifestEntry[] {
		return fs
			.readdirSync(publicDir, { withFileTypes: true })
			.filter((d) => d.isDirectory())
			.map((d) => {
				const dir = path.join(publicDir, d.name);
				const json = path.join(dir, "presentation.json");
				const slides = fs.existsSync(json)
					? resolveVirtual(publicDir, d.name, json)
					: fs
							.readdirSync(dir)
							.filter((f) => f.endsWith(".md"))
							.sort(byName)
							.map((f) => `${d.name}/${f}`);
				return { id: d.name, slides };
			})
			.filter((p) => p.slides.length > 0)
			.sort((a, b) => a.id.localeCompare(b.id));
	}

	return {
		name: "presentations-manifest",
		configureServer(server) {
			server.middlewares.use("/presentations.json", (_req, res) => {
				res.setHeader("Content-Type", "application/json");
				res.end(JSON.stringify(scan()));
			});
		},
		generateBundle() {
			this.emitFile({
				type: "asset",
				fileName: "presentations.json",
				source: JSON.stringify(scan()),
			});
		},
	};
}

/**
 * presentation.json: { "slides": [ ... ] }, entries in order, paths relative
 * to the presentation directory:
 *   "intro.md"                          one file
 *   "../react_powerworkshop/0010*.md"   "*" matches within the file name
 *   "../react_powerworkshop/0002004.md#2"   only slide 2 of the file
 *   "../x/0003001.md#1-3,5"             slide ranges, 1-based
 *   "!../react_powerworkshop/0010001.md"    removes earlier matches
 */
function resolveVirtual(publicDir: string, id: string, json: string): string[] {
	const { slides = [] } = JSON.parse(fs.readFileSync(json, "utf8")) as {
		slides?: string[];
	};
	const out: string[] = [];
	for (const raw of slides) {
		const exclude = raw.startsWith("!");
		const [pattern, sel] = (exclude ? raw.slice(1) : raw).split("#");
		const rel = path.posix.normalize(path.posix.join(id, pattern));
		if (rel.startsWith("..")) throw new Error(`${json}: ${raw} leaves public/`);
		const dir = path.posix.dirname(rel);
		const name = path.posix.basename(rel);
		let files = [rel];
		if (name.includes("*")) {
			const re = new RegExp(
				`^${name.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`,
			);
			files = fs
				.readdirSync(path.join(publicDir, dir))
				.filter((f) => f.endsWith(".md") && re.test(f))
				.sort(byName)
				.map((f) => `${dir}/${f}`);
		} else if (!exclude && !fs.existsSync(path.join(publicDir, rel))) {
			throw new Error(`${json}: ${raw} not found`);
		}
		if (exclude) {
			const drop = new Set(files);
			for (let i = out.length - 1; i >= 0; i--)
				if (drop.has(out[i].split("#")[0])) out.splice(i, 1);
		} else out.push(...files.map((f) => (sel ? `${f}#${sel}` : f)));
	}
	return out;
}
