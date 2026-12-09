<script lang="ts">
	// The one place Lucide is imported. Line icons, 2px stroke; the spark is the one filled mark.
	import type { Component } from 'svelte';
	import type { LucideProps } from '@lucide/svelte';
	import type { IconName } from '#lib/components/types.ts';
	import Navigation2 from '@lucide/svelte/icons/navigation-2';
	import TextAlignStart from '@lucide/svelte/icons/text-align-start';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Pause from '@lucide/svelte/icons/pause';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Check from '@lucide/svelte/icons/check';
	import Search from '@lucide/svelte/icons/search';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import X from '@lucide/svelte/icons/x';
	import Link from '@lucide/svelte/icons/link';
	import Reply from '@lucide/svelte/icons/reply';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ImageIcon from '@lucide/svelte/icons/image';
	import LocateFixed from '@lucide/svelte/icons/locate-fixed';
	import Bell from '@lucide/svelte/icons/bell';
	import Hexagon from '@lucide/svelte/icons/hexagon';
	import Mail from '@lucide/svelte/icons/mail';
	import MailOpen from '@lucide/svelte/icons/mail-open';
	import Lock from '@lucide/svelte/icons/lock';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Calendar from '@lucide/svelte/icons/calendar';
	import Settings from '@lucide/svelte/icons/settings';
	import Keyboard from '@lucide/svelte/icons/keyboard';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import LogIn from '@lucide/svelte/icons/log-in';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Music from '@lucide/svelte/icons/music';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import ArrowRightLeft from '@lucide/svelte/icons/arrow-right-left';

	const LINE: Record<Exclude<IconName, 'spark'>, Component<LucideProps>> = {
		ship: Navigation2,
		notes: TextAlignStart,
		sound: Volume2,
		muted: VolumeX,
		user: UserRound,
		pause: Pause,
		pen: PenLine,
		check: Check,
		search: Search,
		alert: CircleAlert,
		close: X,
		link: Link,
		reply: Reply,
		back: ChevronLeft,
		image: ImageIcon,
		place: LocateFixed,
		bell: Bell,
		station: Hexagon,
		letter: Mail,
		letterOpen: MailOpen,
		lock: Lock,
		plus: Plus,
		next: ChevronRight,
		down: ChevronDown,
		calendar: Calendar,
		settings: Settings,
		keyboard: Keyboard,
		book: BookOpen,
		signIn: LogIn,
		signOut: LogOut,
		music: Music,
		skip: SkipForward,
		more: Ellipsis,
		handOver: ArrowRightLeft
	};

	let {
		name,
		size = 18,
		tint
	}: {
		name: IconName;
		size?: number;
		/** Its meaning's colour where the place it sits gives another (a station in a toast). */
		tint?: 'ice';
	} = $props();
</script>

{#if name === 'spark'}
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
		<path
			d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z"
			fill="currentColor"
		/>
	</svg>
{:else}
	{@const Line = LINE[name]}
	<Line
		{size}
		strokeWidth={2}
		aria-hidden="true"
		style={tint ? `color: var(--${tint})` : undefined}
	/>
{/if}
