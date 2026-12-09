<script lang="ts">
	// The top bar's search: a combobox whose results (a listbox) sit under it,
	// or in a sheet on phone. Arrow keys move through them, Enter picks, Escape
	// puts them away; / or Cmd/Ctrl+K takes focus from anywhere but another field.
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { modalOpen, shortcut } from '#lib/keys.ts';

	let {
		label,
		placeholder,
		value = $bindable(''),
		listboxId,
		expanded,
		activeId,
		onMove,
		onPick,
		onClose,
		onFocus,
		onBlur,
		allowKeys = () => true,
		children
	}: {
		/** Names the field: "Search". */
		label: string;
		placeholder: string;
		value?: string;
		/** The id of the results listbox it controls. */
		listboxId: string;
		/** The results are showing. */
		expanded: boolean;
		/** The id of the result the arrow keys are on. */
		activeId?: string;
		/** +1 down, -1 up. */
		onMove: (step: number) => void;
		onPick: () => void;
		onClose: () => void;
		onFocus?: () => void;
		/** Focus left the field (a pick keeps it there). */
		onBlur?: () => void;
		/** The page lets / and Cmd/Ctrl+K through (the sky is flying); never behind a modal dialog. */
		allowKeys?: () => boolean;
		/** The results, floating under the field. */
		children?: Snippet;
	} = $props();

	let input: HTMLInputElement;

	function keydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			onMove(e.key === 'ArrowDown' ? 1 : -1);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			onPick();
		} else if (e.key === 'Escape') {
			if (!expanded) return;
			e.preventDefault();
			e.stopPropagation();
			onClose();
		}
	}

	/** / or Cmd/Ctrl+K focuses the field, unless the key goes to something you are typing in or a dialog is open. */
	function slash(e: KeyboardEvent) {
		if (shortcut(e) !== 'search' || modalOpen() || !allowKeys()) return;
		e.preventDefault();
		input.focus();
	}
</script>

<svelte:window onkeydown={slash} />

<div class="sk-search">
	<label class="sk-search__box">
		<Icon name="search" size={16} />
		<input
			bind:this={input}
			bind:value
			type="text"
			role="combobox"
			enterkeyhint="search"
			autocomplete="off"
			spellcheck="false"
			aria-label={label}
			aria-autocomplete="list"
			aria-expanded={expanded}
			aria-controls={listboxId}
			aria-activedescendant={expanded ? activeId : undefined}
			{placeholder}
			onkeydown={keydown}
			onfocus={() => onFocus?.()}
			onblur={() => onBlur?.()}
		/>
		<span class="sk-kbd sk-desktop-only" aria-hidden="true">/</span>
	</label>
	{@render children?.()}
</div>
