import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Post } from '$lib/db';

vi.mock('$lib/db', () => ({ getPosts: vi.fn() }));
vi.mock('$env/dynamic/private', () => ({ env: { SITE_URL: 'https://compostmodernism.org' } }));

import { GET, _buildFeed as buildFeed } from './+server';
import { getPosts } from '$lib/db';

const mockGetPosts = vi.mocked(getPosts);
const SITE = 'https://compostmodernism.org';

function makePost(over: Partial<Post> = {}): Post {
	const created_at = over.created_at ?? Date.UTC(2026, 0, 15, 12, 0, 0);
	return {
		id: 1,
		slug: 'hello-world',
		body: 'Hello **world**.',
		title: 'Hello World',
		url: null,
		created_at,
		draft: 0,
		type: 'post',
		date: created_at,
		tags: [],
		place: null,
		...over
	};
}

beforeEach(() => {
	mockGetPosts.mockReset();
	mockGetPosts.mockReturnValue([]);
});

describe('GET /feeds/atom.xml', () => {
	it('responds 200 with application/atom+xml', async () => {
		const setHeaders = vi.fn();
		const res = await GET({ setHeaders } as never);
		expect(res.status).toBe(200);
		expect(setHeaders).toHaveBeenCalledWith(
			expect.objectContaining({ 'Content-Type': 'application/atom+xml; charset=utf-8' })
		);
	});

	it('emits an Atom feed skeleton for an empty list', async () => {
		const res = await GET({ setHeaders: vi.fn() } as never);
		const xml = await res.text();
		expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom"');
		expect(xml).toContain('<title>compostmodernism</title>');
		expect(xml).not.toContain('<entry>');
	});
});

describe('buildFeed (atom)', () => {
	it('titled post: entry link and id are the permalink', () => {
		const xml = buildFeed([makePost({ slug: 'titled', title: 'Just a title' })], SITE);
		expect(xml).toContain('<id>https://compostmodernism.org/2026/01/15/titled</id>');
		expect(xml).toContain('<link href="https://compostmodernism.org/2026/01/15/titled"/>');
	});

	it('link post: entry link is external, id is the permalink', () => {
		const post = makePost({ slug: 'tasty-link', url: 'https://example.com/article' });
		const xml = buildFeed([post], SITE);
		expect(xml).toContain('<link href="https://example.com/article"/>');
		expect(xml).toContain('<id>https://compostmodernism.org/2026/01/15/tasty-link</id>');
	});

	it('renders full-text content as HTML', () => {
		const xml = buildFeed([makePost({ body: 'Hello **world**.' })], SITE);
		expect(xml).toContain('<content type="html"><![CDATA[');
		expect(xml).toContain('<strong>world</strong>');
	});

	it('advertises its own URL as the feed self link', () => {
		const xml = buildFeed([], SITE);
		expect(xml).toContain('<link rel="self" href="https://compostmodernism.org/feeds/atom.xml"/>');
	});
});
