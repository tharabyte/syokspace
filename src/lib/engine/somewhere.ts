// "Take me somewhere": an interesting place to fly to, picked from the named stars and the
// galaxies people know by name.

export interface Candidate {
	key: string;
	name: string;
}

export interface Somewhere {
	stars: readonly Candidate[];
	galaxies: readonly Candidate[];
}

/** Share of picks that are galaxies; the rest are named stars. */
const GALAXY_SHARE = 0.3;

/**
 * Picks a place that is not `exclude` (where you are, or already flying to).
 * `random` returns [0, 1). Returns null when there is nothing to pick.
 */
export function pickSomewhere(
	pool: Somewhere,
	random: () => number,
	exclude: ReadonlySet<string>
): Candidate | null {
	const groups =
		random() < GALAXY_SHARE ? [pool.galaxies, pool.stars] : [pool.stars, pool.galaxies];
	for (const list of groups) {
		const open = list.filter((c) => !exclude.has(c.key));
		if (open.length) return open[Math.floor(random() * open.length) % open.length];
	}
	return null;
}

/**
 * Picks one of `keys` at random: each place once however often it is listed,
 * only places `knows` says the sky has, never one in `exclude`. Returns null
 * when none will do.
 */
export function pickAmong(
	keys: readonly string[],
	knows: (key: string) => boolean,
	random: () => number,
	exclude: ReadonlySet<string>
): string | null {
	const open = [...new Set(keys)].filter((k) => !exclude.has(k) && knows(k));
	if (!open.length) return null;
	return open[Math.floor(random() * open.length) % open.length];
}
