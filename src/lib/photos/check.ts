import { PHOTO_EXTENSIONS, PHOTO_MAX_BYTES } from '../limits.ts';

// The device-side check before a photo is shrunk and uploaded. The photos
// bucket enforces the same size and extensions, so this only saves a trip.

export type PhotoCheck =
	{ ok: true } | { ok: false; reason: 'too-big' | 'not-a-picture'; bytes: number };

const EXTENSIONS: ReadonlySet<string> = new Set(PHOTO_EXTENSIONS);

function extension(name: string): string | null {
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(dot + 1).toLowerCase() : null;
}

export function checkPhoto(file: { name: string; size: number; type: string }): PhotoCheck {
	const ext = extension(file.name);
	// Some browsers leave the type blank for heic, so a blank type is not held against it.
	const typeOk = file.type === '' || file.type.startsWith('image/');
	if (!ext || !EXTENSIONS.has(ext) || !typeOk || file.size <= 0)
		return { ok: false, reason: 'not-a-picture', bytes: file.size };
	if (file.size > PHOTO_MAX_BYTES) return { ok: false, reason: 'too-big', bytes: file.size };
	return { ok: true };
}
