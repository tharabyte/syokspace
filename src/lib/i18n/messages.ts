// Every string people read, in one place. Rules: .ai/rules/copy.md.
import {
	HANDLE_MAX_CHARS,
	HANDLE_MIN_CHARS,
	LINKS_PER_NOTE,
	NAME_MAX_CHARS,
	NOTE_MAX_CHARS,
	NOTES_PER_DAY,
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

const mb = (bytes: number) => `${Math.max(0.1, Math.round((bytes / 1024 / 1024) * 10) / 10)} MB`;
const count = (n: number) => Math.round(n).toLocaleString('en-US');
const characters = (n: number) => (n === 1 ? '1 character' : `${count(n)} characters`);
const plural = (n: number, one: string, many: string) =>
	n === 1 ? `1 ${one}` : `${count(n)} ${many}`;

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
	charactersLeftOf: (text: string) => `${NOTE_MAX_CHARS - [...text].length} left`,
	/** A photo's size as people read it: 2.1 MB. */
	megabytes: mb,

	// a place's notes (3.1, 3.8)
	starIn: (constellation: string) => `Star in ${constellation}`,
	star: 'Star',
	galaxy: 'Galaxy',
	notesCount: (n: number) => plural(n, 'note', 'notes'),
	whichNotes: 'Which notes',
	recent: 'Recent',
	linkedHere: 'Linked here',
	moreNotes: 'More notes',
	loadingNotes: 'Finding the notes here',
	notesNotLoaded: 'The notes did not load.',
	followShip: 'Follow ship',
	/** a ship's tag in the sky, for screen readers */
	followName: (name: string) => `Follow ${name}`,
	modeFollowing: 'Following',
	steerToLetGo: 'Steer to let go',
	watchPlace: (place: string) => `Watch ${place}`,
	updates: 'Updates',
	whatsForYou: 'What to show',
	nothingNewYet: 'Nothing new yet.',
	nothingNewYetBody:
		'Replies and links to your notes, and new notes at places you watch, show here.',
	settings: 'Settings',
	music: 'Music',
	musicHint: 'Calm tracks while you fly',
	updatesNotLoaded: 'Updates did not load.',
	someone: 'Someone',
	repliedOn: (who: string, place: string) => `${who} replied on ${place}`,
	linkedYourNote: (who: string) => `${who} linked your note`,
	fromANoteOn: (place: string) => `From a note on ${place}`,
	wroteOn: (who: string, place: string) => `${who} wrote on ${place}`,
	watchingNotChanged: 'Watching did not change. Try again.',
	watchesFull: 'You watch as many places as you can. Stop watching one first.',
	findingUpdates: 'Finding updates',
	noNotesHere: 'Nobody has left a note here yet.',
	noNotesHereBody: 'Write one, and everyone who flies past can read it.',
	nothingLinkedHere: 'No notes from other places link here yet.',
	writeANote: 'Write a note',

	// a note (NoteCard)
	aTraveller: 'A traveller',
	handleOf: (handle: string) => `@${handle}`,
	onPlace: (place: string) => `on ${place}`,
	justNow: 'just now',
	/** Time since, short: 5m, 2h, 1d, 1w, 3mo, 2y. */
	timeAgo: (n: number, unit: 'm' | 'h' | 'd' | 'w' | 'mo' | 'y') => `${n}${unit}`,
	photoBy: (name: string) => `Photo by ${name}`,
	notesBy: (name: string) => `Notes by ${name}`,
	reply: 'Reply',
	replyCount: (n: number) => plural(n, 'reply', 'replies'),
	link: 'Link',
	/** The target is shown in bold where it sits in this sentence. */
	linksTo: (target: string) => `Links to ${target}`,
	theirNote: (name: string) => `${name}'s note`,
	yourNote: 'your note',
	aNote: 'a note',
	aPlace: 'a place',
	theirNoteOn: (name: string, place: string) => `${name}'s note on ${place}`,
	yourNoteOn: (place: string) => `Your note on ${place}`,
	/** The same, inside a sentence. */
	yourNoteOnInline: (place: string) => `your note on ${place}`,
	quoted: (text: string) => `\u201c${text}\u201d`,

	// a note and its replies (3.3)
	back: 'Back',
	aNoteOn: (place: string) => `A note on ${place}`,
	noteOn: (place: string) => `Note on ${place}`,
	noteGone: 'This note is not here any more.',
	moreReplies: 'More replies',
	linkedFrom: 'Linked from',
	replyTo: (name: string) => `Reply to ${name}`,
	addAReply: 'Add a reply',
	replyTooLong: (length: number) =>
		`That reply is ${characters(length)}. Replies can be up to ${NOTE_MAX_CHARS}.`,
	replyNotSent: 'That reply did not go. Check it and try again.',

	// write a note (3.2, 3.4)
	onPlaceTitle: (place: string) => `On ${place}`,
	yourNoteLabel: 'Your note',
	charactersOver: (over: number) => `${count(over)} over`,
	photo: 'Photo',
	takeThePhotoOff: 'Take the photo off',
	takeTheLinkOff: 'Take the link off',
	photoNotAPicture: 'That file is not a photo. Pick a jpg, png, webp or heic.',
	photoUnreadable: 'This browser cannot open that photo. Try a jpg or png.',
	everyoneCanRead: (place: string) => `Everyone who flies past ${place} can read it.`,
	postNote: 'Post note',
	posting: 'Posting',
	notesADay: (time: string) =>
		`You can leave ${NOTES_PER_DAY} notes a day. The next one can go up at ${time}.`,
	noteNotPosted: 'That note did not post. Check it and try again.',
	/** A post that may have gone up: the line dropped or the server did not answer. */
	noteMaybePosted: 'We could not tell if your note went up. Post again; it will not go up twice.',
	/** The note a new note links to was taken down. */
	linkedNoteGone: 'The note you linked to is gone.',
	noteLeftOn: (place: string) => `Note left on ${place}.`,
	tapAStarToWrite: 'Tap a star, or fly close to one, to write there.',

	// linking (3.5 to 3.9)
	linkTo: (target: string) => `Link to ${target}`,
	aNewNote: 'A new note',
	linkNextNoteBody:
		'Fly anywhere and write. Your next note links back to this one, and a dotted line joins the two places.',
	linkMyNextNote: 'Link my next note',
	orANoteYouWrote: 'Or a note you wrote',
	searchYourNotes: 'Search your notes',
	linkedDone: 'Linked.',
	alreadyLinked: 'Those two notes are already linked.',
	tooManyLinks: `That note already has ${LINKS_PER_NOTE} links, the most one note can make.`,
	linkNotMade: 'The link did not go through. Try again.',
	notesYouWriteShowHere: 'Notes you write show up here.',
	nothingFound: (query: string) => `Nothing found for ${query}.`,
	/** The carried note is shown in bold where it sits in this sentence. */
	nextNoteLinksTo: (target: string) => `Your next note links to ${target}`,
	drop: 'Drop',
	linkThisNoteTo: 'Link this note to',
	searchPlacesAndNotes: 'Search places and your notes',
	pickedUp: 'Picked up',
	placesYouPassed: 'Places you passed',
	yourNotes: 'Your notes',
	places: 'Places',
	noLink: 'No link',
	done: 'Done',
	nothingToLinkYet: 'Places you pass and notes you write show up here.',

	// search (4.1)
	searchResults: 'Search results',
	people: 'People',
	nothingByThatName: 'Nothing by that name.',
	/** What a search found, said to screen readers: places by count, people never counted. */
	foundSummary: (places: number, people: boolean) => {
		const found = places > 0 ? [plural(places, 'place', 'places')] : [];
		if (people) found.push(places > 0 ? 'and people by that name' : 'People by that name');
		return found.join(', ');
	},

	// the notes feed (4.2)
	nearYou: 'Near you',
	findingNotes: 'Finding notes',
	yours: 'Yours',
	/** Near you came up empty among the newest notes; Take me somewhere sits under it. */
	noNotesNear: (ly: number) => `None of the newest notes are within ${count(ly)} light years.`,
	/** A More round of Near you found nothing more. */
	noMoreNear: 'None near you among the newest notes.',
	signInToSeeYourNotes: 'Sign in to see your notes.',
	noNotesYet: 'No notes yet.',
	noNotesYetBody: 'Notes people leave anywhere show up here.',

	// a traveller (5.1)
	flyingSince: (month: string) => `flying since ${month}`
} as const;
