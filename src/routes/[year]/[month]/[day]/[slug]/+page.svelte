<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
  import PostActions from '$lib/components/PostActions.svelte';
  import FeedItem from '$lib/components/FeedItem.svelte';
  import SocialMeta from '$lib/components/SocialMeta.svelte';
  import { postSocialMeta } from '$lib/social';
  import type { Post } from '$lib/types';

	interface Props {
		data: { post: Post; siteUrl: string };
	}

	let { data }: Props = $props();

	let post = $state<Post>(untrack(() => ({ ...data.post, tags: [...data.post.tags] })));
	const admin = $derived(Boolean(page.data.admin));
</script>

<SocialMeta meta={postSocialMeta(data.post, data.siteUrl)} />

{#snippet rail()}
<PostActions slug={post.slug} title={post.title} shortlink={post.shortlink} {admin} />
{/snippet}

<article class="post post--single">		
  <FeedItem item={post} {rail} titleLevel={1} />
</article>

