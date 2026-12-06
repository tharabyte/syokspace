// Fn stations: the open-runtimes entry (runtime node-24, TypeScript run as it is
// with its types stripped). Each run builds its own client from the runtime's
// endpoint and project id and the per-execution key in the x-appwrite-key
// header, limited to the function's scopes (rows.read, rows.write,
// files.read, files.write: photos on a private station's notes follow its
// people). The caller's id comes only from x-appwrite-user-id, which Appwrite
// sets and a caller cannot.
import { Client, Storage, TablesDB } from 'node-appwrite';
import { handleStations } from './handler.ts';
import { stationsStore } from './store.ts';

/** The parts of the open-runtimes context this function uses. */
type Context = {
	req: { method: string; headers: Record<string, string | undefined>; bodyText?: string };
	res: { json: (body: unknown, statusCode?: number) => unknown };
	log: (message: string) => void;
	error: (message: string) => void;
};

export default async ({ req, res, error }: Context): Promise<unknown> => {
	let client: Client;
	try {
		client = new Client()
			.setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT ?? '')
			.setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID ?? '')
			.setKey(req.headers['x-appwrite-key'] ?? '');
	} catch (e) {
		// The runtime always sets these; if it did not, say so in the log only.
		error(`stations: no Appwrite client: ${e instanceof Error ? e.message : String(e)}`);
		return res.json({ error: 'unknown' }, 500);
	}

	const answer = await handleStations(
		{
			method: req.method,
			userId: req.headers['x-appwrite-user-id'] ?? '',
			bodyText: req.bodyText ?? ''
		},
		{
			store: stationsStore(new TablesDB(client), new Storage(client)),
			now: () => new Date(),
			logError: error
		}
	);
	return res.json(answer.body, answer.status);
};
