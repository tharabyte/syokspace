// The rows of You, Updates, from what was read: replies and links to your
// notes and new notes where you watch, each in words, newest first.
import type { LinkRow, NoteRow, ProfileRow, ReplyRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { isRemoved } from '#lib/note.ts';
import { ago } from './noteWords.ts';

export type UpdateItem = {
	id: string;
	/**
	 * A reply, link or note opens its note; an invitation opens Stations; a
	 * letter opens Letters; a station handed to you opens it.
	 */
	kind: 'reply' | 'link' | 'note' | 'invite' | 'letter' | 'station';
	title: string;
	sub: string;
	end: string;
	/** When it was written (ISO), or when a letter's day came. */
	at: string;
	/** The note it opens: yours for a reply, the linking note, the new note. */
	note?: NoteRow;
};

export type UpdatesRead = {
	/** Your notes. */
	own: NoteRow[];
	/** Others' replies to your notes. */
	replies: ReplyRow[];
	/** Others' links to your notes. */
	links: LinkRow[];
	/** Others' notes where you watch. */
	notes: NoteRow[];
	/** The notes the links come from. */
	linking: NoteRow[];
	people: Map<string, ProfileRow>;
};

/**
 * Every update in words, newest first. A reply or link whose note is gone is
 * left out, and so is a removed note where you watch: nobody wrote it any more.
 */
export function buildUpdates(
	{ own, replies, links, notes, linking, people }: UpdatesRead,
	now: number
): UpdateItem[] {
	const name = (id: string) => people.get(id)?.name ?? messages.someone;
	const quote = (text: string) => messages.quoted(text.replace(/\s+/g, ' '));
	const yours = new Map(own.map((n) => [n.$id, n]));
	const from = new Map(linking.map((n) => [n.$id, n]));
	const items: UpdateItem[] = [];
	for (const r of replies) {
		const note = yours.get(r.noteId);
		if (!note) continue;
		items.push({
			id: `reply:${r.$id}`,
			kind: 'reply',
			title: messages.repliedOn(name(r.authorId), note.placeName),
			sub: quote(r.text),
			end: ago(r.$createdAt, now),
			at: r.$createdAt,
			note
		});
	}
	for (const l of links) {
		const note = from.get(l.fromNoteId);
		if (!note) continue;
		items.push({
			id: `link:${l.$id}`,
			kind: 'link',
			title: messages.linkedYourNote(name(l.authorId)),
			sub: messages.fromANoteOn(note.placeName),
			end: ago(l.$createdAt, now),
			at: l.$createdAt,
			note
		});
	}
	for (const n of notes) {
		if (isRemoved(n)) continue;
		items.push({
			id: `note:${n.$id}`,
			kind: 'note',
			title: messages.wroteOn(name(n.authorId), n.placeName),
			sub: quote(n.text),
			end: ago(n.$createdAt, now),
			at: n.$createdAt,
			note: n
		});
	}
	return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
