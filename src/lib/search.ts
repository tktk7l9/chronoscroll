/** Search document: one row of the pipeline's search.json [id, date, text] */
export type SearchDoc = [id: string, date: string, text: string];

export interface SearchHit {
	id: string;
	date: string;
	text: string;
	score: number;
}

/** Maximum number of hits returned to the dropdown. */
export const SEARCH_LIMIT = 20;

export type SearchStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Hint line shown in the search dropdown (null = nothing to say).
 * Each message says what the user can do next (SHIG 55).
 */
export function searchStatusMessage(
	status: SearchStatus,
	query: string,
	hitCount: number,
	limit = SEARCH_LIMIT,
): string | null {
	if (status === 'loading') return '索引を準備中…';
	if (status === 'error') {
		return '検索を準備できませんでした。通信状況を確かめて、もう一度入力すると再試行します';
	}
	if (status !== 'ready') return null;
	if (hitCount === 0) {
		return `「${query.trim()}」に一致するできごとはありません。人名・地名・出来事名など別の言葉で試してください`;
	}
	if (hitCount >= limit) return `上位${limit}件を表示しています。言葉を足すと絞り込めます`;
	return null;
}
