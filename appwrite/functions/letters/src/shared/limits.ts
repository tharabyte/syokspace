// Every limit people meet, in one place. The UI checks them, the Appwrite
// functions and settings enforce them, and tests hold the copies equal.

/** Characters in a note or a reply. */
export const NOTE_MAX_CHARS = 280;
/** Notes one person can leave in a day (replies do not count). */
export const NOTES_PER_DAY = 5;
/** Links one note can make, to other notes or to places. */
export const LINKS_PER_NOTE = 3;
/** Characters in a place key (`star:91262`, `st:<id>`): the size of every place column. */
export const PLACE_KEY_MAX = 64;
/** Characters in the place name a note carries, as the sky named it. */
export const PLACE_NAME_MAX_CHARS = 80;
/** Photos on one note or one letter. Replies carry none. */
export const PHOTOS_PER_NOTE = 1;
/** Largest photo a person can pick, in bytes (10 MB). */
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Long side of a photo after it is shrunk on the device, in pixels. */
export const PHOTO_MAX_SIDE_PX = 1600;
/** File types a photo may have. */
export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic'] as const;
/** Characters in a letter. */
export const LETTER_MAX_CHARS = 1000;
/** Letters one person can send in a day (a rolling 24 hours). */
export const LETTERS_PER_DAY = 5;
/** How far ahead a letter can be set to open, in days (10 years). */
export const LETTER_OPENS_MAX_DAYS = 3650;
/** People in one station, its founder and invited people included. */
export const STATION_MAX_MEMBERS = 30;
/** Stations one person can found. */
export const STATIONS_FOUNDED_MAX = 3;
/** Characters in a station's name. */
export const STATION_NAME_MAX_CHARS = 40;
/** Characters in the name people see next to your notes. */
export const NAME_MAX_CHARS = 40;
/** Shortest handle, in characters (a-z, 0-9 and _). */
export const HANDLE_MIN_CHARS = 3;
/** Longest handle, in characters (a-z, 0-9 and _). */
export const HANDLE_MAX_CHARS = 20;
/**
 * Places one person can watch. Checked in the UI only: watches are written
 * straight from the browser, and Appwrite cannot count a person's rows.
 */
export const WATCHES_MAX = 100;
