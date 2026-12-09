<script lang="ts">
	import type { Snippet } from 'svelte';
	import Brand from '#lib/components/Brand.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	type Props =
		| {
				/** Arriving: the brand and Sign in, nothing else; the brand alone without onSignIn. */
				variant: 'arrive';
				onSignIn?: () => void;
		  }
		| {
				/** Flying: brand, search, Notes, Take me somewhere, sound, Settings and you. */
				variant?: 'fly';
				/** Something new for you (a reply, a letter): a dot on You. */
				youNew?: boolean;
				/** The Notes feed is open: Notes shows pressed. */
				notesOn?: boolean;
				/** Music is on: Sound shows pressed. */
				soundOn?: boolean;
				/** All sound is muted (M): the sound button says so, and unmutes. */
				muted?: boolean;
				/** The live search field (SearchField); without it the field is drawn but inert. */
				search?: Snippet;
				onNotes: () => void;
				onSomewhere: () => void;
				onSound: () => void;
				/** Settings, for guests too. */
				onSettings: () => void;
				onYou: () => void;
				/** The brand flies home (H) in place of following its link. */
				onHome?: () => void;
		  };

	let props: Props = $props();
</script>

<!-- .hit gives pointers back to the parts that take them, so the sky behind the strip still drags -->
<header class="sk-top pass">
	<div class="sk-topbar">
		<span class="part hit">
			<Brand onclick={props.variant === 'arrive' ? undefined : props.onHome} />
		</span>
		{#if props.variant === 'arrive'}
			{#if props.onSignIn}
				<div class="sk-topbar__actions hit push">
					<Button variant="glass" onclick={props.onSignIn}>{messages.signIn}</Button>
				</div>
			{/if}
		{:else}
			<div class="sk-topbar__grow hit">
				{#if props.search}
					{@render props.search()}
				{:else}
					<div class="sk-search">
						<label class="sk-search__box">
							<Icon name="search" size={16} />
							<!-- search arrives in a later milestone; the field is shown but inert -->
							<input
								type="text"
								role="searchbox"
								enterkeyhint="search"
								readonly
								placeholder={messages.searchPlaceholder}
								aria-label={messages.search}
							/>
							<span class="sk-kbd sk-desktop-only">/</span>
						</label>
					</div>
				{/if}
			</div>
			<div class="sk-topbar__actions hit">
				<Button
					variant="glass"
					class="sk-tablet-up"
					aria-pressed={props.notesOn ?? false}
					onclick={props.onNotes}
				>
					<Icon name="notes" size={14} />{messages.notes}
				</Button>
				<Button
					variant="glass"
					class="sk-tablet-up"
					aria-label={messages.takeMeSomewhere}
					onclick={props.onSomewhere}
				>
					<span class="gold"><Icon name="spark" size={14} /></span><span class="sk-desktop-only">
						{messages.takeMeSomewhere}
					</span>
				</Button>
				{#if props.muted}
					<IconButton
						icon="muted"
						variant="glass"
						class="sk-tablet-up"
						label={messages.soundMutedUnmute}
						onclick={props.onSound}
					/>
				{:else}
					<IconButton
						icon="sound"
						variant="glass"
						class="sk-tablet-up"
						label={messages.sound}
						pressed={props.soundOn ?? false}
						onclick={props.onSound}
					/>
				{/if}
				<IconButton
					icon="settings"
					variant="glass"
					label={messages.settings}
					onclick={props.onSettings}
				/>
				<IconButton
					icon="user"
					variant="glass"
					label={props.youNew ? messages.youSomethingNew : messages.you}
					dot={props.youNew}
					onclick={props.onYou}
				/>
			</div>
		{/if}
	</div>
</header>

<style>
	.pass {
		pointer-events: none;
	}
	.hit {
		pointer-events: auto;
	}
	.part {
		display: contents;
	}
	.push {
		margin-left: auto;
	}
	.gold {
		display: inline-flex;
		color: var(--gold);
	}
</style>
