<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	type Item = 'notes' | 'somewhere' | 'write';

	let {
		active,
		onNotes,
		onSomewhere,
		onWrite
	}: {
		/** The item whose panel or action is running now. */
		active?: Item;
		onNotes: () => void;
		onSomewhere: () => void;
		onWrite: () => void;
	} = $props();
</script>

<nav class="sk-dock sk-glass" aria-label={messages.actions}>
	<button
		type="button"
		class={['sk-dock__item', active === 'notes' && 'sk-dock__item--on']}
		aria-pressed={active === 'notes'}
		onclick={onNotes}
	>
		<Icon name="notes" size={16} />{messages.notes}
	</button>
	<button
		type="button"
		class={['sk-dock__item', 'sk-dock__item--go', active === 'somewhere' && 'sk-dock__item--on']}
		aria-pressed={active === 'somewhere'}
		onclick={onSomewhere}
	>
		<Icon name="spark" size={16} />{messages.somewhere}
	</button>
	<button
		type="button"
		class={['sk-dock__item', active === 'write' && 'sk-dock__item--on']}
		aria-pressed={active === 'write'}
		onclick={onWrite}
	>
		<Icon name="pen" size={16} />{messages.write}
	</button>
</nav>
