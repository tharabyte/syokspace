<script lang="ts">
	import { messages } from '#lib/i18n/messages.ts';

	let {
		onSteer
	}: {
		/** While held: x right, y up, each in -1..1 and never longer than 1 together. On release: 0, 0. */
		onSteer: (x: number, y: number) => void;
	} = $props();

	// The knob travels from the centre to the rim: (stick 112 - knob 48) / 2 = 32, two thirds of the knob.
	const TRAVEL_PCT = (100 * 32) / 48;

	let pad: HTMLDivElement;
	let held: number | null = null;
	let x = $state(0);
	let y = $state(0);

	function read(e: PointerEvent) {
		const r = pad.getBoundingClientRect();
		const radius = r.width / 2;
		let dx = (e.clientX - (r.left + radius)) / radius;
		let dy = -(e.clientY - (r.top + r.height / 2)) / radius;
		const len = Math.hypot(dx, dy);
		if (len > 1) {
			dx /= len;
			dy /= len;
		}
		x = dx;
		y = dy;
		onSteer(dx, dy);
	}

	function down(e: PointerEvent) {
		if (held !== null) return;
		held = e.pointerId;
		try {
			pad.setPointerCapture(e.pointerId);
		} catch {
			// a pointer the browser no longer tracks; moves on the pad still steer
		}
		read(e);
	}

	function move(e: PointerEvent) {
		if (e.pointerId === held) read(e);
	}

	function release(e: PointerEvent) {
		if (e.pointerId !== held) return;
		held = null;
		x = 0;
		y = 0;
		onSteer(0, 0);
	}
</script>

<div
	bind:this={pad}
	class="sk-stick hold"
	role="img"
	aria-label={messages.stickLabel}
	onpointerdown={down}
	onpointermove={move}
	onpointerup={release}
	onpointercancel={release}
	onlostpointercapture={release}
>
	<div class="sk-stick__knob" style:translate={`${x * TRAVEL_PCT}% ${-y * TRAVEL_PCT}%`}></div>
</div>

<style>
	/* the page must not scroll or zoom while a thumb steers */
	.hold {
		touch-action: none;
		user-select: none;
	}
</style>
