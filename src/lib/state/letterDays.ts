// The days a letter deals in, as a date input holds them, in this device's
// time zone. Plain functions, so the dates they make are never runes state.
import { latestOpensAt } from '#lib/letter.ts';

/** A day as a date input holds it: 2027-02-14. */
export function dateInput(d: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The start of a date input's day as an ISO time; '' when there is none. */
export function startOfDay(value: string): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!m) return '';
	return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toISOString();
}

/** The first day a letter written now may open (tomorrow) and the last. */
export function opensRange(now: number): { min: string; max: string } {
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	return { min: dateInput(tomorrow), max: dateInput(latestOpensAt(new Date(now))) };
}

/** A moment as a Date, for the letter rules that take one. */
export const moment = (now: number): Date => new Date(now);
