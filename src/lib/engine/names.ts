// Names the engine gives places and regions. The words live in messages.ts with the rest of the copy.
import { messages } from '#lib/i18n/messages.ts';

export const names = {
	sun: messages.placeSun,
	milkyWay: messages.placeMilkyWay,
	solarSystem: messages.regionSolarSystem,
	neighbourhood: messages.regionNeighbourhood,
	intergalactic: messages.regionIntergalactic,
	uncharted: messages.placeUncharted
} as const;
