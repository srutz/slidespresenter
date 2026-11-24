import { FileDown } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { isAgendaSlide } from "@/lib/presentations";
import { CodeBlock } from "./CodeBlock";

type Props = { id: string; slides: string[] | null };

/** Prints all slides (except the agenda) via the browser's "Save as PDF". */
export function PdfExport({ id, slides }: Props) {
	const [printing, setPrinting] = useState(false);

	useEffect(() => {
		if (!printing) return;
		document.documentElement.setAttribute("data-printing", "");
		const done = () => setPrinting(false);
		window.addEventListener("afterprint", done);
		// let images/mermaid render before the print dialog opens
		const t = setTimeout(() => window.print(), 1500);
		return () => {
			clearTimeout(t);
			window.removeEventListener("afterprint", done);
			document.documentElement.removeAttribute("data-printing");
		};
	}, [printing]);

	const base = `/${encodeURIComponent(id)}/`;
	return (
		<>
			<Button
				variant="ghost"
				size="icon"
				disabled={!slides || printing}
				onClick={() => setPrinting(true)}
				aria-label="Export PDF"
				title="Export PDF (without agenda)"
			>
				<FileDown />
			</Button>
			{printing &&
				slides &&
				createPortal(
					<div id="print-root">
						{slides
							.filter((s) => !isAgendaSlide(s))
							.map((s, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: static list
								<article key={i} className="slide print-slide">
									<ReactMarkdown
										remarkPlugins={[remarkGfm]}
										components={{ pre: CodeBlock }}
										rehypePlugins={[[rehypeHighlight, { detect: false }]]}
										urlTransform={(u) =>
											/^([a-z]+:|\/|#)/i.test(u) ? u : base + u.replace(/^\.\//, "")
										}
									>
										{s}
									</ReactMarkdown>
								</article>
							))}
					</div>,
					document.body,
				)}
		</>
	);
}
