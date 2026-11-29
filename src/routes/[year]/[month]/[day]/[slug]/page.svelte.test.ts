import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/svelte';

const pageState = vi.hoisted(() => ({ data: { admin: false } as { admin: boolean } }));
vi.mock('$app/state', () => ({ page: pageState }));

import Page from './+page.svelte';

const SITE = 'https://compostmodernism.org';

interface SinglePost {
	slug: string;
	body: string;
	title: string | null;
	url: string | null;
	date: number;
	tags: { name: string; slug: string }[];
	permalink: string;
	shortlink: string;
}

function post(over: Partial<SinglePost> = {}): SinglePost {
	return {
		slug: 'x',
		body: 'body',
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

describe('single-post page', () => {
	it('link post → heading link points externally', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, post: post({ title: 'DF', url: 'https://daringfireball.net' }) } }
		});
		const link = container.querySelector('.post--link h1 a') as HTMLAnchorElement;
		expect(link.getAttribute('href')).toBe('https://daringfireball.net');
		expect(link.getAttribute('target')).toBe('_blank');
	});

	it('titled post → heading links to the permalink', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, post: post({ title: 'Hello' }) } }
		});
		const h2 = container.querySelector('.post--titled h1');
		expect(h2?.textContent?.trim()).toBe('Hello');
		expect(h2?.querySelector('a')?.getAttribute('href')).toBe(post({ title: 'Hello' }).permalink);
	});

	it('plain post → no heading', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, post: post({ body: 'just text' }) } }
		});
		expect(container.querySelector('.post--plain h2')).toBeNull();
		expect(container.querySelector('.post--plain p')?.textContent).toBe('just text');
	});

	it('admin=false: rail does not include an Edit link', () => {
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, post: post({ title: 'Hi' }) } }
		});
		expect(container.querySelector('a[title="Edit"]')).toBeNull();
	});

	it('admin=true: rail includes an Edit link to /admin/posts/[slug]', () => {
		pageState.data.admin = true;
		const { container } = render(Page, {
			props: { data: { siteUrl: SITE, post: post({ slug: 'hi', title: 'Hi' }) } }
		});
		const editLink = container.querySelector('a[title="Edit"]') as HTMLAnchorElement;
		expect(editLink).not.toBeNull();
		expect(editLink.getAttribute('href')).toBe('/admin/posts/hi');
	});

	it('renders social preview tags for the post', () => {
		render(Page, {
			props: { data: { siteUrl: SITE, post: post({ title: 'Hello', url: 'https://daringfireball.net' }) } }
		});
		expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe('Hello');
		expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://compostmodernism.org/2026/01/15/x');
	});
});
