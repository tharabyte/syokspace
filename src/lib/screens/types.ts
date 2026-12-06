// Prop types the notes screens share.
import type { IconName } from '#lib/components/types.ts';

/** A note as a NoteCard shows it, with an id to act on. */
export type CardModel = {
	id: string;
	who: string;
	hue: number;
	mine: boolean;
	meta: string;
	text: string;
	photo: { src: string; alt: string } | null;
	links: string[];
	replies: number;
	arrived: boolean;
};

/** A row in a list: a place or a note. */
export type RowModel = {
	id: string;
	title: string;
	sub?: string;
	end?: string;
	mark: 'star' | 'link';
	icon: IconName;
};

/** A list that loads: what it has, whether it is still loading, what went wrong. */
export type Loading = { loading: boolean; error: string | null };

/** Which list You shows. */
export type YouTab = 'updates' | 'notes';
