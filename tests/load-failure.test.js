import { Button, Div } from '@base-framework/atoms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataList } from '../src/lists/data-list.js';
import { DynamicList } from '../src/lists/dynamic-list.js';
import { ScrollableList } from '../src/lists/scrollable-list.js';
import { DataTableBody } from '../src/tables/data-table-body.js';
import { ScrollableTableBody } from '../src/tables/scrollable-table-body.js';
import { createXhrData, makeRows, renderPage, resetBody } from './helpers.js';

const rowItem = (item) => Div({ class: 'row' }, String(item.id));
const skeleton = { number: 2, row: () => Div({ class: 'bone' }) };
const emptyState = () => Div({ class: 'empty' }, 'Nothing here');

const count = (container, selector) => container.querySelectorAll(selector).length;
const ids = (container) => Array.from(container.querySelectorAll('.row')).map((row) => Number(row.textContent));
const tryAgain = (container) => Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Try again');
const tick = (ms = 50) => vi.advanceTimersByTimeAsync(ms);
const scroll = async () =>
{
	window.dispatchEvent(new Event('scroll'));
	await tick();
};

/**
 * Fails a request and both of its automatic retries.
 */
const failAll = async (requests, status = 0) =>
{
	const first = requests.length - 1;
	for (let i = 0; i < 3; i++)
	{
		requests[first + i].fail(status);
		await tick(5000);
	}
	expect(requests.length).toBe(first + 3);
};

beforeEach(() => vi.useFakeTimers());

afterEach(() =>
{
	vi.useRealTimers();
	vi.restoreAllMocks();
	resetBody();
});

describe.each([
	['ScrollableList', ScrollableList],
	['DataList', DataList],
	['DynamicList', DynamicList]
])('%s first load', (name, ListAtom) =>
{
	const render = (props = {}) =>
	{
		const { data, requests } = createXhrData();
		const { page, container } = renderPage([
			ListAtom({ cache: 'list', key: 'id', data, rowItem, limit: 3, skeleton, emptyState, ...props })
		]);
		return { page, container, requests };
	};

	it('keeps the skeleton and recovers by itself after one failure', async () =>
	{
		const { container, requests } = render();
		requests[0].fail();
		await tick(900);
		expect(requests.length).toBe(1);
		expect(count(container, '.bone')).toBe(2);

		await tick(400);
		expect(requests.length).toBe(2);
		requests[1].respond(makeRows(1, 3));
		await tick();
		expect(ids(container)).toEqual([1, 2, 3]);
		expect(count(container, '.bone')).toBe(0);
	});

	it('shows the error after the retries, then loads from Try again', async () =>
	{
		const { container, requests } = render();
		await failAll(requests, 503);
		expect(count(container, '.bone')).toBe(0);
		expect(count(container, '.empty')).toBe(0);

		tryAgain(container).click();
		await tick();
		expect(requests.length).toBe(4);
		expect(requests[3].offset).toBe(0);
		expect(tryAgain(container)).toBe(undefined);
		expect(count(container, '.bone')).toBe(2);

		requests[3].respond(makeRows(1, 2));
		await tick();
		expect(ids(container)).toEqual([1, 2]);
		expect(count(container, '.bone')).toBe(0);
	});

	it('shows the error again when Try again fails too', async () =>
	{
		const { container, requests } = render();
		await failAll(requests);
		tryAgain(container).click();
		await tick();
		await failAll(requests);
		expect(tryAgain(container)).toBeTruthy();
		expect(count(container, '.bone')).toBe(0);
	});

	it('can go from the error to the empty state', async () =>
	{
		const { container, requests } = render();
		await failAll(requests);
		tryAgain(container).click();
		await tick();
		requests[3].respond([]);
		await tick();
		expect(count(container, '.empty')).toBe(1);
		expect(tryAgain(container)).toBe(undefined);
	});

	it('does not retry a refusal', async () =>
	{
		const { container, requests } = render();
		requests[0].fail(403);
		await tick(10000);
		expect(requests.length).toBe(1);
		expect(container.textContent).toContain("don't have access");
		expect(tryAgain(container)).toBe(undefined);
	});

	it('still accepts the page when the app repeats the request itself', async () =>
	{
		const { container, requests } = render();
		await failAll(requests);
		requests[0].respond(makeRows(1, 3));
		await tick();
		expect(ids(container)).toEqual([1, 2, 3]);
		expect(tryAgain(container)).toBe(undefined);
	});

	it('uses a custom errorState and passes it the error', async () =>
	{
		const errorState = vi.fn((error, retry) => Button({ class: 'mine', click: retry }, 'Retry'));
		const { container, requests } = render({ errorState });
		requests[0].fail(404);
		await tick();
		expect(errorState.mock.calls[0][0]).toMatchObject({ status: 404, retryable: false });
		container.querySelector('.mine').click();
		await tick();
		expect(requests.length).toBe(2);
	});

	it('shows nothing with errorState false, and in a list built to stay silent', async () =>
	{
		for (const props of [{ errorState: false }, { skeleton: null, emptyState: null }])
		{
			const { container, requests } = render(props);
			await failAll(requests);
			expect(count(container, '.bone')).toBe(0);
			expect(container.textContent).toBe('');
		}
	});

	it('does not send a retry after the list was destroyed', async () =>
	{
		const { page, requests } = render();
		requests[0].fail();
		await tick();
		page.destroy();
		await tick(20000);
		expect(requests.length).toBe(1);
	});

	it('does not make the user wait through more slow failures', async () =>
	{
		const { container, requests } = render();
		await tick(90000);
		requests[0].fail();
		await tick();
		expect(tryAgain(container)).toBeTruthy();
	});
});

describe('Failed loads with rows on screen', () =>
{
	it('sends a failing page once per delay, not once per scroll', async () =>
	{
		const { data, requests } = createXhrData();
		const { container } = renderPage([ScrollableList({ cache: 'list', key: 'id', data, rowItem, limit: 3, skeleton })]);
		requests[0].respond(makeRows(1, 3));
		await tick();
		await scroll();
		expect(requests.length).toBe(2);

		requests[1].fail(500);
		for (let i = 0; i < 10; i++)
		{
			await scroll();
		}
		expect(requests.length).toBe(2);

		await tick(1000);
		requests[2].fail(500);
		await tick(4000);
		requests[3].fail(500);
		await tick(8000);
		expect(requests.length).toBe(4);
		expect(tryAgain(container)).toBe(undefined);

		// The user can still ask for the page once the delay is over.
		await tick(2000);
		await scroll();
		expect(requests.length).toBe(5);
		requests[4].respond(makeRows(4, 2));
		await tick();
		expect(ids(container)).toEqual([1, 2, 3, 4, 5]);
	});

	it('keeps the rows and does not retry a failed refresh', async () =>
	{
		const { data, requests } = createXhrData();
		const { page, container } = renderPage([DataList({ cache: 'list', key: 'id', data, rowItem, limit: 3, skeleton })]);
		requests[0].respond(makeRows(1, 3));
		await tick();
		// @ts-ignore
		page.list.refresh();
		requests[1].fail();
		await tick(20000);
		expect(requests.length).toBe(2);
		expect(ids(container)).toEqual([1, 2, 3]);
	});

	it('replaces the empty state when a refresh of an empty list keeps failing', async () =>
	{
		const { data, requests } = createXhrData();
		const { page, container } = renderPage([DataList({ cache: 'list', key: 'id', data, rowItem, limit: 3, emptyState })]);
		requests[0].respond([]);
		await tick();
		expect(count(container, '.empty')).toBe(1);
		// @ts-ignore
		page.list.refresh();
		await failAll(requests);
		expect(count(container, '.empty')).toBe(0);
		expect(tryAgain(container)).toBeTruthy();
	});
});

describe('Custom loaders', () =>
{
	it('retries a rejected promise and shows the error', async () =>
	{
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const loadMoreItems = vi.fn(async () => { throw new Error('offline'); });
		const { container } = renderPage([ScrollableList({ cache: 'list', key: 'id', loadMoreItems, rowItem, limit: 3, skeleton })]);
		await tick(10000);
		expect(loadMoreItems).toHaveBeenCalledTimes(3);
		expect(tryAgain(container)).toBeTruthy();
	});

	it('does not load again when a row fails to render', async () =>
	{
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const loadMoreItems = vi.fn((tracker, callBack) => callBack(makeRows(1, 2), null));
		const broken = () => { throw new Error('bad row'); };
		renderPage([ScrollableList({ cache: 'list', key: 'id', loadMoreItems, rowItem: broken, limit: 3, skeleton })]);
		await tick(10000);
		expect(loadMoreItems).toHaveBeenCalledTimes(1);
	});

	it('treats a success: false body as a failure', async () =>
	{
		let answer = null;
		const data = { xhr: { all: (params, callBack) => { answer = callBack; } } };
		const { container } = renderPage([ScrollableList({ cache: 'list', key: 'id', data, rowItem, limit: 3, skeleton, emptyState })]);
		answer({ success: false, message: 'No' }, { status: 200 });
		await tick();
		expect(count(container, '.empty')).toBe(0);
		expect(tryAgain(container)).toBeTruthy();
	});
});

describe.each([
	['DataTableBody', DataTableBody],
	['ScrollableTableBody', ScrollableTableBody]
])('%s', (name, Body) =>
{
	it('shows the error in a full-width row and recovers', async () =>
	{
		const { data, requests } = createXhrData();
		const { container } = renderPage([{
			tag: 'table',
			children: [
				// @ts-ignore
				new Body({ cache: 'list', key: 'id', tableData: data, limit: 3, columnCount: 4, skeleton: true, emptyState, rowItem: (item) => ({ tag: 'tr', class: 'row', children: [{ tag: 'td', text: String(item.id) }] }) })
			]
		}]);
		expect(count(container, 'tr')).toBe(3);
		await failAll(requests);
		expect(count(container, 'tr')).toBe(1);
		expect(container.querySelector('tr.error-state-row td').getAttribute('colspan')).toBe('4');

		tryAgain(container).click();
		await tick();
		expect(count(container, 'tr')).toBe(3);
		expect(count(container, '.error-state-row')).toBe(0);

		requests[3].respond(makeRows(1, 2));
		await tick();
		expect(ids(container)).toEqual([1, 2]);
		expect(count(container, 'tr')).toBe(2);
	});
});

describe('Filling a short first page', () =>
{
	/**
	 * Lays rows out at 100px each in a 500px tall scroller.
	 */
	const setup = (props = {}, { wide = false, visible = 500 } = {}) =>
	{
		const scroller = document.createElement('div');
		const height = (ele) => ele.querySelectorAll('.row').length * (wide ? 0 : 100) + (wide ? 100 : 0);
		Object.defineProperty(scroller, 'clientHeight', { get: () => visible });
		Object.defineProperty(scroller, 'scrollHeight', { get: () => Math.max(visible, height(document.body)) });
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function() { return height(this); });
		vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() => (wide === 'scrolls' ? 900 : 0));

		const { data, requests } = createXhrData();
		const view = renderPage([ScrollableList({ cache: 'list', key: 'id', data, rowItem, limit: 2, scrollContainer: scroller, ...props })]);
		return { ...view, requests };
	};

	it.each(['down', 'up'])('loads pages until the screen is full (%s)', async (scrollDirection) =>
	{
		const { requests } = setup({ scrollDirection });
		for (let page = 0; page < 3; page++)
		{
			expect(requests.length).toBe(page + 1);
			expect(requests[page].offset).toBe(page * 2);
			requests[page].respond(makeRows(page * 2 + 1, 2));
			await tick(500);
		}
		expect(requests.length).toBe(3);
	});

	it('fills again after a refresh', async () =>
	{
		const { page, requests } = setup();
		for (let i = 0; i < 3; i++)
		{
			requests[i].respond(makeRows(i * 2 + 1, 2));
			await tick(500);
		}
		// @ts-ignore
		page.list.refresh();
		requests[3].respond(makeRows(1, 2));
		await tick(500);
		expect(requests.length).toBe(5);
		expect(requests[4].offset).toBe(2);
	});

	it('stops at the end of the data', async () =>
	{
		const { requests } = setup();
		requests[0].respond(makeRows(1, 1));
		await tick(500);
		expect(requests.length).toBe(1);
	});

	it('does not run away when rows add no height, scroll sideways or are hidden', async () =>
	{
		const wide = setup({}, { wide: true });
		wide.requests[0].respond(makeRows(1, 2));
		await tick(500);
		wide.requests[1].respond(makeRows(3, 2));
		await tick(500);
		expect(wide.requests.length).toBe(2);

		vi.restoreAllMocks();
		const rail = setup({}, { wide: 'scrolls' });
		rail.requests[0].respond(makeRows(1, 2));
		await tick(500);
		expect(rail.requests.length).toBe(1);

		vi.restoreAllMocks();
		const hidden = setup({}, { visible: 0 });
		hidden.requests[0].respond(makeRows(1, 2));
		await tick(500);
		expect(hidden.requests.length).toBe(1);
	});
});
