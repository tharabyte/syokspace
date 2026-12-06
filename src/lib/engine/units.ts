// Units. The engine works in parsecs; people read light years, through one formatter.

/** Light years in one parsec. */
export const PC_TO_LY = 3.26156;

export function lyFromPc(pc: number): number {
	return pc * PC_TO_LY;
}

export function pcFromLy(ly: number): number {
	return ly / PC_TO_LY;
}

/** 8600 -> "8,600": grouping without depending on the runtime's locale data. */
function grouped(n: number): string {
	return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** One decimal under ten, whole numbers above, and no trailing ".0". */
function short(n: number): string {
	return n < 9.95 ? String(Math.round(n * 10) / 10) : grouped(n);
}

/** A distance in light years as people read it: "25 ly", "26 thousand ly", "2.5 million ly". */
export function formatDistance(ly: number): string {
	if (!(ly > 0)) return '0 ly';
	if (ly < 0.01) return 'under 0.01 ly';
	if (ly < 1) return `${Math.round(ly * 100) / 100} ly`;
	if (ly < 10) return `${Math.round(ly * 10) / 10} ly`;
	if (ly < 9_999.5) return `${grouped(ly)} ly`;
	// compare after rounding, so 999,999 ly reads "1 million ly", not "1,000 thousand ly"
	if (Math.round(ly / 1e3) < 1000) return `${grouped(ly / 1e3)} thousand ly`;
	if (Math.round(ly / 1e6) < 1000) return `${short(ly / 1e6)} million ly`;
	return `${short(ly / 1e9)} billion ly`;
}

/** A speed in light years a second: one decimal below 10, then worded like a distance. */
export function formatSpeed(lyPerSec: number): string {
	const distance =
		lyPerSec > 0 && lyPerSec < 10
			? `${Math.round(lyPerSec * 10) / 10} ly`
			: formatDistance(lyPerSec);
	return `${distance} a second`;
}
