import { SEARCH_LIMIT, type SearchDoc, type SearchHit } from './search.ts';

/**
 * Full-text index for the timeline (about 27,000 short Japanese texts), built in the browser on
 * the first search. It replaced MiniSearch in 2026-12: that built a radix tree of every bigram,
 * which took seconds on a phone. Results and order are the same (BM25+, every term required).
 * Measurements: docs/search-performance.md
 *
 * Imported by the search worker only, so the character table below never runs on the main thread.
 */

/** BM25+ parameters (the MiniSearch defaults) */
const K = 1.2;
const B = 0.7;
const D = 0.5;

const SEPARATOR = 0;
const ALPHANUMERIC = 1;
const OTHER = 2;

/** Kind of every UTF-16 code unit: a table lookup is much faster than a regex per text */
const KIND = Uint8Array.from({ length: 0x10000 }, (_, code) => {
	const char = String.fromCharCode(code);
	if (/[a-z0-9]/.test(char)) return ALPHANUMERIC;
	return /[\s、。・「」（）()!?！？:：;；,.]/.test(char) ? SEPARATOR : OTHER;
});

/**
 * An alphanumeric word is kept as a string. Everything else is a character bigram packed into
 * one number (first code unit * 0x10000 + second), because number keys make the index about
 * three times faster to build than two-character strings. A one-character run is its code unit.
 */
export type Token = string | number;

/** Runs of alphanumerics are one word; other runs (CJK etc.) are split into character bigrams. */
export function tokenize(text: string): Token[] {
	const s = text.toLowerCase();
	const tokens: Token[] = [];
	let i = 0;
	while (i < s.length) {
		const start = i;
		const kind = KIND[s.charCodeAt(i++)];
		if (kind === SEPARATOR) continue;
		while (i < s.length && KIND[s.charCodeAt(i)] === kind) i++;
		if (kind === ALPHANUMERIC) {
			tokens.push(s.slice(start, i));
		} else if (i - start === 1) {
			tokens.push(s.charCodeAt(start));
		} else {
			for (let j = start; j < i - 1; j++) {
				tokens.push(s.charCodeAt(j) * 0x10000 + s.charCodeAt(j + 1));
			}
		}
	}
	return tokens;
}

export interface SearchIndex {
	docs: readonly SearchDoc[];
	/** token → [doc number, occurrences, doc number, occurrences, ...], doc numbers ascending */
	postings: ReadonlyMap<Token, readonly number[]>;
	/** Distinct tokens per document */
	lengths: Uint32Array;
	averageLength: number;
}

export function buildSearchIndex(docs: readonly SearchDoc[]): SearchIndex {
	const postings = new Map<Token, number[]>();
	const lengths = new Uint32Array(docs.length);
	let total = 0;
	docs.forEach(([, , text], doc) => {
		for (const token of tokenize(text)) {
			const list = postings.get(token);
			if (list && list[list.length - 2] === doc) {
				list[list.length - 1]++;
				continue;
			}
			if (list) list.push(doc, 1);
			else postings.set(token, [doc, 1]);
			lengths[doc]++;
		}
		total += lengths[doc];
	});
	return { docs, postings, lengths, averageLength: total / docs.length };
}

/** Documents containing every token of the query, best match first */
export function runQuery(index: SearchIndex, query: string, limit = SEARCH_LIMIT): SearchHit[] {
	const { docs, postings, lengths, averageLength } = index;
	let scores: Map<number, number> | null = null;
	for (const token of tokenize(query)) {
		const list = postings.get(token);
		if (!list) return [];
		const matching = list.length / 2;
		const idf = Math.log(1 + (docs.length - matching + 0.5) / (matching + 0.5));
		const next = new Map<number, number>();
		for (let i = 0; i < list.length; i += 2) {
			const doc = list[i];
			const previous: number | undefined = scores ? scores.get(doc) : 0;
			if (previous === undefined) continue;
			const count = list[i + 1];
			const norm = K * (1 - B + (B * lengths[doc]) / averageLength);
			next.set(doc, previous + idf * (D + (count * (K + 1)) / (count + norm)));
		}
		scores = next;
	}
	return [...(scores ?? [])]
		.sort((a, b) => b[1] - a[1])
		.slice(0, limit)
		.map(([doc, score]) => {
			const [id, date, text] = docs[doc];
			return { id, date, text, score };
		});
}
