// Every string people read, in one place. Rules: .ai/rules/copy.md.
import {
	HANDLE_MAX_CHARS,
	HANDLE_MIN_CHARS,
	NAME_MAX_CHARS,
	NOTE_MAX_CHARS,
	PHOTO_MAX_BYTES
} from '#lib/limits.ts';

const HUE_NAMES: Record<number, string> = {
	40: 'Amber',
	10: 'Coral',
	330: 'Rose',
	270: 'Violet',
	220: 'Blue',
	190: 'Sky',
	150: 'Green',
	90: 'Lime'
};

const mb = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;
const count = (n: number) => Math.round(n).toLocaleString('en-US');
const characters = (n: number) => (n === 1 ? '1 character' : `${count(n)} characters`);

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

	// accounts: sign in (1.3), the link (1.4), who is flying (1.5), you (5.2)
	close: 'Close',
	signInTitle: 'Sign in to leave notes',
	signInBody: 'Anyone can fly. Sign in to write, reply, and keep your path between visits.',
	continueWithGoogle: 'Continue with Google',
	or: 'or',
	email: 'Email',
	emailPlaceholder: 'you@example.com',
	emailHint: 'We send a sign-in link. No password.',
	emailNotAnAddress: 'That is not an email address. Check it, like you@example.com.',
	sendMeALink: 'Send me a link',
	sending: 'Sending',
	keepFlyingAsGuest: 'Keep flying as a guest',
	checkYourEmail: 'Check your email',
	/** The address is shown in bold where it sits in this sentence. */
	linkSentTo: (email: string) =>
		`We sent a sign-in link to ${email}. Open it on this device and you are in.`,
	nothingYet: 'Nothing yet? It can take a minute, and it may be in spam.',
	sentAnother: 'We sent another link. It can take a minute, and it may be in spam.',
	sendItAgain: 'Send it again',
	useADifferentEmail: 'Use a different email',
	linkNotSent: 'The link could not be sent. Check the address and try again.',
	googleNotOpened: 'Google sign-in did not open. Try again, or use an email link.',

	whoIsFlying: 'Who is flying?',
	whoIsFlyingBody: 'This is how others see you next to your notes and your ship.',
	name: 'Name',
	nameHint: `Up to ${NAME_MAX_CHARS} characters.`,
	handle: 'Handle',
	handleHint: `${HANDLE_MIN_CHARS} to ${HANDLE_MAX_CHARS} letters, numbers or _. People find you by it.`,
	yourColour: 'Your colour',
	/** A colour of the hue picker by its degree, as it is read aloud. */
	hueName: (hue: number) => HUE_NAMES[hue] ?? `Hue ${hue}`,
	colourHint: "Your ship's light and your path take this colour.",
	saving: 'Saving',
	nameEmpty: 'Your name is empty. Write the name others will see.',
	nameTooLong: (length: number) =>
		`That name is ${characters(length)}. Names can be up to ${NAME_MAX_CHARS}.`,
	handleTooShort: (length: number) =>
		`That handle is ${characters(length)}. Handles need at least ${HANDLE_MIN_CHARS}.`,
	handleTooLong: (length: number) =>
		`That handle is ${characters(length)}. Handles can be up to ${HANDLE_MAX_CHARS}.`,
	handleCharacters: 'A handle can only have letters, numbers and _. Take out the rest.',
	handleReserved: (handle: string) => `@${handle} is kept for syokspace. Try another.`,
	handleTaken: (handle: string) => `@${handle} is taken. Try another.`,
	pickAColour: 'Pick a colour for your ship.',
	profileNotSaved: 'That did not save. Check your name and handle, then try again.',

	signOut: 'Sign out',
	signOutFailed: 'Signing out did not finish. Try again.',

	// errors any account step can meet
	offline: 'You are offline. Check your connection and try again.',
	tooManyTries: 'Too many tries for now. Wait a few minutes and try again.',
	somethingWentWrong: 'Something went wrong on our side. Try again in a moment.',

	// the page Google and the email link come back to
	signingYouIn: 'Signing you in',
	signInDidNotFinish: 'Sign-in did not finish.',
	linkDidNotWork: 'The link may have expired or been used already. Sign in again from the sky.',
	googleDidNotFinish: 'Google sign-in did not finish.',
	googleTryAgain: 'You can try again from the sky, or sign in with an email link.',
	backToTheSky: 'Back to the sky',

	charactersANote: 'characters a note',
	photoHint: `One photo, up to ${mb(PHOTO_MAX_BYTES)}`,
	photoTooBig: (bytes: number) =>
		`That photo is ${mb(bytes)}. Photos can be up to ${mb(PHOTO_MAX_BYTES)}.`,
	charactersLeft: (left: number) => `${left} left`,
	charactersLeftOf: (text: string) => `${NOTE_MAX_CHARS - [...text].length} left`
} as const;
