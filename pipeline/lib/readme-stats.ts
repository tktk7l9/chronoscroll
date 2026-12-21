/**
 * The data-scale numbers that README.md quotes, derived from the shipped data so that they cannot drift.
 * pipeline/content.test.ts fails while a number is stale; `npx tsx pipeline/run/readme-stats.ts --write` rewrites
 * them, and the monthly data refresh runs it before the tests. The per-collection list of the データ規模 section keeps
 * its hand-written short labels; syncCollectionList rewrites only its numbers and order.
 */
import type { NewsEvent } from '../../src/lib/types.ts';

export interface ReadmeStats {
	/** Events on the timeline (static/data/chunks) */
	total: number;
	/** Events that carry an image */
	withImage: number;
	/** Events with at least one related link */
	withRelated: number;
	/** Entries in content/curated/*.yaml */
	curated: number;
	/** Entry count of each collection (static/data/collections.json) */
	collectionCounts: number[];
	/** Collection entries that write up a new event (date + title + summary) */
	newlyWritten: number;
}

export interface ReadmeStatsInput {
	events: Iterable<Pick<NewsEvent, 'image' | 'related'>>;
	curated: number;
	collectionCounts: readonly number[];
	newlyWritten: number;
}

export function computeReadmeStats(input: ReadmeStatsInput): ReadmeStats {
	let total = 0;
	let withImage = 0;
	let withRelated = 0;
	for (const e of input.events) {
		total++;
		if (e.image) withImage++;
		if (e.related && e.related.length > 0) withRelated++;
	}
	return {
		total,
		withImage,
		withRelated,
		curated: input.curated,
		collectionCounts: [...input.collectionCounts],
		newlyWritten: input.newlyWritten,
	};
}

/** 27440 → "27,440" (the README writes event counts with thousands separators; collection entries go without) */
export function formatCount(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * A number (or numbers) quoted in README.md: `pattern` captures each one, in the order of `values`.
 * Every pattern must match exactly once, so rewording a line fails the check instead of silently skipping it.
 */
export interface ReadmeField {
	name: string;
	pattern: RegExp;
	values: (s: ReadmeStats) => string[];
}

export const README_FIELDS: readonly ReadmeField[] = [
	{ name: 'features: collections', pattern: /の\*\*(\d+)本([\d,]+)件\*\*を年代順に/, values: (s) => [String(s.collectionCounts.length), String(sum(s.collectionCounts))] },
	{ name: 'features: event pages', pattern: /全([\d,]+)件をJSなしの静的HTML/, values: (s) => [formatCount(s.total)] },
	{ name: 'features: header count', pattern: /`全([\d,]+)件 · /, values: (s) => [formatCount(s.total)] },
	{
		name: 'tech: curation',
		pattern: /手動キュレーション([\d,]+)件（[^）]*）\+ `content\/collections\/` の特集(\d+)本([\d,]+)件（うち(\d+)件は/,
		values: (s) => [
			formatCount(s.curated),
			String(s.collectionCounts.length),
			String(sum(s.collectionCounts)),
			String(s.newlyWritten),
		],
	},
	{ name: 'scale: events', pattern: /収録イベント: \*\*([\d,]+)件\*\*/, values: (s) => [formatCount(s.total)] },
	{
		name: 'scale: collections',
		pattern: /特集: \*\*(\d+)本 \/ ([\d,]+)件\*\*/,
		values: (s) => [String(s.collectionCounts.length), String(sum(s.collectionCounts))],
	},
	{ name: 'scale: newly written', pattern: /。うち(\d+)件は新規執筆/, values: (s) => [String(s.newlyWritten)] },
	{ name: 'scale: curated', pattern: /手動キュレーション: ([\d,]+)件/, values: (s) => [formatCount(s.curated)] },
	{ name: 'scale: images', pattern: /画像付きイベント: ([\d,]+)件/, values: (s) => [formatCount(s.withImage)] },
	{
		name: 'scale: related',
		pattern: /関連リンク付きイベント: ([\d,]+)件（全体の約(\d+)%/,
		values: (s) => [formatCount(s.withRelated), String(Math.round((s.withRelated / s.total) * 100))],
	},
];

export interface ReadmeMismatch {
	field: string;
	found: string;
	expected: string;
}

export interface ReadmeSync {
	/** The README with every quoted number set to the data */
	text: string;
	mismatches: ReadmeMismatch[];
	/** Fields whose pattern does not match exactly once */
	missing: string[];
	/** Problems in the hand-written per-collection list (only reported) */
	listProblems: string[];
}

/** Numbers of the per-collection list in the データ規模 section (「第二次世界大戦44・…・写真とカメラ17。うち…」) */
export function collectionListCounts(text: string): number[] | null {
	const m = /特集: \*\*\d+本 \/ [\d,]+件\*\*（([^。\n]*)。/.exec(text);
	if (!m) return null;
	return m[1].split('・').flatMap((item) => {
		const n = /(\d+)$/.exec(item);
		return n ? [Number(n[1])] : [];
	});
}

export function syncReadme(text: string, stats: ReadmeStats, fields: readonly ReadmeField[] = README_FIELDS): ReadmeSync {
	const mismatches: ReadmeMismatch[] = [];
	const missing: string[] = [];
	let out = text;
	for (const field of fields) {
		// `d` gives the exact span of each capture group, so only the numbers are replaced
		const global = new RegExp(field.pattern.source, 'gd');
		const matches = [...out.matchAll(global)];
		if (matches.length !== 1) {
			missing.push(field.name);
			continue;
		}
		const spans = matches[0].indices!.slice(1) as [number, number][];
		const expected = field.values(stats);
		const fieldMismatches: ReadmeMismatch[] = [];
		// Replace from the last group backwards so the earlier spans stay valid
		for (let i = spans.length - 1; i >= 0; i--) {
			const [start, end] = spans[i];
			const found = out.slice(start, end);
			if (found !== expected[i]) fieldMismatches.unshift({ field: field.name, found, expected: expected[i] });
			out = out.slice(0, start) + expected[i] + out.slice(end);
		}
		mismatches.push(...fieldMismatches);
	}
	const listProblems: string[] = [];
	const listed = collectionListCounts(out);
	if (listed === null) {
		listProblems.push('the per-collection list was not found');
	} else {
		const want = [...stats.collectionCounts].sort((a, b) => b - a);
		if (listed.join(',') !== want.join(',')) {
			listProblems.push(`the per-collection list has ${listed.join(',')} (want the counts ${want.join(',')}, largest first)`);
		}
	}
	return { text: out, mismatches, missing, listProblems };
}

/** One collection as the per-collection list needs it (static/data/collections.json) */
export interface CollectionCount {
	title: string;
	count: number;
}

export interface CollectionListSync {
	/** The README with the list rewritten (unchanged when there are problems) */
	text: string;
	/** What changed beyond the numbers, for the log: collections added (with their full title) or removed */
	notes: string[];
	/** Labels the rewrite cannot place; the list is left as it is */
	problems: string[];
}

const LIST_PATTERN = /(特集: \*\*\d+本 \/ [\d,]+件\*\*（)([^。\n]*)(。)/;

/** 「AI/コンピューティング」 is written for 「AI・コンピューティングの歴史」: compare with the slash as a middle dot */
const normalizeLabel = (s: string): string => s.replace(/[/／]/g, '・');

/**
 * Rewrite the numbers of the hand-written per-collection list and put it back in order (largest first;
 * equal counts keep their order in the README), keeping the short labels written by hand.
 * A label stands for the collection whose title starts with it (「中国」→「中国の近現代」); an exact title wins
 * when several start with it. A collection the list does not name is added with its full title (shorten it by
 * hand later), and a label no collection matches anymore is dropped. Before this the monthly refresh of
 * 2026-11-02 stopped at 「edit the list in README.md by hand」 when the counts moved and shipped nothing.
 */
export function syncCollectionList(text: string, collections: readonly CollectionCount[]): CollectionListSync {
	const m = LIST_PATTERN.exec(text);
	if (!m) return { text, notes: [], problems: ['the per-collection list was not found'] };
	const labels = [...m[2].matchAll(/(.+?)\d+(?:・|$)/g)].map((x) => x[1]);
	const used = new Set<CollectionCount>();
	const items: { label: string; count: number }[] = [];
	const notes: string[] = [];
	const problems: string[] = [];
	for (const label of labels) {
		const key = normalizeLabel(label);
		const hits = collections.filter((c) => normalizeLabel(c.title).startsWith(key));
		const exact = hits.filter((c) => normalizeLabel(c.title) === key);
		const hit = exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : undefined;
		if (hits.length === 0) {
			notes.push(`removed 「${label}」 (no collection title starts with it)`);
		} else if (!hit) {
			problems.push(`「${label}」 matches ${hits.length} collections (${hits.map((c) => c.title).join(', ')})`);
		} else if (used.has(hit)) {
			problems.push(`「${label}」 names 「${hit.title}」 a second time`);
		} else {
			used.add(hit);
			items.push({ label, count: hit.count });
		}
	}
	for (const c of collections) {
		if (used.has(c)) continue;
		notes.push(`added 「${c.title}」 with its full title (shorten the label by hand if needed)`);
		items.push({ label: c.title, count: c.count });
	}
	if (problems.length > 0) return { text, notes: [], problems };
	items.sort((a, b) => b.count - a.count);
	const list = items.map((i) => `${i.label}${i.count}`).join('・');
	return { text: text.replace(LIST_PATTERN, (_, open: string, _body, close: string) => `${open}${list}${close}`), notes, problems };
}
