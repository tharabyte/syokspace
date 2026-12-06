<script lang="ts">
	// A letter you sent, opened from Sent (7.1): its words, and until it opens
	// Change the words or Take it back (D-040). Once opened it stays as it was (D-022).
	import Button from '#lib/components/Button.svelte';
	import Composer from '#lib/components/Composer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LetterCard from '#lib/components/LetterCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import { LETTER_MAX_CHARS } from '#lib/limits.ts';

	/** Under this many characters left, the count turns gold. */
	const NEAR = 50;

	let {
		to,
		when,
		text,
		photo = null,
		opened,
		editing = $bindable(null),
		busy = false,
		error,
		onBack,
		onEdit,
		onSave,
		onCancelEdit,
		onTakeBack
	}: {
		/** Who it is for: "Mei". */
		to: string;
		/** "Opens 14 Feb 2027". */
		when: string;
		/** Its words, once read. */
		text: string;
		photo?: { src: string; alt: string } | null;
		opened: boolean;
		/** The words while changing them; null while not. */
		editing?: string | null;
		busy?: boolean;
		error?: string | null;
		onBack: () => void;
		onEdit: () => void;
		onSave: () => void;
		onCancelEdit: () => void;
		onTakeBack: () => void;
	} = $props();

	const left = $derived(LETTER_MAX_CHARS - [...(editing ?? '')].length);
</script>

{#snippet actions()}
	{#if editing !== null}
		<Button variant="quiet" onclick={() => !busy && onCancelEdit()}>{messages.cancel}</Button>
		<span class="grow"></span>
		<Button
			variant="primary"
			aria-disabled={busy}
			aria-busy={busy}
			onclick={() => !busy && onSave()}
		>
			{messages.saveWords}
		</Button>
	{:else}
		<Button onclick={onEdit}><Icon name="pen" size={16} />{messages.changeTheWords}</Button>
		<span class="grow"></span>
		<Button variant="danger" onclick={onTakeBack}>{messages.takeItBack}</Button>
	{/if}
{/snippet}

<Panel
	label={messages.letterTo(to)}
	size="tall"
	locked={busy}
	{onBack}
	foot={opened ? undefined : actions}
>
	{#snippet head()}
		<div class="sk-panel__titles">
			<h2 class="sk-h2">{messages.letterTo(to)}</h2>
		</div>
	{/snippet}
	{#if editing !== null}
		<Composer
			label={messages.letter}
			bind:value={editing}
			hint={messages.sealedHint}
			count={left < 0 ? messages.charactersOver(-left) : messages.charactersLeft(left)}
			near={left < NEAR}
		/>
	{:else}
		<!-- whom it is for is in the head, so the letter is titled by when it opens -->
		<LetterCard seal={opened ? 'opened' : 'sealed'} title={when} {text} {photo} />
	{/if}
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
</Panel>

<style>
	.grow {
		flex: 1;
	}
</style>
