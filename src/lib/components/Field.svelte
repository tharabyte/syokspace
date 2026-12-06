<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Icon from '#lib/components/Icon.svelte';

	type Props = Omit<HTMLInputAttributes, 'class' | 'id' | 'value' | 'children'> & {
		label: string;
		/** The rule, in a line under the input. */
		hint?: string;
		/** What is wrong and what to do; shown in place of the hint. */
		error?: string;
		value?: string;
	};

	let { label, hint, error, value = $bindable(''), type = 'text', ...rest }: Props = $props();

	const id = $props.id();
	const inputId = `${id}-input`;
	const noteId = `${id}-note`;
	const note = $derived(error || hint);
</script>

<div class="sk-field">
	<label class="sk-field__label" for={inputId}>{label}</label>
	<input
		class="sk-field__input"
		id={inputId}
		{type}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={note ? noteId : undefined}
		{...rest}
	/>
	{#if error}
		<span class="sk-field__error" id={noteId}><Icon name="alert" size={14} />{error}</span>
	{:else if hint}
		<span class="sk-field__hint" id={noteId}>{hint}</span>
	{/if}
</div>
