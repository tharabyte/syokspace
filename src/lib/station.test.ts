import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STATION_NAME_MAX_CHARS } from './limits.ts';
import {
	STATION_MODELS,
	canWriteAt,
	checkStation,
	isStationModel,
	stationIdOf,
	stationPlace
} from './station.ts';

describe('station models', () => {
	it('are the five bundled stations, each with its model and picture', () => {
		expect(STATION_MODELS).toEqual([
			'ancient-colony-ship',
			'gangut-space-hub',
			'giant-round-spacestation',
			'rotor-nexus',
			'station-a12'
		]);
		for (const model of STATION_MODELS)
			for (const ext of ['glb', 'webp'])
				expect(
					existsSync(new URL(`../../static/models/stations/${model}.${ext}`, import.meta.url)),
					`${model}.${ext}`
				).toBe(true);
	});

	it('knows a model only by its exact name', () => {
		expect(isStationModel('rotor-nexus')).toBe(true);
		expect(isStationModel('Rotor-Nexus')).toBe(false);
		expect(isStationModel('kestrel')).toBe(false);
		expect(isStationModel(3)).toBe(false);
	});
});

describe('station place keys', () => {
	it('writes and reads st:<id>', () => {
		expect(stationPlace('abc123')).toBe('st:abc123');
		expect(stationIdOf('st:abc123')).toBe('abc123');
	});

	it.each(['star:0', 'st:', 'st:_x', `st:${'a'.repeat(37)}`, 'st:a b', 'xst:abc'])(
		'%j is not a station key',
		(key) => {
			expect(stationIdOf(key)).toBeNull();
		}
	);
});

describe('checkStation', () => {
	const good = { name: 'Harbour', model: 'rotor-nexus', visibility: 'public' };

	it('accepts a good station and cleans its name to one line', () => {
		expect(checkStation({ ...good, name: '  Old \n  Harbour​ ' })).toEqual({
			ok: true,
			value: { name: 'Old Harbour', model: 'rotor-nexus', visibility: 'public' }
		});
		expect(checkStation({ ...good, visibility: 'private' }).ok).toBe(true);
	});

	it('refuses an empty name, or one past the limit', () => {
		expect(checkStation({ ...good, name: ' ​ ' })).toEqual({
			ok: false,
			problems: { name: 'name-empty' }
		});
		expect(checkStation({ ...good, name: 'a'.repeat(STATION_NAME_MAX_CHARS) }).ok).toBe(true);
		expect(checkStation({ ...good, name: 'a'.repeat(STATION_NAME_MAX_CHARS + 1) })).toEqual({
			ok: false,
			problems: { name: 'name-too-long' }
		});
	});

	it('counts characters, not code units, so emoji are one each', () => {
		const rockets = '\u{1F680}'.repeat(STATION_NAME_MAX_CHARS);
		expect(checkStation({ ...good, name: rockets }).ok).toBe(true);
	});

	it('refuses an unknown model and visibility, saying each', () => {
		const all = { name: 'name-empty', model: 'model', visibility: 'visibility' };
		expect(checkStation({ name: 7, model: 'kestrel', visibility: 'secret' })).toEqual({
			ok: false,
			problems: all
		});
		expect(checkStation({})).toEqual({ ok: false, problems: all });
	});
});

describe('canWriteAt', () => {
	it('lets the founder and members write, not invited people or strangers', () => {
		expect(canWriteAt('founder')).toBe(true);
		expect(canWriteAt('member')).toBe(true);
		expect(canWriteAt('invited')).toBe(false);
		expect(canWriteAt(null)).toBe(false);
		expect(canWriteAt('admin')).toBe(false);
	});
});
