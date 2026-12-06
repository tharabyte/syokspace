// Turns what the engine reports into the words the flying HUD shows.
import type { FlightMode } from '#lib/components/types.ts';
import { formatDistance, formatSpeed } from '#lib/engine/units.ts';
import { messages } from '#lib/i18n/messages.ts';

export interface WhereReport {
	near: string | null;
	nearKey: string | null;
	lyFromSun: number;
	region: string;
	/** another traveller's ship is near */
	othersNear?: boolean;
}

/** The Sun's key: near it, the distance from the Sun says nothing new. */
const SUN = 'star:0';

export interface FlightReport {
	mode: 'still' | 'cruise' | 'autopilot';
	speedLyPerSec: number;
	target: { key: string; name: string; lyToGo: number } | null;
	/** the ship you follow, if any */
	following?: { id: string } | null;
}

const MODE: Record<FlightReport['mode'], FlightMode> = {
	still: 'still',
	cruise: 'cruising',
	autopilot: 'autopilot'
};

export function hudWhere(where: WhereReport): { near: string; sub: string } {
	const others = where.othersNear ? messages.othersNearby : null;
	if (where.nearKey === SUN) return { near: messages.nearTheSun, sub: others ?? where.region };
	return {
		near: where.near ? messages.near(where.near) : messages.openSpace,
		sub: others ?? messages.fromTheSun(formatDistance(where.lyFromSun))
	};
}

export function hudFlight(
	flight: FlightReport,
	throttle: number
): { mode: FlightMode; reading: string; throttle: number } {
	if (flight.following) return { mode: 'following', reading: messages.steerToLetGo, throttle };
	const reading =
		flight.mode === 'autopilot' && flight.target
			? messages.toGo(formatDistance(flight.target.lyToGo))
			: formatSpeed(flight.speedLyPerSec);
	return { mode: MODE[flight.mode], reading, throttle };
}
