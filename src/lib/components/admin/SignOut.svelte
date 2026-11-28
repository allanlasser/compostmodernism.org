<script lang="ts">
	import LogOutIcon from '@lucide/svelte/icons/log-out';

	let signingOut = $state(false);

	async function signOut() {
		signingOut = true;
		await fetch('/api/session', { method: 'DELETE' });
		window.location.href = '/';
	}
</script>

<button
  type="button"
  onclick={signOut}
  disabled={signingOut}
  aria-label={signingOut ? 'Signing out' : 'Sign out'}
  title="Sign out"
>
  <LogOutIcon size={14} />
</button>

<style>
  	button {
		font: inherit;
		font-style: italic;
		background: transparent;
		border: 0;
		padding: 0;
		cursor: pointer;
		color: var(--color-ink-soft);
		display: inline-flex;
		vertical-align: middle;
	}

	button:hover:not(:disabled) {
		color: var(--color-ink);
	}
</style>