import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/svelte';
import PostActions from './PostActions.svelte';

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const props = { slug: 'hi', title: 'Hi there', shortlink: 'https://cmpst.org/p/abc' };

describe('PostActions', () => {
	it('admin: shows a pencil Edit link to /admin/posts/[slug]', () => {
		const { getByTitle } = render(PostActions, { props: { ...props, admin: true } });
		const edit = getByTitle('Edit');
		expect(edit.getAttribute('href')).toBe('/admin/posts/hi');
		expect(edit.querySelector('svg.lucide-pencil')).not.toBeNull();
	});

	it('hides the Edit link when not admin', () => {
		const { queryByTitle } = render(PostActions, { props: { ...props, admin: false } });
		expect(queryByTitle('Edit')).toBeNull();
	});

	it('non-admin: no Share button even when the share API exists', () => {
		vi.stubGlobal('navigator', { share: vi.fn() });
		const { queryByRole } = render(PostActions, { props });
		expect(queryByRole('button', { name: 'Share' })).toBeNull();
	});

	it('share button calls navigator.share with the short URL', async () => {
		const share = vi.fn().mockResolvedValue(undefined);
		vi.stubGlobal('navigator', { share });
		const { getByRole } = render(PostActions, { props: { ...props, admin: true } });
		const button = getByRole('button', { name: 'Share' });
		expect(button.querySelector('svg.lucide-share')).not.toBeNull();
		await fireEvent.click(button);
		expect(share).toHaveBeenCalledWith({
			title: 'Hi there',
			url: 'https://cmpst.org/p/abc'
		});
	});

	it('hides Share where the share API is unavailable', () => {
		vi.stubGlobal('navigator', {});
		const { queryByRole } = render(PostActions, { props: { ...props, admin: true } });
		expect(queryByRole('button', { name: 'Share' })).toBeNull();
	});
});
