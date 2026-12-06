<script lang="ts">
	// 5.2 You, as far as M2 goes: who you are and Sign out. Replies, your notes
	// and settings arrive in later milestones.
	import Avatar from '#lib/components/Avatar.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		name,
		handle,
		hue,
		signingOut = false,
		error,
		onClose,
		onSignOut
	}: {
		name: string;
		/** Stored without the @. */
		handle: string;
		hue: number;
		signingOut?: boolean;
		/** Signing out did not finish, in words. */
		error?: string;
		onClose: () => void;
		onSignOut: () => void;
	} = $props();
</script>

<Panel label={messages.you} {onClose}>
	{#snippet head()}
		<Avatar {name} {hue} size="lg" me />
		<div class="sk-panel__titles centre">
			<h2 class="sk-name">{name}</h2>
			<span class="sk-quiet">@{handle}</span>
		</div>
	{/snippet}
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
	<div class="start">
		<Button
			variant="quiet"
			aria-disabled={signingOut}
			aria-busy={signingOut}
			onclick={() => !signingOut && onSignOut()}
		>
			{messages.signOut}
		</Button>
	</div>
</Panel>

<style>
	.centre {
		align-self: center;
	}
	/* the quiet button's words line up with the text above it */
	.start {
		align-self: flex-start;
		margin-left: calc(var(--space-3) * -1);
	}
</style>
