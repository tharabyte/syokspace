<script lang="ts">
	// 1.5 Who is flying? A name, a handle and a colour, asked once after the
	// first sign-in. It cannot be closed: the route saves and moves on.
	// 9.3 Your profile (`edit`): the same form later, from Settings, with Save
	// and Cancel (and Escape).
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Field from '#lib/components/Field.svelte';
	import HuePicker from '#lib/components/HuePicker.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import {
		HUES,
		checkProfile,
		normaliseHandle,
		suggestHandle,
		type ProfileInput
	} from '#lib/profile.ts';
	import { profileProblemWords } from '#lib/state/words.ts';

	let {
		name: givenName,
		handle: givenHandle,
		hue: givenHue,
		saving = false,
		taken,
		error,
		edit = false,
		onSave,
		onCancel
	}: {
		/** The name the account came with (Google's), or empty. */
		name: string;
		/** A first handle; one is made from the name when this is left out. */
		handle?: string;
		hue?: number;
		saving?: boolean;
		/** A handle someone else has: said on the handle field while it is still typed there. */
		taken?: string;
		/** A save that failed for another reason, in words. */
		error?: string;
		/** Your profile, changed later (9.3): Save and Cancel in place of Start flying. */
		edit?: boolean;
		onSave: (input: ProfileInput) => void;
		/** Leaves an edit unsaved. */
		onCancel?: () => void;
	} = $props();

	// the props only seed the form; from here the person owns what is typed
	const seed = untrack(() => ({
		name: givenName,
		handle: givenHandle ?? suggestHandle(givenName),
		hue: givenHue ?? HUES[0]
	}));
	let name = $state(seed.name);
	let handle = $state(seed.handle ? `@${seed.handle}` : '');
	let hue = $state(seed.hue);
	let touched = $state({ name: false, handle: false });

	const check = $derived(checkProfile({ name, handle, hue }));
	const problems = $derived(check.ok ? {} : check.problems);

	const nameError = $derived(
		touched.name && problems.name ? profileProblemWords(problems.name, { name, handle }) : undefined
	);
	const handleError = $derived(
		taken !== undefined && normaliseHandle(handle) === taken
			? messages.handleTaken(taken)
			: touched.handle && problems.handle
				? profileProblemWords(problems.handle, { name, handle })
				: undefined
	);

	function save(e: SubmitEvent) {
		e.preventDefault();
		if (saving) return;
		touched = { name: true, handle: true };
		if (check.ok && !handleError) onSave(check.value);
	}
</script>

<Dialog
	title={edit ? messages.yourProfile : messages.whoIsFlying}
	closable={edit && !saving}
	closeMark={false}
	onClose={onCancel}
>
	<p class="sk-muted flat">{messages.whoIsFlyingBody}</p>
	<form class="contents" novalidate onsubmit={save}>
		<Field
			label={messages.name}
			autocomplete="nickname"
			hint={messages.nameHint}
			error={nameError}
			bind:value={name}
			oninput={() => (touched.name = true)}
		/>
		<Field
			label={messages.handle}
			autocomplete="off"
			autocapitalize="none"
			spellcheck={false}
			hint={messages.handleHint}
			error={handleError}
			bind:value={handle}
			oninput={() => (touched.handle = true)}
		/>
		<div class="sk-field">
			<span class="sk-field__label" aria-hidden="true">{messages.yourColour}</span>
			<HuePicker label={messages.yourColour} bind:value={hue} />
			<span class="sk-field__hint">{messages.colourHint}</span>
		</div>
		{#if error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
		{/if}
		<div class="sk-dialog__actions">
			<Button variant="primary" type="submit" block aria-disabled={saving} aria-busy={saving}>
				{saving ? messages.saving : edit ? messages.save : messages.startFlying}
			</Button>
			{#if edit}
				<Button variant="quiet" block onclick={() => !saving && onCancel?.()}>
					{messages.cancel}
				</Button>
			{/if}
		</div>
	</form>
</Dialog>

<style>
	.flat {
		margin: 0;
	}
	/* the form groups the fields and the button for Enter; the dialog lays them out */
	.contents {
		display: contents;
	}
</style>
