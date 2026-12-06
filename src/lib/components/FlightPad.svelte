<script lang="ts">
	import IconButton from '#lib/components/IconButton.svelte';
	import { messages } from '#lib/i18n/messages.ts';
	import type { FlightMode } from '#lib/components/types.ts';

	let {
		mode,
		reading,
		throttle,
		onThrottle,
		onStop
	}: {
		mode: FlightMode;
		/** The second line, already in words: "0.6 ly a second", "to Altair". */
		reading: string;
		/** 0..1; the gauge fills gold with it. */
		throttle: number;
		onThrottle: (value: number) => void;
		onStop: () => void;
	} = $props();

	const MODE = {
		cruising: messages.modeCruising,
		still: messages.modeStill,
		autopilot: messages.modeAutopilot,
		following: messages.modeFollowing
	} as const;
	const STEP = 0.1;
	// a full drag from empty to full, in CSS pixels of pointer travel
	const DRAG_FULL = 160;

	const clamp = (v: number) => Math.min(1, Math.max(0, v));
	const level = $derived(clamp(throttle));

	function key(e: KeyboardEvent) {
		const to: Record<string, number> = {
			ArrowUp: level + STEP,
			ArrowRight: level + STEP,
			ArrowDown: level - STEP,
			ArrowLeft: level - STEP,
			PageUp: level + 0.25,
			PageDown: level - 0.25,
			Home: 0,
			End: 1
		};
		if (!(e.key in to)) return;
		e.preventDefault();
		onThrottle(clamp(to[e.key]));
	}

	let drag: { id: number; y: number; from: number } | null = null;

	function down(e: PointerEvent) {
		drag = { id: e.pointerId, y: e.clientY, from: level };
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			// not a tracked pointer
		}
	}
	function move(e: PointerEvent) {
		if (drag?.id !== e.pointerId) return;
		onThrottle(clamp(drag.from + (drag.y - e.clientY) / DRAG_FULL));
	}
	function up(e: PointerEvent) {
		if (drag?.id === e.pointerId) drag = null;
	}
</script>

<div class="sk-flight sk-glass">
	<div
		class="throttle"
		role="slider"
		tabindex="0"
		aria-label={messages.throttle}
		aria-orientation="vertical"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(level * 100)}
		aria-valuetext={`${MODE[mode]}, ${reading}`}
		onkeydown={key}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
	>
		<div class="sk-flight__gauge">
			<div class="sk-flight__fill" style:height={`${level * 100}%`}></div>
		</div>
		<div class="sk-flight__read">
			<span class="sk-flight__speed">{MODE[mode]}</span>
			<span class="sk-flight__hint">{reading}</span>
		</div>
	</div>
	<IconButton icon="pause" size={16} label={messages.stop} onclick={onStop} />
</div>

<style>
	/* gauge and read-out together are the throttle: a drag up or down, or the arrow keys */
	.throttle {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		border-radius: var(--radius-pill);
		touch-action: none;
		cursor: ns-resize;
	}
</style>
