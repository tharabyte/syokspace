// Fn people: the open-runtimes entry (runtime node-24, TypeScript run as it is
// with its types stripped). One function holds three areas, each in its own
// folder, picked by the execution's path: /profiles (a person's profile row),
// /stations (founding, inviting, accepting, declining, leaving) and /letters
// (sending, changing, taking back, opening). Any other path answers 404.
// Grouped so syokspace fits the Free plan's organization-wide function slots
// (docs/decisions.md).
//
// Each run builds its own client from the runtime's endpoint and project id and
// the per-execution key in the x-appwrite-key header, limited to the function's
// scopes (rows.read, rows.write, files.read, files.write: photos on a private
// station's notes follow its people, and a letter carries a photo). The
// caller's id comes only from x-appwrite-user-id, which Appwrite sets and a
// caller cannot.
import { Client, Storage, TablesDB } from 'node-appwrite';
import { handleLetters } from './letters/handler.ts';
import { lettersStore } from './letters/store.ts';
import { handleProfiles } from './profiles/handler.ts';
import { tablesStore } from './profiles/store.ts';
import { handleStations } from './stations/handler.ts';
import { stationsStore } from './stations/store.ts';

/** The parts of the open-runtimes context this function uses. */
type Context = {
	req: {
		method: string;
		path?: string;
		headers: Record<string, string | undefined>;
		bodyText?: string;
	};
	res: { json: (body: unknown, statusCode?: number) => unknown };
	log: (message: string) => void;
	error: (message: string) => void;
};

/** What every area's handler reads from the request. */
type AreaRequest = { method: string; userId: string; bodyText: string };
type Answer = { status: number; body: Record<string, unknown> };
type Area = (
	req: AreaRequest,
	client: Client,
	logError: (message: string) => void
) => Promise<Answer>;

/** The areas by path, each with its own store built from the run's one client. */
const AREAS: Record<string, Area> = {
	'/profiles': (req, client, logError) =>
		handleProfiles(req, { store: tablesStore(new TablesDB(client)), logError }),
	'/stations': (req, client, logError) =>
		handleStations(req, {
			store: stationsStore(new TablesDB(client), new Storage(client)),
			now: () => new Date(),
			logError
		}),
	'/letters': (req, client, logError) =>
		handleLetters(req, {
			store: lettersStore(new TablesDB(client), new Storage(client)),
			now: () => new Date(),
			logError
		})
};

export default async ({ req, res, error }: Context): Promise<unknown> => {
	const path = req.path ?? '';
	const area = Object.hasOwn(AREAS, path) ? AREAS[path] : undefined;
	if (!area) return res.json({ error: 'not-found' }, 404);

	let client: Client;
	try {
		client = new Client()
			.setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT ?? '')
			.setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID ?? '')
			.setKey(req.headers['x-appwrite-key'] ?? '');
	} catch (e) {
		// The runtime always sets these; if it did not, say so in the log only.
		error(`people${path}: no Appwrite client: ${e instanceof Error ? e.message : String(e)}`);
		return res.json({ error: 'unknown' }, 500);
	}

	const answer = await area(
		{
			method: req.method,
			userId: req.headers['x-appwrite-user-id'] ?? '',
			bodyText: req.bodyText ?? ''
		},
		client,
		error
	);
	return res.json(answer.body, answer.status);
};
