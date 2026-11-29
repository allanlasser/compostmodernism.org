import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import FeedItem from './FeedItem.svelte';
import type { Post } from '$lib/types';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function item(over: Partial<Post> = {}): Post {
	return {
		slug: 'hello',
		body: 'body text',
		title: 'Hello',
		url: null,
		date: Date.UTC(2026, 0, 15),
		tags: [{ name: 'food', slug: 'food' }],
		permalink: '/2026/01/15/hello',
		shortlink: 'https://cmpst.org/p/x',
		...over
	};
}

describe('FeedItem', () => {
	it('link post: external <a> on the heading with the link marker', () => {
		const { container } = render(FeedItem, {
			props: { item: item({ title: 'DF', url: 'https://daringfireball.net' }) }
		});
		const link = container.querySelector('.post--link h2 a') as HTMLAnchorElement;
		expect(link.getAttribute('href')).toBe('https://daringfireball.net');
		expect(link.getAttribute('target')).toBe('_blank');
		expect(link.getAttribute('rel')).toContain('noopener');
		expect(link.querySelector('.link-marker svg.lucide-external-link')).not.toBeNull();
	});

	it('title renders as h2 by default and h1 when titleLevel is 1', () => {
		const feed = render(FeedItem, { props: { item: item() } });
		expect(feed.container.querySelector('h2')).not.toBeNull();
		expect(feed.container.querySelector('h1')).toBeNull();
		cleanup();
		const single = render(FeedItem, { props: { item: item(), titleLevel: 1 } });
		expect(single.container.querySelector('h1')?.textContent?.trim()).toBe('Hello');
		expect(single.container.querySelector('h2')).toBeNull();
	});

	it('link post: the marker is bound to the last word so it never wraps alone', () => {
		const { container } = render(FeedItem, {
			props: { item: item({ title: 'How much plastic waste', url: 'https://example.com' }) }
		});
		const tail = container.querySelector('h2 a .link-tail') as HTMLElement;
		expect(tail.textContent?.trim()).toBe('waste');
		expect(tail.querySelector('.link-marker')).not.toBeNull();
		expect(container.querySelector('h2 a')?.textContent?.trim()).toBe('How much plastic waste');
	});

	it('titles use smart quotes', () => {
		const { container } = render(FeedItem, {
			props: { item: item({ title: "Don't panic" }) }
		});
		expect(container.querySelector('h2')?.textContent?.trim()).toBe('Don\u2019t panic');
	});

	it('titled post: heading links to the permalink', () => {
		const { container } = render(FeedItem, {
			props: { item: item({ title: 'Hello', url: null }) }
		});
		const h2 = container.querySelector('.post--titled h2');
		expect(h2?.textContent?.trim()).toBe('Hello');
		expect(h2?.querySelector('a')?.getAttribute('href')).toBe('/2026/01/15/hello');
	});

	it('plain post: no heading, body only', () => {
		const { container } = render(FeedItem, {
			props: { item: item({ title: null, url: null, body: 'just text' }) }
		});
		expect(container.querySelector('.post--plain')).not.toBeNull();
		expect(container.querySelector('.post--plain h2')).toBeNull();
		expect(container.querySelector('.post--plain p')?.textContent).toBe('just text');
	});

	it('rail: renders permalink-wrapped <time> and tag links', () => {
		const { container } = render(FeedItem, {
			props: {
				item: item({
					permalink: '/2026/01/15/hello',
					tags: [
						{ name: 'Food', slug: 'food' },
						{ name: 'Travel', slug: 'travel' }
					]
				})
			}
		});
		const permalink = container.querySelector('a.permalink') as HTMLAnchorElement;
		expect(permalink.getAttribute('href')).toBe('/2026/01/15/hello');
		expect(permalink.querySelector('time')).not.toBeNull();
		const tagHrefs = Array.from(container.querySelectorAll('.rail a[href^="/tag/"]')).map((a) =>
			a.getAttribute('href')
		);
		expect(tagHrefs).toEqual(['/tag/food', '/tag/travel']);
	});

	it('lightbox: clicking a body <img> opens a dialog', async () => {
		const { container } = render(FeedItem, {
			props: {
				item: item({
					title: null,
					url: null,
					body: '![A loaf](https://images.test/x.webp)'
				})
			}
		});
		const img = container.querySelector('.body img') as HTMLImageElement;
		expect(img).not.toBeNull();
		expect(document.querySelector('[role="dialog"]')).toBeNull();
		await fireEvent.click(img);
		const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
		expect(dialog).not.toBeNull();
		expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://images.test/x.webp');
	});

	it('lightbox: on narrow screens, tapping a body <img> toggles is-tapped instead of opening a dialog', async () => {
		vi.stubGlobal('matchMedia', (query: string) => ({
			matches: query.includes('640'),
			media: query,
			addEventListener: () => {},
			removeEventListener: () => {},
			addListener: () => {},
			removeListener: () => {},
			dispatchEvent: () => false,
			onchange: null
		}));
		const { container } = render(FeedItem, {
			props: {
				item: item({
					title: null,
					url: null,
					body: '![A loaf](https://images.test/x.webp)'
				})
			}
		});
		const img = container.querySelector('.body img') as HTMLImageElement;
		await fireEvent.click(img);
		expect(document.querySelector('[role="dialog"]')).toBeNull();
		expect(img.classList.contains('is-tapped')).toBe(true);
		await fireEvent.click(img);
		expect(document.querySelector('[role="dialog"]')).toBeNull();
		expect(img.classList.contains('is-tapped')).toBe(false);
	});

	it('lightbox: clicking a body <img> nested in <a> does not open a dialog', async () => {
		const { container } = render(FeedItem, {
			props: {
				item: item({
					title: null,
					url: null,
					body: '[![A loaf](https://images.test/x.webp)](https://example.test/post)'
				})
			}
		});
		const img = container.querySelector('.body img') as HTMLImageElement;
		expect(img).not.toBeNull();
		expect(img.closest('a')).not.toBeNull();
		await fireEvent.click(img);
		expect(document.querySelector('[role="dialog"]')).toBeNull();
	});

	it('lightbox: pressing Escape closes the dialog', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const { container } = render(FeedItem, {
				props: {
					item: item({
						title: null,
						url: null,
						body: '![A loaf](https://images.test/x.webp)'
					})
				}
			});
			const img = container.querySelector('.body img') as HTMLImageElement;
			await fireEvent.click(img);
			expect(document.querySelector('[role="dialog"]')).not.toBeNull();
			await fireEvent.keyDown(window, { key: 'Escape' });
			await vi.advanceTimersByTimeAsync(300);
			expect(document.querySelector('[role="dialog"]')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('rail snippet: when provided, renders inside the rail', () => {
		const railSnippet = createRawSnippet(() => ({
			render: () => '<div data-testid="extra-rail">EXTRA</div>'
		}));
		const { container } = render(FeedItem, {
			props: { item: item(), rail: railSnippet }
		});
		const extra = container.querySelector('.rail [data-testid="extra-rail"]');
		expect(extra).not.toBeNull();
		expect(extra?.textContent).toBe('EXTRA');
	});

	it('shows the place at the start of the content', () => {
		const { container } = render(FeedItem, {
			props: { item: item({ title: 'A title', place: 'Cambridge, Massachusetts' }) }
		});
		const first = container.querySelector('.content')?.firstElementChild;
		expect(first?.classList.contains('place')).toBe(true);
		expect(first?.textContent).toBe('Cambridge, Massachusetts');
	});
});
