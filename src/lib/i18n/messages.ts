// Every string people read, in one place. Rules: .ai/rules/copy.md.
import {
	HANDLE_MAX_CHARS,
	HANDLE_MIN_CHARS,
	LETTER_MAX_CHARS,
	LETTER_OPENS_MAX_DAYS,
	LETTERS_PER_DAY,
	LINKS_PER_NOTE,
	NAME_MAX_CHARS,
	NOTE_MAX_CHARS,
	NOTES_PER_DAY,
	PHOTO_MAX_BYTES,
	STATION_NAME_MAX_CHARS,
	STATIONS_FOUNDED_MAX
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

const MODEL_NAMES: Record<string, string> = {
	'ancient-colony-ship': 'Ancient colony ship',
	'gangut-space-hub': 'Gangut hub',
	'giant-round-spacestation': 'Round station',
	'rotor-nexus': 'Rotor nexus',
	'station-a12': 'Station A12'
};

/** The ships by kind (engine/shipModel.ts ShipKind), as docs/credits/models.md names them. */
const SHIP_NAMES: Record<string, string> = {
	kestrel: 'Kestrel',
	nemesis: 'Nemesis',
	heron: 'Heron',
	atlas: 'Atlas',
	guardian: 'Guardian'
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
	theSun: 'the Sun',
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
	/** A letter's writer whose account is gone (their opened letters stay with whom they were for). */
	noLongerHere: 'Someone no longer here',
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

	// a removed note (3.10 to 3.13): its writer deleted it after others replied
	noteRemoved: 'This note was removed.',
	/** Names a removed note's card. */
	removedNote: 'Removed note',
	repliesClosed: 'Replies are closed.',
	aRemovedNote: 'a removed note',
	removedNoteOn: (place: string) => `A removed note on ${place}`,
	noteRemovedNoReply: 'That note was removed, so it takes no new replies.',
	noteRemovedNoLink: 'That note was removed, so nothing new can link to it.',
	yourReplyTo: (name: string, place: string) => `Your reply to ${name} on ${place}`,
	yourReplyToRemoved: (place: string) => `Your reply to a removed note on ${place}`,

	// delete your note (3.13)
	more: 'More',
	deleteNoteTitle: 'Delete your note?',
	/** Nobody else replied: it goes with everything on it. */
	deleteNoteBody: 'It goes for good, with its photo and its links.',
	/** Others replied: it stays as a removed note; `photo` when it has one. */
	deleteNoteKept: (photo: boolean) =>
		`${photo ? 'Its words and photo go' : 'Its words go'}. It has replies, so they stay and can still be read. Your note will show like this, with no name or colour:`,
	/** Names the removed note shown as it will read. */
	howItWillShow: 'How it will show',
	deleteNote: 'Delete note',
	noteDeleted: 'Your note is deleted.',
	noteRemovedDone: 'Your note is removed. Its replies stay.',
	noteNotDeleted: 'Your note was not deleted. Try again.',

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
	flyingSince: (month: string) => `flying since ${month}`,
	writeALetter: 'Write a letter',

	// stations (6.1 to 6.4)
	station: 'Station',
	stationBeside: (place: string) => `Station beside ${place}`,
	besidePlace: (place: string) => `Beside ${place}`,
	stations: 'Stations',
	yourStations: 'Your stations',
	keepsIt: 'Keeps it',
	youKeepIt: 'You keep it',
	invited: 'Invited',
	invitation: 'Invitation',
	/** The inviter's name is shown in bold where it sits in this sentence. */
	invitedYou: (who: string) => `${who} invited you`,
	accept: 'Accept',
	decline: 'Decline',
	findingStations: 'Finding your stations',
	stationsNotLoaded: 'Your stations did not load.',
	noStationsYet: 'No stations yet.',
	noStationsYetBody: 'Found one beside a star, or accept an invitation when it comes.',
	lettersSub: 'Left for you, and by you',
	foundAStation: 'Found a station',
	foundBeside: (star: string) => `Beside ${star}, the star you are nearest`,
	foundNeedsAStar: 'Fly close to a star to found a station beside it.',
	foundNotAtStation: 'You are beside a station. Fly close to a star to found one.',
	foundAll: `You keep ${STATIONS_FOUNDED_MAX} stations, the most anyone can.`,
	foundItWillSit: (star: string) => `It will sit beside ${star}, the star you are nearest.`,
	stationNameHint: `Up to ${STATION_NAME_MAX_CHARS} characters`,
	model: 'Model',
	/** A station model by name, as its card shows it. */
	modelName: (model: string) => MODEL_NAMES[model] ?? model,
	whoCanFindIt: 'Who can find it',
	public: 'Public',
	publicSub: 'Anyone can read its board',
	private: 'Private',
	privateSub: 'Only members find it',
	foundLeft: (left: number) =>
		left >= STATIONS_FOUNDED_MAX
			? `You can found ${STATIONS_FOUNDED_MAX} stations.`
			: `You can found ${plural(left, 'more station', 'more stations')}.`,
	foundIt: 'Found it',
	founding: 'Founding',
	cancel: 'Cancel',
	stationNameEmpty: 'Your station needs a name. Write one first.',
	stationNameTooLong: (length: number) =>
		`That name is ${characters(length)}. Station names can be up to ${STATION_NAME_MAX_CHARS}.`,
	stationNameTooLongAny: `That name is too long. Station names can be up to ${STATION_NAME_MAX_CHARS} characters.`,
	stationNotFounded: 'The station was not founded. Check it and try again.',
	stationMaybeFounded:
		'We could not tell if your station was founded. Try again; it will not be founded twice.',
	stationFull: 'This station is full. Nobody more can be invited.',
	alreadyIn: 'They are in this station already, or invited.',
	founderStays: 'You keep this station. Hand it over to a member before you leave it.',
	stationNotAllowed: 'Only the people of this station can do that.',
	stationNotFound: 'That station is not here any more.',
	stationNotChanged: 'That did not go through. Try again.',
	whatToShow: 'What to show',
	invite: 'Invite',
	nameOrHandle: 'Name or @handle',
	searchPeople: 'Search people',
	nobodyByThatName: 'Nobody by that name.',
	invitedName: (name: string) => `${name} is invited.`,
	peopleIn: (station: string) => `People in ${station}`,
	peopleNotLoaded: 'Its people did not load.',

	// hand over a station (6.5 to 6.9)
	handOverStation: 'Hand over this station',
	handOverStationSub: 'Give it to a member. You stay in it.',
	handOver: 'Hand over',
	handOverOf: (station: string) => `Hand over ${station}`,
	handOverIntro: 'Pick a member to keep it. People still invited are not listed.',
	searchMembers: 'Search members',
	members: 'Members',
	handOverTitle: (station: string, name: string) => `Give ${station} to ${name}?`,
	handOverBody: (name: string) => `${name} will keep this station. You stay a member.`,
	cantTakeIt: (name: string) => `${name} can't take it`,
	keepsTheMost: (name: string) =>
		`${name} already keeps ${STATIONS_FOUNDED_MAX} stations, the most anyone can.`,
	pickSomeoneElse: 'Pick someone else',
	handedOver: (name: string, station: string) => `${name} keeps ${station} now.`,
	/** The station is shown in bold where it sits in this sentence. */
	handedYou: (name: string, station: string) => `${name} handed you ${station}. You keep it now.`,
	open: 'Open',
	notAMemberAnyMore: 'That person is not a member any more. Pick someone else.',
	handOverNotAllowed: 'Only the one who keeps this station can hand it over.',
	findingPeople: 'Finding its people',
	writeInStation: 'Write in this station',
	nobodyWroteHere: 'Nobody has written here yet.',
	nobodyWroteHereBody: 'Write the first note on its board.',
	onlyItsPeopleRead: (station: string) => `Only the people of ${station} can read it.`,
	leaveStation: 'Leave station',
	leaveTitle: (station: string) => `Leave ${station}?`,
	leaveBody: 'You will not see its board any more. Your notes stay on it.',
	leave: 'Leave',
	stay: 'Stay',
	leftStation: (station: string) => `You left ${station}.`,
	linkPrivate: 'A note at a private station cannot link to anywhere else, or be linked to.',

	// updates about stations and letters (5.2)
	stationBesidePlace: (station: string, place: string) => `${station}, beside ${place}`,
	aLetterFrom: (who: string) => `A letter from ${who}`,
	atStationDayCame: (station: string) => `At ${station} · its day has come`,
	atStationOpens: (station: string, day: string) => `At ${station} · opens ${day}`,

	// letters (7.1 to 7.4)
	letters: 'Letters',
	lettersHead: 'Only the person they are for can open them.',
	fromName: (name: string) => `From ${name}`,
	toName: (name: string) => `To ${name}`,
	opensOn: (day: string) => `Opens ${day}`,
	itsDayHasCome: 'Its day has come',
	openedOn: (day: string) => `Opened ${day}`,
	flyTo: (place: string) => `Fly to ${place}`,
	today: 'today',
	sealedOpened: (sealed: string, opened: string) => `Sealed ${sealed} · opened ${opened}`,
	sealedOpens: (sealed: string, opens: string) => `Sealed ${sealed} · opens ${opens}`,
	sealedDayCame: (sealed: string) => `Sealed ${sealed} · its day has come`,
	fromOpens: (who: string, day: string) => `From ${who} · opens ${day}`,
	aLetterForYou: 'A letter for you',
	aStationYouLeft: 'a station you left',
	opensWhenYouArrive: 'Opens when you arrive',
	notInStationAnyMore: 'They are not in that station any more.',
	writeBack: 'Write back',
	sent: 'Sent',
	received: 'For you',
	noLettersYet: 'No letters yet.',
	noLettersYetBody: 'Letters left for you at a station show here, sealed until their day.',
	lettersNotLoaded: 'Letters did not load.',
	findingLetters: 'Finding letters',
	aLetterForYouFrom: (name: string) => `A letter for you from ${name}`,
	openIt: 'Open it',
	opening: 'Opening',
	letterNotOpened: 'The letter did not open. Try again.',
	notYet: (day: string) => `This letter opens ${day}. Come back then.`,
	letterOpened: 'It has been opened, so it stays as it was sent.',
	letterNotFound: 'That letter is not here any more.',
	letterNotAllowed: 'Letters go between people of the same station.',
	changeTheWords: 'Change the words',
	saveWords: 'Save the words',
	wordsChanged: 'Words changed.',
	letterNotChanged: 'The words did not change. Try again.',
	takeItBack: 'Take it back',
	takeBackTitle: 'Take this letter back?',
	takeBackBody: (name: string) => `${name} will never see it. Its words and photo go with it.`,
	keepIt: 'Keep it',
	letterTakenBack: 'Letter taken back.',
	letterTo: (name: string) => `A letter to ${name}`,
	to: 'To',
	at: 'At',
	letter: 'Letter',
	opensOnLabel: 'Opens on',
	pickSomeone: 'Pick someone',
	pickWhoFor: 'Pick who the letter is for.',
	pickWhere: 'Pick the station to leave it at.',
	pickAStation: 'Pick a station',
	searchStations: 'Search stations',
	noStationByThatName: 'No station by that name.',
	sealedHint: 'Sealed until then. Only they can open it, and only there.',
	sealAndLeave: 'Seal and leave it',
	sealing: 'Sealing',
	nobodyToWriteTo:
		'Letters go to people you share a station with. Found one or accept an invitation first.',
	letterTextEmpty: 'Your letter is empty. Write something first.',
	letterTooLong: (length: number) =>
		`That letter is ${characters(length)}. Letters can be up to ${count(LETTER_MAX_CHARS)}.`,
	letterTooLongAny: `That letter is too long. Letters can be up to ${count(LETTER_MAX_CHARS)} characters.`,
	opensInvalid: 'Pick the day it opens.',
	opensPast: 'Pick a day from tomorrow on.',
	opensTooFar: `A letter can open at most ${count(LETTER_OPENS_MAX_DAYS / 365)} years ahead. Pick an earlier day.`,
	toSelf: 'You cannot write a letter to yourself. Pick someone else.',
	lettersADay: (time: string) =>
		`You can send ${LETTERS_PER_DAY} letters a day. The next one can go at ${time}.`,
	letterNotSent: 'The letter did not go. Check it and try again.',
	letterMaybeSent: 'We could not tell if your letter went. Seal it again; it will not go twice.',
	letterLeftFor: (name: string, station: string) => `Letter left for ${name} at ${station}.`,

	// settings (9.1, 9.2)
	soundEffects: 'Sound effects',
	soundEffectsHint: 'Small sounds as you fly and arrive',
	next: 'Next',
	nowPlaying: 'Now playing',
	/** The key is shown as a key cap where it sits in this sentence. */
	mutesAllSound: (key: string) => `${key} mutes all sound.`,
	soundMuted: 'Sound muted. Press M to hear it again.',
	soundUnmuted: 'Sound on.',
	soundMutedUnmute: 'Sound muted, unmute',
	muted: 'Muted',
	mutedSub: 'Music and sound effects are silent.',
	unmute: 'Unmute',
	edit: 'Edit',
	editProfile: 'Edit your profile',
	yourShip: 'Your ship',
	/** A ship by its kind (the engine's ShipKind), as the hangar names it. */
	shipName: (kind: string) => SHIP_NAMES[kind] ?? SHIP_NAMES.kestrel,
	watchedPlaces: 'Watched places',
	watchingNone: 'None yet',
	deleteMyAccount: 'Delete my account',
	signInSub: 'Keep your name and notes on any device',
	display: 'Display',
	detail: 'Detail',
	detailAuto: 'Auto',
	detailLow: 'Low',
	detailHigh: 'High',
	detailHint: 'Auto lowers detail when the sky runs slow.',
	detailSoftware: 'This device draws the sky without a graphics chip, so Auto keeps detail low.',
	linksOnArrive: 'Links on when you arrive',
	linksOnArriveHint: 'Show the lines between linked notes',
	mineOnArrive: 'Mine on when you arrive',
	mineOnArriveHint: 'Join your notes in your colour',
	help: 'Help',
	controls: 'Controls',
	controlsSub: 'Keys, mouse and touch',
	credits: 'Credits',
	creditsSub: 'The data, models and music we use',

	// controls (9.6)
	device: 'Device',
	keyboardAndMouse: 'Keyboard and mouse',
	touch: 'Touch',
	keyboard: 'Keyboard',
	mouse: 'Mouse',
	keySpeed: 'Speed up, slow down',
	keyTurn: 'Turn left, right',
	keyPitch: 'Nose up, down',
	keyRoll: 'Roll',
	keyBoost: 'Boost, while held',
	keyFlyHere: 'Fly to the open place',
	keyHome: 'Home to the Sun',
	keyMute: 'Mute all sound',
	keyCapShift: 'Shift',
	keyCapSpace: 'Space',
	keyCapCtrl: 'Ctrl',
	keysHint: '↑ lifts the nose. On a Mac, ⌘ in place of Ctrl.',
	steer: 'Steer',
	lookAround: 'Look around',
	openAThing: 'Open a star, station or ship',
	gestureDrag: 'Drag',
	gestureRightDrag: 'Right-drag',
	gestureWheel: 'Wheel',
	gestureClick: 'Click',
	gestureStick: 'Thumb stick',
	gestureSlider: 'Throttle slider',
	gesturePinch: 'Pinch',
	gestureTap: 'Tap',
	touchHint: 'Opens on the one you are using.',

	// credits (9.7)
	creditsIntro:
		"syokspace is made from other people's work. Past the catalogues, the sky is generated.",
	theSky: 'The sky',
	ships: 'Ships',
	changedForWeb: 'Changed: converted for the web',
	typeAndIcons: 'Type and icons',

	// watched places (9.4)
	watchedIntro: 'You hear about new notes at these places in You, Updates.',
	searchWatched: 'Search places you watch',
	stopWatching: 'Stop watching',
	stopWatchingName: (place: string) => `Stop watching ${place}`,
	notWatching: 'You are not watching any places.',
	notWatchingBody: 'Press the bell on a place to hear when someone writes there.',
	findingWatched: 'Finding the places you watch',
	watchedNotLoaded: 'Your watched places did not load.',
	placeGone: 'A place no longer here',

	// your profile (9.3)
	yourProfile: 'Your profile',
	save: 'Save',
	profileSaved: 'Your profile is saved.',

	// delete my account (9.5)
	stepOf: (step: number, of: number) => `Step ${step} of ${of}`,
	deleteTitle: 'Delete your account?',
	cannotBeUndone: 'This cannot be undone.',
	whatGoes: 'What goes',
	/** Each line before, in bold, and after. */
	deleteGoes: [
		['Your ', 'profile', ': name, handle and colour'],
		['Your ', 'notes', ', replies, links and photos'],
		['', 'Letters', ' not yet opened'],
		['Your place in ', 'stations', '. A station only you are in closes.']
	],
	/** The same, when your stations are listed above it (Hand over first, Closes). */
	deleteGoesListed: [
		['Your ', 'profile', ': name, handle and colour'],
		['Your ', 'notes', ', replies, links and photos'],
		['', 'Letters', ' not yet opened'],
		['Your place in ', 'stations', '']
	],
	whatStays: 'What stays',
	/** Each a plain line, or a line in parts: before, in bold, after. */
	deleteStays: [
		'A note with replies stays, reading \u201cThis note was removed.\u201d with no name. Its replies stay.',
		['', 'Letters', ' already opened stay with the one they were for.'],
		'A station others are in stays. You hand it to a member first.'
	],
	/** The same, when your stations are listed above it. */
	deleteStaysListed: [
		'A note with replies stays, reading \u201cThis note was removed.\u201d with no name. Its replies stay.',
		['', 'Letters', ' already opened stay with the one they were for.']
	],
	handOverFirst: 'Hand over first',
	handOverFirstBody: (stations: number) =>
		stations === 1
			? 'Others are in this station. Give it to a member, then come back.'
			: 'Others are in these stations. Give each one to a member, then come back.',
	closes: 'Closes',
	onlyYouAreIn: 'only you are in it',
	/** Under Continue while stations wait to be handed over; `name` when there is one. */
	continueOpensOnce: (stations: number, name: string) =>
		stations === 1
			? `Continue opens once ${name} is handed over.`
			: stations === 2
				? 'Continue opens once both stations are handed over.'
				: 'Continue opens once every station is handed over.',
	continue: 'Continue',
	keepMyAccount: 'Keep my account',
	typeHandleTitle: 'Type your handle to delete',
	deleteAtOnce: 'Your account goes as soon as you press Delete, and you are signed out.',
	yourHandle: 'Your handle',
	typeHandleHint: (handle: string) => `Type @${handle} to go on.`,
	deleting: 'Deleting',
	accountNotDeleted: 'Your account was not deleted. Try again.',
	accountMaybeDeleted: 'We could not tell if your account was deleted. Try again.',
	deleteSignedOut: 'You were signed out. Sign in again to finish.',
	finishDeleteTitle: 'Finish deleting your account',
	finishDeleteBody:
		'Deleting your account stopped part way. Finish to delete what is left and sign out.',
	finishDeleting: 'Finish deleting',
	accountDeleted: 'Your account is deleted. You are flying as a guest.',

	// fly here (3.1, 3.8, 6.1)
	flyHere: 'Fly here'
} as const;
