<script lang="ts">
	// 9.1 Settings and 9.2 for a guest: Sound (Music with the track and Next,
	// Sound effects, M on desktop), You (signed in: your profile, your ship,
	// Watched places, Sign out, Delete my account; a guest gets Sign in),
	// Display (Detail, and two switches remembered for when you arrive) and
	// Help (Controls, Credits).
	import type { DetailMode } from '#lib/engine/api.ts';
	import Icon from '#lib/components/Icon.svelte';
	import NowPlaying from '#lib/components/NowPlaying.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import Row from '#lib/components/Row.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import SettingsGroup from '#lib/components/SettingsGroup.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import Button from '#lib/components/Button.svelte';
	import { messages } from '#lib/i18n/messages.ts';

	let {
		music,
		effects,
		muted = false,
		me,
		detail,
		software = false,
		linksOnArrive,
		mineOnArrive,
		signingOut = false,
		error,
		onMusic,
		onNext,
		onEffects,
		onUnmute,
		onEdit,
		onWatched,
		onSignOut,
		onDelete,
		onSignIn,
		onDetail,
		onLinks,
		onMine,
		onControls,
		onCredits,
		onClose
	}: {
		/** Music on or off, and the track playing (or next to play). */
		music: { on: boolean; title: string; author: string };
		/** The sound effects are on. */
		effects: boolean;
		/** All sound is muted (M): a line says so first in Sound, with Unmute. */
		muted?: boolean;
		/** You, signed in; null for a guest. `ship` by name; `watched` the places you watch, in words. */
		me: { name: string; handle: string; hue: number; ship: string; watched: string } | null;
		detail: DetailMode;
		/** The sky draws without a GPU: Auto keeps detail low. */
		software?: boolean;
		linksOnArrive: boolean;
		mineOnArrive: boolean;
		signingOut?: boolean;
		/** Signing out did not finish, in words. */
		error?: string;
		onMusic: (on: boolean) => void;
		onNext: () => void;
		onEffects: (on: boolean) => void;
		onUnmute: () => void;
		onEdit: () => void;
		onWatched: () => void;
		onSignOut: () => void;
		onDelete: () => void;
		onSignIn: () => void;
		onDetail: (mode: DetailMode) => void;
		onLinks: (on: boolean) => void;
		onMine: (on: boolean) => void;
		onControls: () => void;
		onCredits: () => void;
		onClose: () => void;
	} = $props();

	const uid = $props.id();
	const [beforeKey, afterKey] = messages.mutesAllSound('\u0000').split('\u0000');
</script>

{#snippet muteHint()}
	{beforeKey}<span class="sk-kbd">M</span>{afterKey}
{/snippet}

{#snippet unmute()}
	<Button onclick={onUnmute}>{messages.unmute}</Button>
{/snippet}

{#snippet edit()}
	<Button onclick={onEdit}>{messages.edit}</Button>
{/snippet}

<Panel label={messages.settings} size="tall" {onClose}>
	{#snippet head()}
		<div class="sk-panel__titles"><h2 class="sk-h2">{messages.settings}</h2></div>
	{/snippet}

	<SettingsGroup title={messages.sound} hint={muteHint} hintDesktop>
		{#if muted}
			<Row
				mark="plain"
				icon="muted"
				title={messages.muted}
				sub={messages.mutedSub}
				action={unmute}
			/>
		{/if}
		<Toggle label={messages.music} hint={messages.musicHint} on={music.on} onChange={onMusic} />
		{#if music.on}
			<NowPlaying title={music.title} author={music.author} {onNext} />
		{/if}
		<Toggle
			label={messages.soundEffects}
			hint={messages.soundEffectsHint}
			on={effects}
			onChange={onEffects}
		/>
	</SettingsGroup>

	{#if me}
		<SettingsGroup
			title={messages.you}
			more={{ label: messages.deleteMyAccount, danger: true, onclick: onDelete }}
		>
			<Row
				person={{ name: me.name, hue: me.hue }}
				title={me.name}
				sub={messages.handleOf(me.handle)}
				action={edit}
			/>
			<Row mark="plain" icon="ship" title={messages.yourShip} sub={me.ship} />
			<Row
				mark="plain"
				icon="bell"
				title={messages.watchedPlaces}
				sub={me.watched || messages.watchingNone}
				go
				onclick={onWatched}
			/>
			<Row
				mark="plain"
				icon="signOut"
				title={messages.signOut}
				onclick={() => !signingOut && onSignOut()}
			/>
		</SettingsGroup>
		{#if error}
			<p class="sk-composer__error" role="alert"><Icon name="alert" size={14} />{error}</p>
		{/if}
	{:else}
		<SettingsGroup label={messages.signIn}>
			<Row
				mark="plain"
				icon="signIn"
				title={messages.signIn}
				sub={messages.signInSub}
				go
				onclick={onSignIn}
			/>
		</SettingsGroup>
	{/if}

	<SettingsGroup title={messages.display}>
		<div class="sk-set__item">
			<b aria-hidden="true">{messages.detail}</b>
			<Segmented
				label={messages.detail}
				items={[
					{ value: 'auto', label: messages.detailAuto },
					{ value: 'low', label: messages.detailLow },
					{ value: 'high', label: messages.detailHigh }
				]}
				value={detail}
				onChange={(value) => onDetail(value as DetailMode)}
			/>
			<span class="sk-quiet" id="{uid}-detail">
				{software ? messages.detailSoftware : messages.detailHint}
			</span>
		</div>
		<Toggle
			label={messages.linksOnArrive}
			hint={messages.linksOnArriveHint}
			on={linksOnArrive}
			onChange={onLinks}
		/>
		{#if me}
			<Toggle
				label={messages.mineOnArrive}
				hint={messages.mineOnArriveHint}
				on={mineOnArrive}
				onChange={onMine}
			/>
		{/if}
	</SettingsGroup>

	<SettingsGroup title={messages.help}>
		<Row
			mark="plain"
			icon="keyboard"
			title={messages.controls}
			sub={messages.controlsSub}
			go
			onclick={onControls}
		/>
		<Row
			mark="plain"
			icon="book"
			title={messages.credits}
			sub={messages.creditsSub}
			go
			onclick={onCredits}
		/>
	</SettingsGroup>
</Panel>
