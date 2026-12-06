import { ID } from 'appwrite';
import { checkPhoto as checkPicked } from '#lib/photos/check.ts';
import { shrinkPhoto as shrink } from '#lib/photos/shrink.ts';
import { storage } from './client.ts';
import { DataError, toDataError } from './errors.ts';
import { BUCKETS } from './ids.ts';

// A photo on a note: checked on the device, shrunk (long side
// PHOTO_MAX_SIDE_PX, re-encoded as a JPEG, which drops where it was taken),
// uploaded to the photos bucket, then attached by Fn notes with the note. Until
// it is attached only you can read it: Appwrite gives the uploader read,
// update and delete, and Fn notes takes your delete right as the sign the photo
// is yours. Attaching replaces those rights with read for anyone.

/** Why a picked file cannot be a photo: too big (with its size), or not a picture type it takes. */
export type PhotoProblem = { problem: 'too-big' | 'type'; bytes: number };

/** Null when the picked file can go on a note; otherwise what is wrong with it. */
export function checkPhoto(file: {
	name: string;
	size: number;
	type: string;
}): PhotoProblem | null {
	const checked = checkPicked(file);
	if (checked.ok) return null;
	return {
		problem: checked.reason === 'too-big' ? 'too-big' : 'type',
		bytes: checked.bytes
	};
}

/**
 * The photo as it will be uploaded: a JPEG no longer than PHOTO_MAX_SIDE_PX on
 * its long side. Throws DataError 'photo-unreadable' when this browser cannot
 * open the file (heic in Chromium, a broken file).
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
	try {
		return await shrink(file);
	} catch (e) {
		throw new DataError('photo-unreadable', { cause: e });
	}
}

/** Uploads a shrunk photo and gives its file id, for postNote's photoId. */
export async function uploadPhoto(blob: Blob): Promise<string> {
	try {
		const file = await storage.createFile({
			bucketId: BUCKETS.photos,
			fileId: ID.unique(),
			file: new File([blob], 'photo.jpg', { type: 'image/jpeg' })
		});
		return file.$id;
	} catch (e) {
		throw toDataError(e);
	}
}

/**
 * Removes a photo you uploaded that no note took (postNote failed after the
 * upload). A photo already gone counts as removed.
 */
export async function deletePhoto(fileId: string): Promise<void> {
	try {
		await storage.deleteFile({ bucketId: BUCKETS.photos, fileId });
	} catch (e) {
		const error = toDataError(e);
		if (error.code !== 'not-found') throw error;
	}
}

/** The address to show a photo at (an <img> src). */
export function photoUrl(fileId: string): string {
	return storage.getFileView({ bucketId: BUCKETS.photos, fileId });
}
