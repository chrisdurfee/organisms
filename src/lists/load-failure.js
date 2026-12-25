/**
 * How many times a failed load is sent again without the user asking.
 *
 * @type {number}
 */
const MAX_AUTO_RETRIES = 2;

/**
 * A load that took this long (ms) before it failed is not sent again on
 * its own, so the user is told instead of waiting through more timeouts.
 *
 * @type {number}
 */
const SLOW_LOAD = 20000;

/**
 * @typedef {object} LoadError
 * @property {number} status - The http status, or 0 when unknown.
 * @property {boolean} retryable - Whether sending the request again could work.
 * @property {XMLHttpRequest|null} xhr - The failed request. Pass it to
 *   `getRequestError` from base for a message.
 * @property {*} response - The response, when the server answered with `success: false`.
 */

/**
 * Describes a failed list request.
 *
 * A refusal (4xx, or a 200 with `success: false`) gives the same answer
 * every time, so only connection and server errors are retryable.
 *
 * @param {*} response
 * @param {XMLHttpRequest|null} [xhr]
 * @returns {LoadError}
 */
export const createLoadError = (response, xhr = null) =>
{
	const status = Number(xhr?.status) || 0;
	const refused = !!response || (status >= 400 && status < 500 && status !== 408 && status !== 429);
	return { status, retryable: !refused, xhr: xhr || null, response: response || null };
};

/**
 * Whether the list shows real rows. Skeleton rows do not count.
 *
 * @param {object} list
 * @returns {boolean}
 */
export const hasRows = (list) =>
{
	if (!list || (list.data && list.data.get('showSkeleton')))
	{
		return false;
	}

	const rows = (typeof list.getRows === 'function') ? list.getRows() : null;
	return (Array.isArray(rows) && rows.length > 0);
};

/**
 * Handles a load that failed: sends it again after a delay, and once
 * that stops helping, shows the error in a list that has no rows.
 *
 * The delay also holds back scroll loads (see tracker.isWaiting), so a
 * failing page is not requested on every scroll frame.
 *
 * @param {object} options
 * @param {import('./pagination-tracker.js').PaginationTracker} options.tracker
 * @param {object} options.list
 * @param {LoadError|null} [options.error] - Null when the loader gave no reason.
 * @param {number} options.startedAt - `performance.now()` when the load was sent.
 * @param {function} options.retry - Sends the load again.
 * @returns {void}
 */
export const handleLoadFailure = ({ tracker, list, error = null, startedAt, retry }) =>
{
	const retryable = (error?.retryable !== false);
	const delay = tracker.recordFailure(retryable);
	const isSlow = (performance.now() - startedAt >= SLOW_LOAD);

	if (retryable && !isSlow && tracker.failures <= MAX_AUTO_RETRIES)
	{
		tracker.scheduleRetry(delay, retry);
		return;
	}

	if (hasRows(list) || typeof list?.showLoadError !== 'function')
	{
		return;
	}

	list.showLoadError(error, () =>
	{
		tracker.clearFailures();
		retry();
	});
};
