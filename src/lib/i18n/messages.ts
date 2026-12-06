// Every string people read, in one place. Rules: .ai/rules/copy.md.
import { NOTE_MAX_CHARS, PHOTO_MAX_BYTES } from '#lib/limits.ts';

const mb = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;
const count = (n: number) => Math.round(n).toLocaleString('en-US');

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

	placingNotes: (n: number) => `Placing ${count(n)} notes`,

	realStars: 'real stars',
	realGalaxies: 'real galaxies',
	/** A whole number as people read it: 109,390. */
	count,

	// top bar, dock, flying
	brandHome: 'syokspace, fly home',
	search: 'Search',
	searchPlaceholder: 'Stars, stations, @people',
	notes: 'Notes',
	takeMeSomewhere: 'Take me somewhere',
	somewhere: 'Somewhere',
	write: 'Write',
	sound: 'Sound',
	you: 'You',
	youSomethingNew: 'You, something new',
	actions: 'Actions',
	whereYouAre: 'Where you are',
	stickLabel: 'Thumb stick to steer',
	throttle: 'Throttle',
	stop: 'Stop',
	modeCruising: 'Cruising',
	modeStill: 'Holding still',
	modeAutopilot: 'Autopilot',

	// readings, joined with a middle dot by facts()
	near: (place: string) => `Near ${place}`,
	between: (a: string, b: string) => `Between ${a} and ${b}`,
	fromTheSun: (distance: string) => `${distance} from the Sun`,
	openSpace: 'Open space',
	// places and regions the sky names
	placeSun: 'Sun',
	placeMilkyWay: 'Milky Way',
	regionSolarSystem: 'The solar system',
	regionNeighbourhood: "The Sun's neighbourhood",
	regionIntergalactic: 'Intergalactic space',
	placeUncharted: 'Uncharted star',
	nearTheSun: 'Near the Sun',
	/** Others are near you: said in words, never as a count of people. */
	othersNearby: 'Others flying nearby',
	toGo: (distance: string) => `${distance} to go`,
	toPlace: (place: string) => `to ${place}`,
	autopilotEngaged: (place: string) => `Autopilot engaged. Heading to ${place}.`,
	facts: (parts: string[]) => parts.join(' · '),

	charactersANote: 'characters a note',
	photoHint: `One photo, up to ${mb(PHOTO_MAX_BYTES)}`,
	photoTooBig: (bytes: number) =>
		`That photo is ${mb(bytes)}. Photos can be up to ${mb(PHOTO_MAX_BYTES)}.`,
	charactersLeft: (left: number) => `${left} left`,
	charactersLeftOf: (text: string) => `${NOTE_MAX_CHARS - [...text].length} left`
} as const;
