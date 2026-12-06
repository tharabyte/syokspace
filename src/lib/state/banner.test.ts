import { describe, expect, it } from 'vitest';
import { banner } from './banner.ts';

const base = {
	toast: null,
	skyToast: null,
	heading: null,
	carry: null,
	writing: false,
	desktop: false,
	panelOpen: false
};

describe('the line under the top bar', () => {
	it('says a passing message first, then the autopilot, then the link you carry', () => {
		expect(banner({ ...base, toast: 'Saved.', heading: 'Vega' })).toEqual({
			kind: 'text',
			text: 'Saved.'
		});
		expect(banner({ ...base, heading: 'Vega', carry: 'Carrying a link' })).toEqual({
			kind: 'autopilot',
			name: 'Vega'
		});
		expect(banner({ ...base, carry: 'Carrying a link' })).toEqual({
			kind: 'carry',
			text: 'Carrying a link'
		});
		expect(banner({ ...base, carry: 'Carrying a link', writing: true })).toBeNull();
	});

	it('leaves the autopilot out over a panel below desktop, where it would cover the panel', () => {
		expect(banner({ ...base, heading: 'Vega', panelOpen: true })).toBeNull();
		expect(banner({ ...base, heading: 'Vega', panelOpen: true, desktop: true })).toEqual({
			kind: 'autopilot',
			name: 'Vega'
		});
	});
});
