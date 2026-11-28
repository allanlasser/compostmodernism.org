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

describe('GET /feeds/feed.json', () => {
	it('responds 200 with application/feed+json', async () => {
		const setHeaders = vi.fn();
		const res = await GET({ setHeaders } as never);
		expect(res.status).toBe(200);
		expect(setHeaders).toHaveBeenCalledWith(
			expect.objectContaining({ 'Content-Type': 'application/feed+json; charset=utf-8' })
		);
	});

	it('is a JSON Feed document with no items for an empty list', async () => {
		const res = await GET({ setHeaders: vi.fn() } as never);
		const feed = await res.json();
		expect(feed.version).toBe('https://jsonfeed.org/version/1');
		expect(feed.title).toBe('compostmodernism');
		expect(feed.items).toEqual([]);
	});
});

describe('buildFeed (json)', () => {
	it('titled post: id and url are the permalink; full-text HTML content', () => {
		const post = makePost({ slug: 'titled', title: 'Just a title', body: 'Hello **world**.' });
		const [item] = JSON.parse(buildFeed([post], SITE)).items;
		expect(item.id).toBe('https://compostmodernism.org/2026/01/15/titled');
		expect(item.url).toBe('https://compostmodernism.org/2026/01/15/titled');
		expect(item.content_html).toContain('<strong>world</strong>');
		expect(item.date_published).toBe('2026-01-15T12:00:00.000Z');
	});

	it('link post: url is external, id is the permalink', () => {
		const post = makePost({ slug: 'tasty-link', url: 'https://example.com/article' });
		const [item] = JSON.parse(buildFeed([post], SITE)).items;
		expect(item.url).toBe('https://example.com/article');
		expect(item.id).toBe('https://compostmodernism.org/2026/01/15/tasty-link');
	});

	it('advertises its own URL as feed_url', () => {
		const feed = JSON.parse(buildFeed([], SITE));
		expect(feed.feed_url).toBe('https://compostmodernism.org/feeds/feed.json');
	});
});
