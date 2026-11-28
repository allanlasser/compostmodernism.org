import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getPosts, type Post } from '$lib/db';
import { buildFeed } from '$lib/feed';
import { DEFAULT_SITE_URL } from '$lib/social';

export function _buildFeed(posts: Post[], siteUrl: string): string {
	return buildFeed(posts, siteUrl).rss2();
}

export const GET: RequestHandler = async ({ setHeaders }) => {
	const siteUrl = env.SITE_URL ?? DEFAULT_SITE_URL;
	const posts = getPosts();
	const xml = _buildFeed(posts, siteUrl);
	setHeaders({
		'Content-Type': 'application/rss+xml; charset=utf-8',
		'Cache-Control': 'public, max-age=300'
	});
	return new Response(xml);
};
