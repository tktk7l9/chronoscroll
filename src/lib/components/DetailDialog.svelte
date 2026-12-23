<script lang="ts">
	import type { BookRef, CollectionMeta, NewsEvent } from '../types.ts';
	import { CATEGORY_LABELS, REGION_LABELS } from '../types.ts';
	import { formatEventDate } from '../coverage.ts';
	import { formatWareki } from '../wareki.ts';
	import ArtIcon from './ArtIcon.svelte';
	import BookLinks from './BookLinks.svelte';
	import SponsorSlot from './SponsorSlot.svelte';

	let {
		ev = null,
		books = [],
		collections = [],
		canBack = false,
		onclose,
		onselectrelated,
		onback,
	}: {
		ev: NewsEvent | null;
		books?: BookRef[];
		collections?: CollectionMeta[];
		/** A related link replaced an earlier event, so a way back exists (SHIG 60) */
		canBack?: boolean;
		onclose: () => void;
		onselectrelated: (id: string) => void;
		onback?: () => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let closing = $state(false);

	$effect(() => {
		if (!dialog) return;
		if (ev) {
			if (!dialog.open) {
				closing = false;
				dialog.showModal();
			}
			// Start on the title so a screen reader announces the event, not the first link
			// (showModal() would focus the image credit). Also on every switch to a related event:
			// the pressed link unmounts with the old body, which would otherwise drop focus to
			// <body> inside the open modal, and the sheet is read from the top again (SHIG 60, 94, 41)
			dialog.scrollTop = 0;
			dialog.querySelector<HTMLElement>('h2')?.focus();
		} else if (dialog.open) {
			dialog.close();
		}
	});

	// showModal() does not stop the background page from scrolling (wheel events over the backdrop pass through).
	// While open, set html to overflow:hidden to lock the timeline. The scroll position is kept.
	// Derive a boolean and depend on it so switching to another event does not re-run this
	const isOpen = $derived(ev !== null);
	$effect(() => {
		if (!isOpen) return;
		const root = document.documentElement;
		root.classList.add('modal-open');
		return () => root.classList.remove('modal-open');
	});

	/** Play the closing animation, then close (immediately with reduced motion) */
	function requestClose(): void {
		if (!dialog?.open || closing) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			dialog.close();
			return;
		}
		closing = true;
		setTimeout(() => {
			closing = false;
			dialog?.close();
		}, 170);
	}

	const dateLabel = $derived(ev ? formatEventDate(ev.date, ev.precision) : '');
	const wareki = $derived(ev ? formatWareki(ev.date) : null);
</script>

<dialog
	bind:this={dialog}
	class={{ closing }}
	aria-labelledby="detail-title"
	onclose={() => onclose()}
	oncancel={(e) => {
		e.preventDefault();
		requestClose();
	}}
	onclick={(e) => {
		if (e.target === dialog) requestClose();
	}}
>
	{#if ev}
		<article data-cat={ev.category}>
			<!-- First in DOM so the tab order matches its top-right position (SHIG 60) -->
			<button type="button" class="close" onclick={requestClose} aria-label="閉じる">
				×
			</button>
			<header>
				{#if canBack}
					<p class="back">
						<button type="button" class="back-link" onclick={() => onback?.()}>
							← 前のできごとに戻る
						</button>
					</p>
				{/if}
				<p class="when">
					<time datetime={ev.date}>{dateLabel}</time>
					{#if wareki}<span class="wareki">{wareki}</span>{/if}
				</p>
				<h2 id="detail-title" tabindex="-1">{ev.title}</h2>
				<p class="chips">
					<span class="chip cat">{CATEGORY_LABELS[ev.category]}</span>
					<span class="chip">{REGION_LABELS[ev.region]}</span>
				</p>
			</header>

			{#if ev.image}
				<figure>
					<!-- It is always visible when the modal opens, so do not make it lazy.
					     Move decoding off the main thread so it does not stall the open/close animation -->
					<img
						src={ev.image.src}
						width={ev.image.width}
						height={ev.image.height}
						alt=""
						decoding="async"
						crossorigin="anonymous"
					/>
					<figcaption>
						<a href={ev.image.credit} target="_blank" rel="noopener noreferrer">
							画像: Wikimedia Commons
						</a>
					</figcaption>
				</figure>
			{:else if ev.svg}
				<div class="art"><ArtIcon id={ev.svg} size={112} /></div>
			{/if}

			<p class="summary">{ev.summary}</p>

			{#if collections.length > 0}
				<p class="collections">
					<span class="col-label">収録特集</span>
					{#each collections as c (c.slug)}
						<!-- Collection pages are pure static HTML with csr=false. Navigate with a full reload -->
						<a href="/c/{c.slug}" data-sveltekit-reload>{c.title}</a>
					{/each}
				</p>
			{/if}

			{#if ev.related && ev.related.length > 0}
				<section class="related">
					<h3>関連するできごと</h3>
					<ul>
						{#each ev.related as r (r.id)}
							<li>
								<button
									type="button"
									class="related-link"
									onclick={() => onselectrelated(r.id)}
								>
									<time datetime={r.date}>{r.date.slice(0, 7).replace('-', '.')}</time>
									<span class="related-title">{r.title}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<footer>
				<h3>出典・引用元</h3>
				<ul>
					{#each ev.sources as s (s.url)}
						<li><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label} ↗</a></li>
					{/each}
				</ul>
				<!-- Detail pages are pure static HTML with csr=false. They do not serve __data.json, so navigate with a full reload -->
				<p class="permalink">
					<a href="/e/{ev.id}" data-sveltekit-reload>このできごとの個別ページ</a>
				</p>
			</footer>

			<BookLinks {books} headingLevel="h3" />
			<SponsorSlot />
		</article>
	{/if}
</dialog>

<style>
	dialog {
		width: min(94vw, 820px);
		max-height: 86dvh;
		/* Do not chain scrolling to the background even after scrolling to the end of the content */
		overscroll-behavior: contain;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--bg-elevated);
		color: var(--ink);
		box-shadow: 0 8px 40px rgb(0 0 0 / 0.25);
	}
	dialog::backdrop {
		background: rgb(20 16 10 / 0.55);
		backdrop-filter: blur(2px);
	}

	/* Open/close animation (transform/opacity only, composited) */
	dialog[open] {
		animation: dialog-in 0.26s cubic-bezier(0.22, 1.1, 0.36, 1);
	}
	dialog[open]::backdrop {
		animation: backdrop-in 0.22s ease-out;
	}
	dialog.closing {
		animation: dialog-out 0.17s ease-in forwards;
	}
	dialog.closing::backdrop {
		animation: backdrop-out 0.17s ease-in forwards;
	}
	@keyframes dialog-in {
		from {
			opacity: 0;
			transform: translateY(14px) scale(0.965);
		}
	}
	@keyframes dialog-out {
		to {
			opacity: 0;
			transform: translateY(8px) scale(0.975);
		}
	}
	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
	}
	@keyframes backdrop-out {
		to {
			opacity: 0;
		}
	}

	/* Staging of the contents (they rise in order from top to bottom as soon as it opens) */
	article > :global(*) {
		animation: content-rise 0.34s cubic-bezier(0.22, 1, 0.36, 1) backwards;
	}
	article > :global(*:nth-child(2)) {
		animation-delay: 0.05s;
	}
	article > :global(*:nth-child(3)) {
		animation-delay: 0.09s;
	}
	article > :global(*:nth-child(4)) {
		animation-delay: 0.13s;
	}
	article > :global(*:nth-child(5)) {
		animation-delay: 0.17s;
	}
	@keyframes content-rise {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
	}

	article {
		position: relative;
		padding: 28px 34px 24px;
		--cat-color: var(--cat-society);
	}

	.back {
		margin: -10px 0 10px;
	}
	.back-link {
		display: inline-flex;
		align-items: center;
		/* 7mm touch target (SHIG 78) */
		min-height: 32px;
		padding: 0 6px 0 0;
		border: none;
		background: transparent;
		color: var(--accent);
		font-family: inherit;
		font-size: 0.8rem;
		cursor: pointer;
	}
	.back-link:hover {
		text-decoration: underline;
	}
	article[data-cat='politics'] { --cat-color: var(--cat-politics); }
	article[data-cat='economy'] { --cat-color: var(--cat-economy); }
	article[data-cat='culture'] { --cat-color: var(--cat-culture); }
	article[data-cat='science'] { --cat-color: var(--cat-science); }
	article[data-cat='sports'] { --cat-color: var(--cat-sports); }
	article[data-cat='disaster'] { --cat-color: var(--cat-disaster); }
	article[data-cat='war'] { --cat-color: var(--cat-war); }

	.when {
		margin: 0 0 4px;
		display: flex;
		align-items: baseline;
		gap: 10px;
		font-size: 0.85rem;
		color: var(--ink-muted);
		font-variant-numeric: tabular-nums;
	}
	.wareki {
		font-size: 0.75rem;
	}

	h2 {
		margin: 0 0 10px;
		font-family: var(--font-serif);
		font-size: 1.25rem;
		line-height: 1.5;
	}
	h2:focus {
		outline: none;
	}

	.chips {
		margin: 0 0 14px;
		display: flex;
		gap: 8px;
	}
	.chip {
		font-size: 0.72rem;
		padding: 2px 10px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--ink-muted);
	}
	.chip.cat {
		color: var(--cat-color);
		border-color: color-mix(in srgb, var(--cat-color) 45%, transparent);
		font-weight: 600;
	}

	figure {
		margin: 0 0 14px;
	}
	/* width:100% is there to "reserve the box before loading".
	   The height is fixed by the ratio of the width/height attributes, so the text does not jump when the image arrives.
	   width:auto leaves both dimensions undetermined and collapses the box to 0px (= the cause of the jank).
	   The actual look is decided by object-fit: scale-down keeps small images unscaled and centered,
	   and shrinks only images that overflow. The leftover area has no background, so it does not show as a blank band */
	img {
		display: block;
		width: 100%;
		height: auto;
		max-height: 340px;
		object-fit: scale-down;
		border-radius: 8px;
	}
	figcaption {
		margin-top: 4px;
		font-size: 0.7rem;
		text-align: right;
	}
	figcaption a {
		color: var(--ink-muted);
	}

	.art {
		display: flex;
		justify-content: center;
		padding: 10px 0 18px;
		color: var(--cat-color);
	}

	.summary {
		margin: 0 0 18px;
		line-height: 1.9;
		font-size: 0.95rem;
	}

	.collections {
		margin: 0 0 18px;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}
	.col-label {
		font-size: 0.7rem;
		color: var(--ink-muted);
	}
	.collections a {
		padding: 4px 12px;
		font-size: 0.78rem;
		font-weight: 600;
		border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
		background: color-mix(in srgb, var(--accent) 8%, transparent);
		border-radius: 999px;
		text-decoration: none;
		color: inherit;
	}
	.collections a:hover {
		border-color: var(--accent);
	}

	.related {
		margin: 0 0 20px;
		padding-top: 16px;
		border-top: 1px solid var(--line);
	}
	.related h3 {
		margin: 0 0 8px;
		font-size: 0.75rem;
		color: var(--ink-muted);
		font-weight: 600;
	}
	.related ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.related-link {
		display: flex;
		align-items: baseline;
		gap: 10px;
		width: 100%;
		padding: 7px 8px;
		margin: 0 -8px;
		border: none;
		border-radius: 8px;
		background: transparent;
		color: inherit;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		transition: background 0.12s ease;
	}
	.related-link:hover {
		background: color-mix(in srgb, var(--cat-color) 10%, transparent);
	}
	.related-link time {
		flex: none;
		font-size: 0.72rem;
		color: var(--ink-muted);
		font-variant-numeric: tabular-nums;
	}
	.related-title {
		font-size: 0.85rem;
		line-height: 1.5;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	footer h3 {
		margin: 0 0 6px;
		font-size: 0.75rem;
		color: var(--ink-muted);
		font-weight: 600;
	}
	footer ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	footer a {
		font-size: 0.85rem;
	}
	.permalink {
		margin: 10px 0 0;
		font-size: 0.75rem;
	}
	.permalink a {
		color: var(--ink-muted);
		font-size: 0.75rem;
	}

	.close {
		position: absolute;
		top: 10px;
		right: 12px;
		width: 34px;
		height: 34px;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--ink-muted);
		font-size: 1.3rem;
		line-height: 1;
		cursor: pointer;
	}
	.close:hover {
		background: color-mix(in srgb, var(--ink) 8%, transparent);
	}
</style>
