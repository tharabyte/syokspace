import { describe, expect, it } from 'vitest';
import { dataErrorWords, isEmailAddress, profileProblemWords } from './words.ts';

describe('isEmailAddress', () => {
	it.each(['rin@example.com', ' rin.tan+sky@mail.example.my '])('takes %s', (email) => {
		expect(isEmailAddress(email)).toBe(true);
	});

	it.each(['', 'rin', 'rin@', 'rin@example', 'rin tan@example.com', '@example.com'])(
		'refuses "%s"',
		(email) => {
			expect(isEmailAddress(email)).toBe(false);
		}
	);
});

describe('profileProblemWords', () => {
	const input = { name: 'Rin', handle: '@AB' };

	it('says what is wrong with the name', () => {
		expect(profileProblemWords('name-empty', { name: '  ', handle: 'rin' })).toBe(
			'Your name is empty. Write the name others will see.'
		);
		expect(profileProblemWords('name-too-long', { name: 'x'.repeat(41), handle: 'rin' })).toBe(
			'That name is 41 characters. Names can be up to 40.'
		);
	});

	it('counts the handle as it would be stored', () => {
		expect(profileProblemWords('handle-too-short', input)).toBe(
			'That handle is 2 characters. Handles need at least 3.'
		);
		expect(profileProblemWords('handle-too-short', { name: 'Rin', handle: '@' })).toBe(
			'That handle is 0 characters. Handles need at least 3.'
		);
		expect(profileProblemWords('handle-too-long', { name: 'Rin', handle: 'a'.repeat(21) })).toBe(
			'That handle is 21 characters. Handles can be up to 20.'
		);
		expect(profileProblemWords('handle-reserved', { name: 'Rin', handle: '@Admin' })).toBe(
			'@admin is kept for syokspace. Try another.'
		);
		expect(profileProblemWords('handle-characters', { name: 'Rin', handle: 'rin-tan' })).toBe(
			'A handle can only have letters, numbers and _. Take out the rest.'
		);
	});

	it('asks for a colour', () => {
		expect(profileProblemWords('hue', input)).toBe('Pick a colour for your ship.');
	});
});

describe('dataErrorWords', () => {
	const refused = 'The link could not be sent. Check the address and try again.';

	it('says offline and too many tries plainly', () => {
		expect(dataErrorWords('offline', refused)).toBe(
			'You are offline. Check your connection and try again.'
		);
		expect(dataErrorWords('too-many', refused)).toBe(
			'Too many tries for now. Wait a few minutes and try again.'
		);
	});

	it('uses the words for this step when the values were refused', () => {
		expect(dataErrorWords('invalid', refused)).toBe(refused);
	});

	it('owns the rest as ours', () => {
		for (const code of ['unknown', 'not-allowed', 'not-found', 'not-signed-in'] as const)
			expect(dataErrorWords(code, refused)).toBe(
				'Something went wrong on our side. Try again in a moment.'
			);
	});
});
