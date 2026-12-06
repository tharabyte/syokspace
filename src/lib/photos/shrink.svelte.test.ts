import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_SIDE_PX } from '../limits.ts';
import { shrinkPhoto } from './shrink.ts';

// Runs in the Vitest client project (Chromium): it needs a real image decoder.

async function picture(width: number, height: number): Promise<Blob> {
	const canvas = new OffscreenCanvas(width, height);
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('no 2d context');
	ctx.fillStyle = '#0b1020';
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = '#f5d76e';
	ctx.fillRect(width / 4, height / 4, width / 2, height / 2);
	return canvas.convertToBlob({ type: 'image/png' });
}

async function size(blob: Blob): Promise<[number, number]> {
	const bitmap = await createImageBitmap(blob);
	const result: [number, number] = [bitmap.width, bitmap.height];
	bitmap.close();
	return result;
}

describe('shrinkPhoto', () => {
	it('brings a 3200x1600 picture down to 1600x800, as a jpeg', async () => {
		const out = await shrinkPhoto(await picture(3200, 1600));
		expect(await size(out)).toEqual([1600, 800]);
		expect(out.type).toBe('image/jpeg');
	});

	it('keeps the aspect of a tall picture', async () => {
		const out = await shrinkPhoto(await picture(1200, 2400));
		expect(await size(out)).toEqual([800, PHOTO_MAX_SIDE_PX]);
	});

	it('never enlarges: 800x600 stays 800x600', async () => {
		const out = await shrinkPhoto(await picture(800, 600));
		expect(await size(out)).toEqual([800, 600]);
		expect(out.type).toBe('image/jpeg');
	});

	it('takes another long side when asked', async () => {
		const out = await shrinkPhoto(await picture(1000, 500), 400);
		expect(await size(out)).toEqual([400, 200]);
	});

	it('rejects something that is not a picture', async () => {
		await expect(shrinkPhoto(new Blob(['not an image'], { type: 'text/plain' }))).rejects.toThrow();
	});
});
