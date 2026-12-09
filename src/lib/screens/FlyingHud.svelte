<script lang="ts">
	import type { Snippet } from 'svelte';
	import Dock from '#lib/components/Dock.svelte';
	import FlightPad from '#lib/components/FlightPad.svelte';
	import Stick from '#lib/components/Stick.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import WhereCard from '#lib/components/WhereCard.svelte';
	import type { FlightMode } from '#lib/components/types.ts';

	let {
		where,
		flight,
		toast,
		active,
		youNew = false,
		soundOn = false,
		muted = false,
		onSteer,
		onThrottle,
		onStop,
		onSomewhere,
		onNotes,
		onWrite,
		onSound,
		onSettings,
		onYou,
		onHome,
		onToastAction,
		search,
		panel
	}: {
		/** "Near Vega" and its second line, already in words. */
		where: { near: string; sub?: string };
		flight: { mode: FlightMode; reading: string; throttle: number };
		/** A short line under the top bar, with one action at most; `link` for a link you carry, `station` for a station handed to you. */
		toast?: {
			text: string | { before: string; strong: string; after: string };
			action?: string;
			variant?: 'plain' | 'link' | 'station';
		};
		/** The Dock item running now (Somewhere during autopilot). */
		active?: 'notes' | 'somewhere' | 'write';
		youNew?: boolean;
		/** Music is on. */
		soundOn?: boolean;
		/** All sound is muted: the sound button unmutes. */
		muted?: boolean;
		/** Thumb stick, below desktop: x right, y up, -1..1; 0, 0 on release. */
		onSteer: (x: number, y: number) => void;
		onThrottle: (value: number) => void;
		onStop: () => void;
		onSomewhere: () => void;
		onNotes: () => void;
		onWrite: () => void;
		onSound: () => void;
		/** The gear: Settings, for guests too. */
		onSettings: () => void;
		onYou: () => void;
		/** The brand flies home (as H does). */
		onHome?: () => void;
		onToastAction?: () => void;
		/** The live search field for the top bar. */
		search?: Snippet;
		/** An open panel (You, notes): a sheet over the HUD on phone, beside it from tablet. */
		panel?: Snippet;
	} = $props();
</script>

<!-- glass over the sky: only the pieces take pointers, the rest reaches the sky behind -->
<div class={['sk-app', 'screen', panel && 'sk-app--panel']}>
	<TopBar
		{youNew}
		{soundOn}
		{muted}
		notesOn={active === 'notes'}
		{search}
		{onNotes}
		{onSomewhere}
		{onSound}
		{onSettings}
		{onYou}
		{onHome}
	/>
	{#if toast}
		<div class="sk-toastbar">
			<span class="part hit">
				<Toast
					text={toast.text}
					variant={toast.variant}
					action={toast.action}
					onAction={onToastAction}
				/>
			</span>
		</div>
	{/if}
	<div class="sk-hud sk-hud--where hit"><WhereCard near={where.near} sub={where.sub} /></div>
	<div class="sk-hud sk-hud--stick hit"><Stick {onSteer} /></div>
	<div class="sk-hud sk-hud--br hit">
		<FlightPad
			mode={flight.mode}
			reading={flight.reading}
			throttle={flight.throttle}
			{onThrottle}
			{onStop}
		/>
	</div>
	<span class="part hit"><Dock {active} {onNotes} {onSomewhere} {onWrite} /></span>
	{#if panel}<span class="part hit">{@render panel()}</span>{/if}
</div>

<style>
	.screen {
		height: 100%;
		background: none;
		pointer-events: none;
	}
	.hit {
		pointer-events: auto;
	}
	.part {
		display: contents;
	}
</style>
