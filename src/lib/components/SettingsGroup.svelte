<script lang="ts">
	// sk-set: one group of settings (Sound, You, Display, Help), a heading over
	// one tinted list, an optional quiet line and a quiet button under it.
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/Button.svelte';

	let {
		title,
		label,
		list = true,
		hint,
		hintDesktop = false,
		more,
		children
	}: {
		/** The group's heading: "Sound". */
		title?: string;
		/** Names a group that has no heading (a guest's Sign in). */
		label?: string;
		/** The rows go in one tinted list; off for content that is its own box (a key list). */
		list?: boolean;
		/** A quiet line under the list, words or markup (a key cap). */
		hint?: string | Snippet;
		/** The line is for keyboards: desktop only. */
		hintDesktop?: boolean;
		/** A quiet button under it; `danger` for one that removes (Delete my account). */
		more?: { label: string; danger?: boolean; onclick: () => void };
		children: Snippet;
	} = $props();

	const uid = $props.id();
</script>

<section
	class="sk-set"
	aria-labelledby={title ? `${uid}-title` : undefined}
	aria-label={title ? undefined : label}
>
	{#if title}<h3 class="sk-set__title" id="{uid}-title">{title}</h3>{/if}
	{#if list}
		<div class="sk-set__list">{@render children()}</div>
	{:else}
		{@render children()}
	{/if}
	{#if hint}
		<p class={['sk-set__hint', hintDesktop && 'sk-desktop-only']}>
			{#if typeof hint === 'string'}{hint}{:else}{@render hint()}{/if}
		</p>
	{/if}
	{#if more}
		<Button
			variant={more.danger ? 'quiet-danger' : 'quiet'}
			class="sk-set__more"
			onclick={more.onclick}
		>
			{more.label}
		</Button>
	{/if}
</section>
