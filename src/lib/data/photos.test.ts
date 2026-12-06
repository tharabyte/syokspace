import { AppwriteException } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PHOTO_MAX_BYTES } from '../limits.ts';
import { DataError } from './errors.ts';
import { BUCKETS } from './ids.ts';

// The one Appwrite client (./client.ts) is replaced by a recording fake.
// Shrinking needs a real image decoder: photos.svelte.test.ts runs it in Chromium.
const fake = vi.hoisted(() => ({ createFile: vi.fn(), deleteFile: vi.fn(), getFileView: vi.fn() }));
vi.mock('./client.ts', () => ({
	storage: {
		createFile: fake.createFile,
		deleteFile: fake.deleteFile,
		getFileView: fake.getFileView
	}
}));

const { checkPhoto, deletePhoto, photoUrl, uploadPhoto } = await import('./photos.ts');

beforeEach(() => {
	vi.resetAllMocks();
});

const picked = (name: string, size: number, type = 'image/jpeg') => ({ name, size, type });

describe('checkPhoto', () => {
	it('passes a picture within the limit', () => {
		expect(checkPhoto(picked('sky.heic', 3_000_000, ''))).toBeNull();
		expect(checkPhoto(picked('sky.jpg', PHOTO_MAX_BYTES))).toBeNull();
	});

	it('names a picture that is too big, with its size', () => {
		expect(checkPhoto(picked('sky.png', 14_900_000, 'image/png'))).toEqual({
			problem: 'too-big',
			bytes: 14_900_000
		});
	});

	it('names a file that is not a picture it takes', () => {
		expect(checkPhoto(picked('sky.gif', 1000, 'image/gif'))).toEqual({
			problem: 'type',
			bytes: 1000
		});
		expect(checkPhoto(picked('clip.mov', PHOTO_MAX_BYTES * 3, 'video/quicktime'))).toMatchObject({
			problem: 'type'
		});
	});
});

describe('uploadPhoto', () => {
	it('uploads to the photos bucket as a jpeg under a new id, with no permissions of its own', async () => {
		fake.createFile.mockResolvedValue({ $id: 'pic-1' });
		const blob = new Blob(['jpeg bytes'], { type: 'image/jpeg' });
		expect(await uploadPhoto(blob)).toBe('pic-1');
		const params = fake.createFile.mock.calls[0][0] as {
			bucketId: string;
			fileId: string;
			file: File;
			permissions?: string[];
		};
		expect(params.bucketId).toBe(BUCKETS.photos);
		expect(params.fileId).toMatch(/^[0-9a-f]{20}$/);
		// Appwrite gives the uploader read, update and delete; Fn notes reads that as yours.
		expect(params.permissions).toBeUndefined();
		expect([params.file.name, params.file.type, params.file.size]).toEqual([
			'photo.jpg',
			'image/jpeg',
			blob.size
		]);
	});

	it('words a refused upload as a DataError', async () => {
		fake.createFile.mockRejectedValue(
			new AppwriteException('raw', 400, 'storage_invalid_file_size')
		);
		const failed = uploadPhoto(new Blob(['x']));
		await expect(failed).rejects.toBeInstanceOf(DataError);
		await expect(failed).rejects.toMatchObject({ code: 'invalid' });
	});
});

describe('deletePhoto', () => {
	it('removes an uploaded photo from the photos bucket', async () => {
		fake.deleteFile.mockResolvedValue({});
		await deletePhoto('pic-1');
		expect(fake.deleteFile).toHaveBeenCalledWith({ bucketId: BUCKETS.photos, fileId: 'pic-1' });
	});

	it('counts a photo already gone as removed, and words other failures', async () => {
		fake.deleteFile.mockRejectedValueOnce(
			new AppwriteException('raw', 404, 'storage_file_not_found')
		);
		await expect(deletePhoto('gone')).resolves.toBeUndefined();
		fake.deleteFile.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		await expect(deletePhoto('pic-1')).rejects.toMatchObject({ code: 'offline' });
	});
});

describe('photoUrl', () => {
	it('is the view address of the file in the photos bucket', () => {
		fake.getFileView.mockReturnValue('https://example.test/view');
		expect(photoUrl('pic-1')).toBe('https://example.test/view');
		expect(fake.getFileView).toHaveBeenCalledWith({ bucketId: BUCKETS.photos, fileId: 'pic-1' });
	});
});
