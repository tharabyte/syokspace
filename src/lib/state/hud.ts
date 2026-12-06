// Turns what the engine reports into the words the flying HUD shows.
import type { FlightMode } from '#lib/components/types.ts';
import { formatDistance, formatSpeed } from '#lib/engine/units.ts';
import { messages } from '#lib/i18n/messages.ts';

export interface WhereReport {
	near: string | null;
	nearKey: string | null;
	lyFromSun: number;
	region: string;
}

/** The Sun's key: near it, the distance from the Sun says nothing new. */
const SUN = 'star:0';

export interface FlightReport {
	mode: 'still' | 'cruise' | 'autopilot';
	speedLyPerSec: number;
	target: { key: string; name: string; lyToGo: number } | null;
}

const MODE: Record<FlightReport['mode'], FlightMode> = {
	still: 'still',
	cruise: 'cruising',
	autopilot: 'autopilot'
};

export function hudWhere(where: WhereReport): { near: string; sub: string } {
	if (where.nearKey === SUN) return { near: messages.nearTheSun, sub: where.region };
	return {
		near: where.near ? messages.near(where.near) : messages.openSpace,
		sub: messages.fromTheSun(formatDistance(where.lyFromSun))
	};
}

export function hudFlight(
	flight: FlightReport,
	throttle: number
): { mode: FlightMode; reading: string; throttle: number } {
	const reading =
		flight.mode === 'autopilot' && flight.target
			? messages.toGo(formatDistance(flight.target.lyToGo))
			: formatSpeed(flight.speedLyPerSec);
	return { mode: MODE[flight.mode], reading, throttle };
}
