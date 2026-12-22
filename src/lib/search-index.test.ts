import { describe, expect, it } from 'vitest';
import type { SearchDoc } from './search.ts';
import { buildSearchIndex, runQuery, tokenize, type Token } from './search-index.ts';

/** Unpacks a bigram back into its characters */
function readable(token: Token): string {
	if (typeof token === 'string') return token;
	const first = Math.floor(token / 0x10000);
	return (first ? String.fromCharCode(first) : '') + String.fromCharCode(token % 0x10000);
}
const words = (text: string) => tokenize(text).map(readable);

describe('tokenize', () => {
	it('splits Japanese into bigrams', () => {
		expect(words('東京五輪')).toEqual(['東京', '京五', '五輪']);
	});

	it('keeps alphanumerics as words (lowercased)', () => {
		expect(words('iPhone 15 発売')).toEqual(['iphone', '15', '発売']);
	});

	it('splits where Japanese and alphanumerics meet', () => {
		expect(words('第2次大戦')).toEqual(['第', '2', '次大', '大戦']);
	});

	it('keeps a one-character run as is', () => {
		expect(words('雪 が 降る')).toEqual(['雪', 'が', '降る']);
	});

	it('treats punctuation, brackets and full-width spaces as separators', () => {
		expect(words('開戦。終戦')).toEqual(['開戦', '終戦']);
		expect(words('「開戦」　（終戦）')).toEqual(['開戦', '終戦']);
	});

	it('empty string yields an empty array', () => {
		expect(tokenize('')).toEqual([]);
	});
});

describe('buildSearchIndex / runQuery', () => {
	const docs: SearchDoc[] = [
		['e1', '1964-10-10', '東京オリンピック開幕。'],
		['e2', '1964-10-01', '東海道新幹線が開業。'],
		['e3', '2021-07-23', '東京オリンピック（2020年大会）開会式。'],
	];
	const index = buildSearchIndex(docs);
	const ids = (query: string, among: SearchDoc[]) =>
		runQuery(buildSearchIndex(among), query).map((h) => h.id);

	it('matches a Japanese query and returns the whole document', () => {
		const hits = runQuery(index, 'オリンピック');
		expect(hits.map((h) => h.id).sort()).toEqual(['e1', 'e3']);
		const e1 = hits.find((h) => h.id === 'e1');
		expect(e1).toMatchObject({ date: '1964-10-10', text: '東京オリンピック開幕。' });
	});

	it('narrows with AND search', () => {
		expect(runQuery(index, '新幹線 開業').map((h) => h.id)).toEqual(['e2']);
		expect(runQuery(index, '新幹線 東京')).toEqual([]);
	});

	it('matches alphanumerics as whole words, ignoring case', () => {
		expect(runQuery(index, '2020').map((h) => h.id)).toEqual(['e3']);
		expect(runQuery(index, '202')).toEqual([]);
		expect(ids('APOLLO', [['a', '1969-07-20', 'Apollo 11が月面着陸']])).toEqual(['a']);
	});

	it('empty query, separators only or no hits yields an empty array', () => {
		expect(runQuery(index, '  ')).toEqual([]);
		expect(runQuery(index, '。')).toEqual([]);
		expect(runQuery(index, '存在しないもの')).toEqual([]);
		expect(ids('東京', [])).toEqual([]);
	});

	it('limits the count with limit', () => {
		expect(runQuery(index, 'オリンピック', 1)).toHaveLength(1);
	});

	it('ranks a shorter text above a longer one with the same match', () => {
		const long: SearchDoc = ['long', '1950-01-01', '地震のあと各地で大規模な火災と停電が続いた'];
		const short: SearchDoc = ['short', '1951-01-01', '地震が発生'];
		expect(ids('地震', [long, short])).toEqual(['short', 'long']);
	});

	it('ranks a text that repeats the term above one that has it once', () => {
		const once: SearchDoc = ['once', '1950-01-01', '地震 津波 火災'];
		const twice: SearchDoc = ['twice', '1951-01-01', '地震 津波 火災 地震'];
		expect(ids('地震', [once, twice])).toEqual(['twice', 'once']);
	});

	it('keeps the timeline order between equal scores', () => {
		const a: SearchDoc = ['a', '1950-01-01', '地震が発生'];
		const b: SearchDoc = ['b', '1951-01-01', '地震が発生'];
		expect(ids('地震', [a, b])).toEqual(['a', 'b']);
	});
});
