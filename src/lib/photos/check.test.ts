import { describe, expect, it } from 'vitest';
import { PHOTO_EXTENSIONS, PHOTO_MAX_BYTES } from '../limits.ts';
import { checkPhoto } from './check.ts';

const file = (name: string, size: number, type = 'image/jpeg') => ({ name, size, type });

describe('checkPhoto', () => {
	it.each(PHOTO_EXTENSIONS)('takes a .%s picture', (ext) => {
		expect(checkPhoto(file(`sky.${ext}`, 2_000_000))).toEqual({ ok: true });
	});

	it('reads the extension in any case', () => {
		expect(checkPhoto(file('IMG_0042.HEIC', 3_000_000, 'image/heic'))).toEqual({ ok: true });
	});

	it('takes a picture whose type the browser left blank, as some do for heic', () => {
		expect(checkPhoto(file('IMG_0042.heic', 3_000_000, ''))).toEqual({ ok: true });
	});

	it('takes a picture of exactly PHOTO_MAX_BYTES', () => {
		expect(checkPhoto(file('a.png', PHOTO_MAX_BYTES, 'image/png'))).toEqual({ ok: true });
	});

	it('refuses one byte more, saying how big it is', () => {
		expect(checkPhoto(file('a.png', PHOTO_MAX_BYTES + 1, 'image/png'))).toEqual({
			ok: false,
			reason: 'too-big',
			bytes: PHOTO_MAX_BYTES + 1
		});
	});

	it.each([
		file('notes.pdf', 1000, 'application/pdf'),
		file('clip.mp4', 1000, 'video/mp4'),
		file('sky.gif', 1000, 'image/gif'),
		file('sky.svg', 1000, 'image/svg+xml'),
		file('jpg', 1000),
		file('sky.jpg', 1000, 'text/plain'),
		file('sky.jpg', 0)
	])('refuses %j as not a picture', (f) => {
		expect(checkPhoto(f)).toEqual({ ok: false, reason: 'not-a-picture', bytes: f.size });
	});

	it('names the wrong type before the size', () => {
		expect(checkPhoto(file('huge.mov', PHOTO_MAX_BYTES * 3, 'video/quicktime'))).toMatchObject({
			reason: 'not-a-picture'
		});
	});
});
