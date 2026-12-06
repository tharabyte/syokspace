<script lang="ts">
	// 7.1 Letters: the letters for you (sealed before their day; once it has
	// come, Fly to their station, where they open; opened, their words and
	// Write back) and the letters you sent. Write a letter at its foot. A letter
	// at a station you can no longer reach (left, or private and gone) opens here.
	import Button from '#lib/components/Button.svelte';
	import Empty from '#lib/components/Empty.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LetterCard from '#lib/components/LetterCard.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { LetterModel, Loading } from './types.ts';

	type Received = LetterModel & {
		state: 'sealed' | 'ready' | 'opened';
		station: string;
		/** Its station is not one you can reach any more: it opens here. */
		away?: boolean;
		opening?: boolean;
		error?: string | null;
	};

	let {
		received,
		sent,
		onFlyTo,
		onOpen,
		onWriteBack,
		onOpenSent,
		onWrite,
		onRetry,
		onClose
	}: {
		received: Loading & { letters: Received[] };
		/** "To Mei", "Opens 14 Feb 2027". */
		sent: { id: string; title: string; sub: string }[];
		onFlyTo: (id: string) => void;
		/** Opens a letter whose station you can no longer reach. */
		onOpen: (id: string) => void;
		onWriteBack: (id: string) => void;
		onOpenSent: (id: string) => void;
		onWrite: () => void;
		onRetry: () => void;
		onClose: () => void;
	} = $props();
</script>

<Panel label={messages.letters} size="tall" {onClose}>
	{#snippet head()}
		<div class="sk-panel__titles">
			<h2 class="sk-h2">{messages.letters}</h2>
			<span class="sk-quiet">{messages.lettersHead}</span>
		</div>
	{/snippet}
	<div class="list" aria-busy={received.loading}>
		{#each received.letters as letter (letter.id)}
			<LetterCard
				seal={letter.seal}
				title={letter.title}
				when={letter.when}
				text={letter.state === 'opened' ? letter.text : undefined}
				photo={letter.state === 'opened' ? letter.photo : null}
			>
				{#if letter.state === 'ready' && letter.away}
					<div>
						<Button
							variant="primary"
							aria-busy={letter.opening}
							aria-disabled={letter.opening}
							onclick={() => !letter.opening && onOpen(letter.id)}
						>
							<Icon name="letterOpen" size={16} />{letter.opening
								? messages.opening
								: messages.openIt}
						</Button>
					</div>
					{#if letter.error}
						<p class="sk-composer__error" role="alert">
							<Icon name="alert" size={14} />{letter.error}
						</p>
					{/if}
				{:else if letter.state === 'ready'}
					<div>
						<Button variant="quiet" onclick={() => onFlyTo(letter.id)}>
							<Icon name="ship" size={16} />{messages.flyTo(letter.station)}
						</Button>
					</div>
				{:else if letter.state === 'opened'}
					<div>
						<Button onclick={() => onWriteBack(letter.id)}>
							<Icon name="reply" size={16} />{messages.writeBack}
						</Button>
					</div>
				{/if}
			</LetterCard>
		{/each}
		{#if received.error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{received.error}</p>
			<div><Button variant="quiet" onclick={onRetry}>{messages.tryAgain}</Button></div>
		{:else if received.letters.length === 0 && sent.length === 0 && received.loading}
			<p class="sk-quiet flat">{messages.findingLetters}</p>
		{:else if received.letters.length === 0 && sent.length === 0}
			<Empty icon="letter" text={messages.noLettersYet} sub={messages.noLettersYetBody} />
		{/if}
		{#if sent.length > 0}
			<section class="rows" aria-label={messages.sent}>
				<span class="sk-eyebrow" aria-hidden="true">{messages.sent}</span>
				{#each sent as row (row.id)}
					<Row
						mark="letter"
						icon="letter"
						title={row.title}
						sub={row.sub}
						onclick={() => onOpenSent(row.id)}
					/>
				{/each}
			</section>
		{/if}
	</div>
	{#snippet foot()}
		<Button variant="primary" block onclick={onWrite}>
			<Icon name="letter" size={16} />{messages.writeALetter}
		</Button>
	{/snippet}
</Panel>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
	.rows {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.rows > .sk-eyebrow {
		margin-bottom: var(--space-2);
	}
	.flat {
		margin: 0;
	}
</style>
