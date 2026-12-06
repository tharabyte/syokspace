import { describe, expect, it, vi } from 'vitest';
import { PHOTO_MAX_SIDE_PX } from '../limits.ts';
import { DataError } from './errors.ts';

// Runs in the Vitest client project (Chromium): shrinking needs a real image
// decoder. The Appwrite client is replaced, as photos.ts never calls it here.
vi.mock('./client.ts', () => ({ storage: {} }));

const { shrinkPhoto } = await import('./photos.ts');

async function picture(width: number, height: number): Promise<Blob> {
	const canvas = new OffscreenCanvas(width, height);
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('no 2d context');
	ctx.fillStyle = '#0b1020';
	ctx.fillRect(0, 0, width, height);
	return canvas.convertToBlob({ type: 'image/png' });
}

describe('shrinkPhoto', () => {
	it('brings the long side down to PHOTO_MAX_SIDE_PX, as a jpeg', async () => {
		const out = await shrinkPhoto(await picture(PHOTO_MAX_SIDE_PX * 2, PHOTO_MAX_SIDE_PX));
		const bitmap = await createImageBitmap(out);
		expect([bitmap.width, bitmap.height, out.type]).toEqual([
			PHOTO_MAX_SIDE_PX,
			PHOTO_MAX_SIDE_PX / 2,
			'image/jpeg'
		]);
		bitmap.close();
	});

	it('words a file the browser cannot open as photo-unreadable', async () => {
		const failed = shrinkPhoto(new Blob(['not an image'], { type: 'image/heic' }));
		await expect(failed).rejects.toBeInstanceOf(DataError);
		await expect(failed).rejects.toMatchObject({ code: 'photo-unreadable' });
	});
});
