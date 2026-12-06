import { PHOTO_MAX_SIDE_PX } from '../limits.ts';

// Shrinks a picked photo on the device before upload: long side at most
// `maxSide`, aspect kept, never enlarged, always re-encoded as a JPEG (which
// also drops the original's metadata, such as where it was taken).

const JPEG_QUALITY = 0.82;

/** The size to draw at: the long side capped at `maxSide`, never larger than the original. */
export function fitWithin(width: number, height: number, maxSide: number): [number, number] {
	const scale = Math.min(1, maxSide / Math.max(width, height));
	return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

async function encode(bitmap: ImageBitmap, width: number, height: number): Promise<Blob> {
	if (typeof OffscreenCanvas !== 'undefined') {
		const canvas = new OffscreenCanvas(width, height);
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		ctx.drawImage(bitmap, 0, 0, width, height);
		return canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
	}
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('no 2d context');
	ctx.drawImage(bitmap, 0, 0, width, height);
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('could not encode the photo'))),
			'image/jpeg',
			JPEG_QUALITY
		)
	);
}

export async function shrinkPhoto(file: Blob, maxSide = PHOTO_MAX_SIDE_PX): Promise<Blob> {
	// 'from-image' turns a phone photo upright by its orientation tag before drawing.
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	try {
		const [width, height] = fitWithin(bitmap.width, bitmap.height, maxSide);
		return await encode(bitmap, width, height);
	} finally {
		bitmap.close();
	}
}
