// Every string people read, in one place. Rules: .ai/rules/copy.md.
import { NOTE_MAX_CHARS, PHOTO_MAX_BYTES } from '#lib/limits.ts';

const mb = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;

export const messages = {
	brand: 'syokspace',
	tagline: 'The universe, as far as you want to fly.',

	loaderSteps: [
		'Downloading the star catalogue',
		'Galaxy surveys',
		'Placing the notes',
		'Building the universe',
		'The Milky Way',
		'Your ship',
		'The first frames'
	],
	loaderFailed: 'The sky did not load.',
	tryAgain: 'Try again',

	welcomeEyebrow: 'Your ship is just outside the solar system',
	welcomeBody:
		'Real stars and galaxies, placed where astronomers measured them. Past the catalogues the sky is generated, and it stays put. Leave a note on any of it. Nobody owns a star.',
	startFlying: 'Start flying',
	signIn: 'Sign in',
	hintTouch: 'Thumb stick to steer · tap anything to open it',
	hintDesktop: 'W or scroll for speed · drag to steer · click anything to open it',

	charactersANote: 'characters a note',
	photoHint: `One photo, up to ${mb(PHOTO_MAX_BYTES)}`,
	photoTooBig: (bytes: number) =>
		`That photo is ${mb(bytes)}. Photos can be up to ${mb(PHOTO_MAX_BYTES)}.`,
	charactersLeft: (left: number) => `${left} left`,
	charactersLeftOf: (text: string) => `${NOTE_MAX_CHARS - [...text].length} left`
} as const;
