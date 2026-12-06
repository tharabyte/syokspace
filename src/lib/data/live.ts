import { Channel, type Models, type RealtimeResponseEvent } from 'appwrite';
import { realtime } from './client.ts';
import { toDataError, type DataError } from './errors.ts';
import { DATABASE_ID, type TableId } from './ids.ts';

// Live changes to rows of a few tables, as Appwrite sends them to this
// session: only rows it may read. A row whose read was just taken away sends
// nothing, so a list kept live is read again after a change of who is in.

export type RowEvent = 'create' | 'update' | 'delete';

/** One row made, changed or deleted, and which kind of row it is. */
export type RowChange<K extends string, Row extends Models.Row = Models.Row> = {
	kind: K;
	event: RowEvent;
	row: Row;
};

const EVENTS: RowEvent[] = ['create', 'update', 'delete'];

/**
 * Calls `onChange` for each row made, changed or deleted in these tables
 * from now on, until the returned function is called. `onError` hears when
 * the live updates could not start.
 */
export function watchRows<K extends string>(
	tables: readonly (readonly [TableId, K])[],
	onChange: (change: RowChange<K>) => void,
	onError?: (error: DataError) => void
): () => void {
	let stopped = false;
	const channels = tables.flatMap(([table]) => {
		const rows = () => Channel.tablesdb(DATABASE_ID).table(table).row();
		return [rows().create(), rows().update(), rows().delete()];
	});
	const subscription = realtime.subscribe(
		channels,
		(message: RealtimeResponseEvent<Models.Row>) => {
			if (stopped) return;
			for (const [table, kind] of tables) {
				const name = message.events.find((n) => n.includes(`.tables.${table}.rows.`));
				const event = name && EVENTS.find((e) => name.endsWith(`.${e}`));
				if (event) return onChange({ kind, event, row: message.payload });
			}
		}
	);
	subscription.catch((e: unknown) => {
		if (!stopped) onError?.(toDataError(e));
	});
	return () => {
		stopped = true;
		subscription.then((s) => s.unsubscribe()).catch(() => undefined);
	};
}
