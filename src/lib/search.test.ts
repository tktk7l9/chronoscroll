import { describe, expect, it } from 'vitest';
import { SEARCH_LIMIT, searchStatusMessage } from './search.ts';

// SHIG 55: status messages must tell the user what to do next, not just what failed
describe('searchStatusMessage', () => {
	it('returns nothing while idle', () => {
		expect(searchStatusMessage('idle', '', 0)).toBeNull();
	});

	it('tells the user the index is still loading', () => {
		expect(searchStatusMessage('loading', '東京', 0)).toBe('索引を準備中…');
	});

	it('suggests typing again to retry when the index failed to load', () => {
		expect(searchStatusMessage('error', '東京', 0)).toContain('もう一度入力すると再試行します');
	});

	it('echoes the query and suggests other words when nothing matched', () => {
		const msg = searchStatusMessage('ready', '  zzz  ', 0);
		expect(msg).toContain('「zzz」');
		expect(msg).toContain('別の言葉');
	});

	it('returns nothing when some hits fit under the limit', () => {
		expect(searchStatusMessage('ready', '東京', 3)).toBeNull();
	});

	it('explains that only the top hits are shown when the limit is reached', () => {
		const msg = searchStatusMessage('ready', '東京', SEARCH_LIMIT);
		expect(msg).toContain(`上位${SEARCH_LIMIT}件`);
		expect(msg).toContain('言葉を足す');
	});
});
