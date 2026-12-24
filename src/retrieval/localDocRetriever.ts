import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { ContextRetriever, KnowledgeChunk } from "../schema/context";

export interface LocalDocRetrieverOptions {
	docsDir: string;
	minScore?: number;
}

interface IndexedChunk {
	chunk: KnowledgeChunk;
	tokens: Set<string>;
}

const STOP_WORDS = new Set([
	"a", "an", "and", "are", "as", "at", "be", "but", "by", "can",
	"did", "do", "does", "for", "from", "had", "has", "have", "how",
	"i", "in", "is", "it", "me", "my", "no", "not", "of", "on", "or",
	"our", "so", "that", "the", "this", "to", "was", "we", "were",
	"what", "when", "where", "which", "who", "why", "will", "with", "you"
]);

function stemToken(token: string): string {
	if (token.length <= 4) return token;
	return token.replace(/(ing|ed|es|s)$/, "");
}

function tokenize(text: string): Set<string> {
	const words = text
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, " ")
		.split(/\s+/)
		.filter((w) => w.length > 1 && !STOP_WORDS.has(w)).map(stemToken)

	return new Set(words);
}

function splitIntoChunks(filename: string, raw: string): KnowledgeChunk[] {
	const baseName = path.basename(filename, path.extname(filename));
	const normalized = raw.replace(/\r\n/g, "\n").trim();
	if (!normalized) return [];

	const sections = normalized
		.split(/\n(?=#{2,3}\s)/)
		.map((s) => s.trim())
		.filter(Boolean);

	return sections.map((section, index) => {
		const lines = section.split("\n");
		const firstLine = lines[0]?.trim() ?? "";
		const hasHeading = /^#{1,3}\s+/.test(firstLine);
		const title = hasHeading
			? `${baseName} — ${firstLine.replace(/^#{1,3}\s+/, "")}`
			: baseName;
		const content = hasHeading ? lines.slice(1).join("\n").trim() : section;

		return {
			id: `${baseName}#${index}`,
			source: "doc",
			title,
			content: content || section
		};
	});
}

function scoreOverlap(queryTokens: Set<string>, chunkTokens: Set<string>): number {
	if (queryTokens.size === 0 || chunkTokens.size === 0) return 0;

	let matches = 0;
	for (const token of queryTokens) {
		if (chunkTokens.has(token)) matches++;
	}

	if (matches === 0) return 0;

	const queryCoverage = matches / queryTokens.size;
	const chunkCoverage = matches / chunkTokens.size;

	return 0.7 * queryCoverage + 0.3 * chunkCoverage;
}

export class LocalDocRetriever implements ContextRetriever {
	private readonly docsDir: string;
	private readonly minScore: number;
	private indexedChunks: IndexedChunk[] | null = null;

	constructor(options: LocalDocRetrieverOptions) {
		this.docsDir = options.docsDir;
		this.minScore = options.minScore ?? 0.12;
	}

	private async loadIndex(): Promise<IndexedChunk[]> {
		if (this.indexedChunks) return this.indexedChunks;

		let entries;
		try {
			entries = await readdir(this.docsDir, { withFileTypes: true });
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;

			if (code === "ENOENT") {
				throw new Error(`LocalDocRetriever docsDir not found: ${this.docsDir}`)
			}

			throw error;
		}

		const indexed: IndexedChunk[] = [];

		for (const entry of entries) {
			if (!entry.isFile() || !/\.(md|txt)$/i.test(entry.name)) continue;

			const fullPath = path.join(this.docsDir, entry.name);
			const raw = await readFile(fullPath, "utf-8");

			for (const chunk of splitIntoChunks(entry.name, raw)) {
				indexed.push({
					chunk,
					tokens: tokenize(`${chunk.title ?? ""} ${chunk.content}`)
				})
			}

		}

		this.indexedChunks = indexed;
		return indexed;
	}

	async retrieve(query: string, limit = 3): Promise<KnowledgeChunk[]> {
		if (limit <= 0) return [];

		const queryTokens = tokenize(query);
		if (queryTokens.size === 0) return [];

		const indexed = await this.loadIndex();

		return indexed
			.map(({ chunk, tokens }) => ({
				...chunk,
				score: scoreOverlap(queryTokens, tokens)
			}))
			.filter((chunk) => (chunk.score ?? 0) >= this.minScore)
			.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
			.slice(0, limit);
	}
}