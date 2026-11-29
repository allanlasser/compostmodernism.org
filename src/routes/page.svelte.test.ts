import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/svelte';

const pageState = vi.hoisted(() => ({ data: { admin: false } as { admin: boolean } }));
vi.mock('$app/state', () => ({ page: pageState }));

import Page from './+page.svelte';

const SITE = 'https://compostmodernism.org';

interface FeedItem {
	slug: string;
	body: string;
	title: string | null;
	url: string | null;
	date: number;
	tags: { name: string; slug: string }[];
	permalink: string;
	shortlink: string;
}

function item(over: Partial<FeedItem> = {}): FeedItem {
	return {
		slug: 'x',
		body: 'body text',
		title: null,
		url: null,
		date: Date.UTC(2026, 0, 15),
		tags: [],
		permalink: '/2026/01/15/x',
		shortlink: 'https://cmpst.org/p/x',
		...over
	};
}

afterEach(() => {
	cleanup();
	pageState.data.admin = false;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('feed page', () => {
	it('link post — external <a> on title with ➻ marker', () => {
		const { container } = render(Page, {
			props: {
				data: {
					siteUrl: SITE,
					feed: [item({ title: 'DF', url: 'https://daringfireball.net', body: 'cool' })]
				}
			}
		});
		const link = container.querySelector('.post--link h2 a') as HTMLAnchorElement;
		expect(link.getAttribute('href')).toBe('https://daringfireball.net');
		expect(link.getAttribute('target')).toBe('_blank');
		expect(link.getAttribute('rel')).toContain('noopener');
		expect(container.querySelector('.post--link h2 a .link-marker svg.lucide-external-link')).not.toBeNull();
	});

	it('titled post — h2 links to the permalink', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, feed: [item({ title: 'Hello', body: 'body' })] } }
		});
		const h2 = container.querySelector('.post--titled h2');
		expect(h2?.textContent).toBe('Hello');
		expect(h2?.querySelector('a')?.getAttribute('href')).toBe('/2026/01/15/x');
	});

	it('plain post — body only, no heading', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, feed: [item({ body: 'just text' })] } }
		});
		const article = container.querySelector('.post--plain');
		expect(article).not.toBeNull();
		expect(article?.querySelector('h2')).toBeNull();
		expect(article?.querySelector('p')?.textContent).toBe('just text');
	});

	it('tags render as /tag/[slug] links', () => {
		const { container } = render(Page, {
			props: {
				data: {
					siteUrl: SITE,
					feed: [
						item({
							tags: [
								{ name: 'Food', slug: 'food' },
								{ name: 'Travel', slug: 'travel' }
							]
						})
					]
				}
			}
		});
		const tagLinks = Array.from(container.querySelectorAll('.tags a')) as HTMLAnchorElement[];
		expect(tagLinks.map((a) => a.getAttribute('href'))).toEqual(['/tag/food', '/tag/travel']);
		expect(tagLinks.map((a) => a.textContent)).toEqual(['Food', 'Travel']);
	});

	it('permalink renders as <time> wrapped in link', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, feed: [item({ permalink: '/2026/01/15/x' })] } }
		});
		const link = container.querySelector('a.permalink') as HTMLAnchorElement;
		expect(link.getAttribute('href')).toBe('/2026/01/15/x');
		expect(link.querySelector('time')).not.toBeNull();
	});

	it('renders site preview tags', () => {
		render(Page, { props: { data: { siteUrl: SITE, feed: [] } } });
		expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe('compostmodernism');
		expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://compostmodernism.org/');
	});
});

describe('feed page admin tools', () => {
	it('admin=true: every post gets an Edit link to /admin/posts/[slug]', () => {
		pageState.data.admin = true;
		const { container } = render(Page, {
			props: {
				data: {
					siteUrl: SITE,
					feed: [item({ slug: 'a', body: 'one' }), item({ slug: 'b', body: 'two' })]
				}
			}
		});
		const hrefs = [...container.querySelectorAll('a[title="Edit"]')].map((a) => a.getAttribute('href'));
		expect(hrefs).toEqual(['/admin/posts/a', '/admin/posts/b']);
	});

	it('admin=false: no Edit links', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, feed: [item({ body: 'one' })] } }
		});
		expect(container.querySelector('a[title="Edit"]')).toBeNull();
	});
});
