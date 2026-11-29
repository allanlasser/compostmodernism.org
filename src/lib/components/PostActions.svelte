<script lang="ts">
  import { onMount } from 'svelte';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Share from '@lucide/svelte/icons/share';

  interface Props {
    slug: string;
    title: string | null;
    shortlink: string;
    admin?: boolean;
  }

  let { slug, title, shortlink, admin = false }: Props = $props();

  let canShare = $state(false);
  onMount(() => {
    canShare = typeof navigator.share === 'function';
  });

  async function share() {
    try {
      await navigator.share({
        title: title ?? undefined,
        url: shortlink
      });
    } catch {
      // Dismissing the share sheet rejects with AbortError; nothing to report.
    }
  }
</script>

{#if admin}
  <div class="post-actions">
    <a href="/admin/posts/{slug}" title="Edit"><Pencil size={14} /></a>
    {#if canShare}
      <button type="button" onclick={share} aria-label="Share" title="Share">
        <Share size={14} />
      </button>
    {/if}
  </div>
{/if}

<style>
  .post-actions {
    margin: var(--space-stack) 0 0;
    display: flex;
    gap: 0.75em;
    align-items: center;
  }

  .post-actions a,
  .post-actions button {
    display: inline-flex;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    color: var(--color-ink-soft);
  }

  .post-actions a:hover,
  .post-actions button:hover {
    color: var(--color-ink);
  }
</style>
