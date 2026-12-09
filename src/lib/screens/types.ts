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
	/** A removed note: only that it was removed shows, and its replies. */
	removed?: boolean;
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
export type YouTab = 'updates' | 'notes' | 'stations';

/** An invitation as You, Stations shows it (6.4). */
export type InvitationModel = {
	/** The station's id. */
	id: string;
	/** Who invited you: the station's founder. */
	from: string;
	fromHue: number;
	name: string;
	/** "Beside Vega". */
	sub: string;
	faces: { name: string; hue: number }[];
	/** Your answer is on its way. */
	busy: boolean;
};

/** One of your stations as a row: "Night shift", "Beside Deneb", Keeps it when you founded it. */
export type StationRowModel = { id: string; name: string; sub: string; keeps: boolean };

/** A person of a station as its People tab lists them. */
export type PersonModel = {
	id: string;
	name: string;
	handle: string;
	hue: number;
	me: boolean;
	role: 'founder' | 'member' | 'invited';
};

/** A letter as a block (sk-letter). */
export type LetterModel = {
	id: string;
	seal: 'sealed' | 'opened';
	title: string;
	when: string;
	text?: string;
	photo?: { src: string; alt: string } | null;
};
