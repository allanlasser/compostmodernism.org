import { Feed } from 'feed';
import type { Post } from '$lib/db';
import { permalink } from '$lib/slug';
import { renderMarkdown } from '$lib/markdown';

export function buildFeed(posts: Post[], siteUrl: string): Feed {
	const site = siteUrl.replace(/\/$/, '');
	const feed = new Feed({
		title: 'compostmodernism',
		description: 'A blog by Allan Lasser.',
		id: `${site}/`,
		link: `${site}/`,
		language: 'en',
		feedLinks: {
			rss: `${site}/feeds/posts.xml`,
			atom: `${site}/feeds/atom.xml`,
			json: `${site}/feeds/feed.json`
		},
		author: { name: 'Allan Lasser', link: 'https://allanlasser.com' },
		copyright: `© ${new Date().getUTCFullYear()} Allan Lasser`,
		updated: posts[0] ? new Date(posts[0].created_at) : undefined
	});

	for (const post of posts) {
		const canonical = `${site}${permalink(post)}`;
		const title = post.title ?? new Date(post.created_at).toUTCString();
		feed.addItem({
			title,
			link: post.url ?? canonical,
			id: canonical,
			guid: canonical,
			date: new Date(post.created_at),
			published: new Date(post.created_at),
			content: renderMarkdown(post.body),
			category: post.tags.map((t) => ({ name: t.name, domain: `${site}/tag/${t.slug}` }))
		});
	}

	return feed;
}
