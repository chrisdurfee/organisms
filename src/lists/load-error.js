import { Button, Div, P } from '@base-framework/atoms';

/**
 * Statuses that will not change by trying again.
 *
 * @type {Record<number, string>}
 */
const FINAL_MESSAGES =
{
	401: 'Please sign in to see this.',
	403: "You don't have access to this.",
	404: "We couldn't find this."
};

/**
 * LoadError
 *
 * What a list shows when its first page could not be loaded and it has
 * no `errorState` of its own.
 *
 * @param {import('./load-failure.js').LoadError|null} error
 * @param {function} retry
 * @returns {object}
 */
export const LoadError = (error, retry) =>
{
	const finalMessage = FINAL_MESSAGES[error?.status || 0];

	return Div({
		class: 'flex flex-col items-center justify-center gap-2 p-6 text-center',
		role: 'status'
	}, [
		P({ class: 'text-sm text-muted-foreground' }, finalMessage || "This couldn't be loaded."),
		(finalMessage)? null : Button({
			type: 'button',
			class: 'min-h-11 px-4 text-sm font-medium underline underline-offset-4',
			click: () => retry()
		}, 'Try again')
	]);
};

export default LoadError;
