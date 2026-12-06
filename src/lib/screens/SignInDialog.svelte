<script lang="ts">
	// 1.3 Sign in and 1.4 Check your email: one dialog, two steps. The route
	// sends the link and says when it went; this screen only asks and shows.
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import { isEmailAddress } from '#lib/state/words.ts';

	let {
		sentTo = null,
		busy = false,
		resent = false,
		error,
		onGoogle,
		onSend,
		onDifferentEmail,
		onClose
	}: {
		/** The address the link went to: shows Check your email. */
		sentTo?: string | null;
		/** A link is on its way. */
		busy?: boolean;
		/** Another link went out after the first. */
		resent?: boolean;
		/** What went wrong, in words. */
		error?: string;
		onGoogle: () => void;
		/** Send a link to this address (again, from Check your email). */
		onSend: (email: string) => void;
		onDifferentEmail: () => void;
		/** Close, Escape and Keep flying as a guest. */
		onClose: () => void;
	} = $props();

	let email = $state('');
	let notAnAddress = $state(false);

	// the address sits in bold inside one sentence, which stays whole for translation
	const MARK = '\u0000';
	const [sentBefore, sentAfter] = messages.linkSentTo(MARK).split(MARK);

	function send(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		notAnAddress = !isEmailAddress(email);
		if (!notAnAddress) onSend(email.trim());
	}
</script>

{#snippet failed()}
	{#if error}
		<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
	{/if}
{/snippet}

<!-- a fresh dialog per step, so focus starts again at the top of the new step -->
{#key sentTo}
	{#if sentTo}
		<Dialog title={messages.checkYourEmail} {onClose}>
			<p class="sk-muted flat">{sentBefore}<strong>{sentTo}</strong>{sentAfter}</p>
			{#if resent}
				<p class="sk-quiet flat" role="status">{messages.sentAnother}</p>
			{:else}
				<p class="sk-quiet flat">{messages.nothingYet}</p>
			{/if}
			{@render failed()}
			<div class="sk-dialog__actions">
				<Button block aria-disabled={busy} aria-busy={busy} onclick={() => !busy && onSend(sentTo)}>
					{busy ? messages.sending : messages.sendItAgain}
				</Button>
				<Button variant="quiet" block onclick={onDifferentEmail}>
					{messages.useADifferentEmail}
				</Button>
			</div>
		</Dialog>
	{:else}
		<Dialog title={messages.signInTitle} {onClose}>
			<p class="sk-muted flat">{messages.signInBody}</p>
			<div class="sk-dialog__actions">
				<Button block onclick={onGoogle}>{messages.continueWithGoogle}</Button>
			</div>
			<div class="or">
				<hr class="sk-divider" />
				<span class="sk-quiet">{messages.or}</span>
				<hr class="sk-divider" />
			</div>
			<form class="contents" novalidate onsubmit={send}>
				<Field
					label={messages.email}
					type="email"
					inputmode="email"
					autocomplete="email"
					placeholder={messages.emailPlaceholder}
					hint={messages.emailHint}
					error={notAnAddress ? messages.emailNotAnAddress : undefined}
					bind:value={email}
					oninput={() => (notAnAddress = false)}
				/>
				{@render failed()}
				<div class="sk-dialog__actions">
					<Button variant="primary" type="submit" block aria-disabled={busy} aria-busy={busy}>
						{busy ? messages.sending : messages.sendMeALink}
					</Button>
					<Button variant="quiet" block onclick={onClose}>{messages.keepFlyingAsGuest}</Button>
				</div>
			</form>
		</Dialog>
	{/if}
{/key}

<style>
	.flat {
		margin: 0;
	}
	.or {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
	.or hr {
		flex: 1;
	}
	/* the form groups the field and its button for Enter; the dialog lays them out */
	.contents {
		display: contents;
	}
</style>
