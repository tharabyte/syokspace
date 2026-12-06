<script lang="ts">
	// 9.6 Controls: what each key, mouse button and gesture does, on the
	// keyboard and mouse or on touch; it opens on the one in use.
	import KeyList from '#lib/components/KeyList.svelte';
	import SettingsGroup from '#lib/components/SettingsGroup.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import type { KeyPart } from '#lib/components/types.ts';
	import { messages } from '#lib/i18n/messages.ts';
	import type { ControlsTab } from '#lib/state/settings.svelte.ts';
	import SettingsStep from './SettingsStep.svelte';

	let {
		tab,
		onTab,
		onBack
	}: {
		tab: ControlsTab;
		onTab: (tab: ControlsTab) => void;
		onBack: () => void;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-device`;
	const k = (key: string): KeyPart => ({ key });
	const or: KeyPart = { word: messages.or };
	const g = (gesture: string): KeyPart => ({ gesture });

	const keys = [
		{ what: messages.keySpeed, how: [k('W'), k('S')] },
		{ what: messages.keyTurn, how: [k('←'), k('→'), or, k('A'), k('D')] },
		{ what: messages.keyPitch, how: [k('↑'), k('↓')] },
		{ what: messages.keyRoll, how: [k('Q'), k('E')] },
		{ what: messages.keyBoost, how: [k(messages.keyCapShift)] },
		{ what: messages.stop, how: [k(messages.keyCapSpace)] },
		{ what: messages.keyFlyHere, how: [k('F')] },
		{ what: messages.keyHome, how: [k('H')] },
		{ what: messages.search, how: [k('/'), or, k(messages.keyCapCtrl), { word: '+' }, k('K')] },
		{ what: messages.keyMute, how: [k('M')] }
	];
	const mouse = [
		{ what: messages.steer, how: [g(messages.gestureDrag)] },
		{ what: messages.lookAround, how: [g(messages.gestureRightDrag)] },
		{ what: messages.keySpeed, how: [g(messages.gestureWheel)] },
		{ what: messages.openAThing, how: [g(messages.gestureClick)] }
	];
	// a pinch changes speed, like the slider (engine/input.ts)
	const touch = [
		{ what: messages.steer, how: [g(messages.gestureStick)] },
		{
			what: messages.keySpeed,
			how: [g(messages.gestureSlider), or, g(messages.gesturePinch)]
		},
		{ what: messages.openAThing, how: [g(messages.gestureTap)] }
	];
</script>

<SettingsStep title={messages.controls} {onBack}>
	<Tabs
		label={messages.device}
		items={[
			{ value: 'keys', label: messages.keyboardAndMouse },
			{ value: 'touch', label: messages.touch }
		]}
		value={tab}
		{panelId}
		onChange={(value) => onTab(value as ControlsTab)}
	/>
	<div
		class="device"
		id={panelId}
		role="tabpanel"
		aria-label={tab === 'keys' ? messages.keyboardAndMouse : messages.touch}
	>
		{#if tab === 'keys'}
			<SettingsGroup title={messages.keyboard} list={false} hint={messages.keysHint}>
				<KeyList rows={keys} />
			</SettingsGroup>
			<SettingsGroup title={messages.mouse} list={false}>
				<KeyList rows={mouse} />
			</SettingsGroup>
		{:else}
			<SettingsGroup label={messages.touch} list={false} hint={messages.touchHint}>
				<KeyList rows={touch} />
			</SettingsGroup>
		{/if}
	</div>
</SettingsStep>

<style>
	.device {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}
</style>
