import { Tbody, Td, Tr } from '@base-framework/atoms';
import { Builder, Component, Data } from '@base-framework/base';
import { getSkeletonCount, List } from '../lists/list.js';
import { LoadError } from '../lists/load-error.js';
import { ChildHelper } from '../utils/child-helper.js';
import { SkeletonTableRow } from './skeleton-table-row.js';

/**
 * TableBody
 *
 * This will create a table body component with skeleton support.
 *
 * @param {object} props
 * @property {string} class - The class to add to the list
 * @property {string} key - The key to use to identify the items
 * @property {Array<object>} [items] - The items
 * @property {boolean|object} [skeleton] - Skeleton configuration. Can be true for default or object with { number: 5, row: customRowFunction }.
 *   Without `number` the row count defaults to min(limit, 10) when `limit` is set, otherwise 5.
 * @property {number} [columnCount] - Number of columns for skeleton rows and the empty state
 *   colspan (the empty state falls back to the table header cell count).
 * @property {function} [emptyState] - Returns the layout shown when there are no rows. It is
 *   rendered inside a single full-width row (`tr.empty-state-row > td[colspan]`).
 * @property {function|false} [errorState] - Returns the layout shown when the first page could not
 *   be loaded, called with `(error, retry)`. It is rendered like the empty state. Defaults to a
 *   short message with a "Try again" button; pass `false` to show nothing.
 * @property {boolean} [clone=true] - Deep-copies every batch of rows (the default). Pass `false`
 *   to use the row objects as given and keep one copy of the data in memory; the caller must
 *   not mutate them afterwards. Inherited by DataTableBody and ScrollableTableBody.
 *
 * @class TableBody
 * @extends List
 */
// @ts-ignore
export class TableBody extends List
{
	/**
	 * This will set the default data.
	 *
	 * @returns {Data}
	 */
	setData()
	{
		// @ts-ignore
		const hasItems = this.items && this.items.length > 0;
		// @ts-ignore
		const isSkeletonEnabled = this.skeleton && !hasItems;
		if (isSkeletonEnabled)
		{
			// Create new data with skeleton properties
			return new Data({
				items: this.generateSkeletonRows(),
				hasItems: true, // Show skeleton as if we have items
				showSkeleton: true
			});
		}

		// @ts-ignore
		return super.setData();
	}

	/**
	 * Tags a row that cannot carry the data-row-key attribute itself.
	 *
	 * A <div> is not valid inside <tbody>, so the list wrapper is not
	 * used here. A Component row is left unwrapped and the attribute is
	 * added to its root layout when it renders (its root is normally the
	 * <tr>); any other untagged layout is wrapped in a <tr>.
	 *
	 * @param {object} rowLayout
	 * @param {string} keyValue
	 * @returns {object}
	 */
	wrapRow(rowLayout, keyValue)
	{
		if (rowLayout instanceof Component)
		{
			// @ts-ignore
			const prepareLayout = rowLayout.prepareLayout;
			// @ts-ignore
			rowLayout.prepareLayout = function()
			{
				const layout = prepareLayout.call(this);
				if (layout && typeof layout === 'object')
				{
					layout['data-row-key'] = keyValue;
				}
				return layout;
			};
			return rowLayout;
		}

		return Tr({
			'data-row-key': keyValue
		}, [rowLayout]);
	}

	/**
	 * Generates skeleton rows for the table.
	 *
	 * @returns {Array<object>}
	 */
	generateSkeletonRows()
	{
		// @ts-ignore
		const skeletonConfig = this.skeleton;

		// An explicit count wins; otherwise size the skeleton to the page.
		// @ts-ignore
		const skeletonCount = getSkeletonCount(skeletonConfig, this.limit, 5);
		const customRowFunction = (skeletonConfig && typeof skeletonConfig === 'object')
			? (skeletonConfig.row || null)
			: null;

		// Calculate column count from columnCount prop or default to 3
		// @ts-ignore
		const columnCount = this.columnCount || 3;

		// Generate skeleton rows
		return Array.from({ length: skeletonCount }, (_, index) =>
		{
			if (customRowFunction && typeof customRowFunction === 'function')
			{
				return customRowFunction(index, columnCount);
			}

			return SkeletonTableRow({
				columnCount,
				key: `skeleton-${index}`
			});
		});
	}

	/**
	 * Updates hasItems and syncs the empty state row right away.
	 *
	 * The row lives inside the tbody, so a reactive rebuild of the rows
	 * can remove it while hasItems keeps its value (no publish). Syncing
	 * here keeps the row in step with every row mutation.
	 *
	 * @returns {void}
	 */
	updateHasItems()
	{
		// @ts-ignore
		this.awaitingData = false;
		// @ts-ignore
		super.updateHasItems();
		// @ts-ignore
		this.toggleEmptyState(this.data.get('hasItems') === false);
	}

	/**
	 * A table always says when its rows could not be loaded, since its
	 * header is on screen without them.
	 *
	 * @returns {function|null}
	 */
	getErrorState()
	{
		// @ts-ignore
		const errorState = this.errorState;
		if (typeof errorState === 'function')
		{
			return errorState;
		}

		return (errorState === false)? null : LoadError;
	}

	/**
	 * Shows the error state in a full-width row.
	 *
	 * @param {object|null} error
	 * @param {function} retry
	 * @returns {void}
	 */
	showLoadError(error, retry)
	{
		// @ts-ignore
		super.showLoadError(error, retry);
		// @ts-ignore
		if (!this.loadError || !this.listContainer)
		{
			return;
		}

		this.toggleEmptyState(false);
		this.removeErrorRow();
		// @ts-ignore
		const layout = this.getErrorLayout();
		if (layout)
		{
			// @ts-ignore
			this.errorRow = this.addStateRow('error-state', layout, this.listContainer);
		}
	}

	/**
	 * Removes the error state row.
	 *
	 * @returns {void}
	 */
	clearLoadError()
	{
		// @ts-ignore
		super.clearLoadError();
		this.removeErrorRow();
	}

	/**
	 * @returns {void}
	 */
	removeErrorRow()
	{
		// @ts-ignore
		const row = this.errorRow;
		if (row && row.parentNode)
		{
			ChildHelper.remove(row);
		}
		// @ts-ignore
		this.errorRow = null;
	}

	/**
	 * Adds a full-width row holding a state layout.
	 *
	 * @param {string} name - 'empty-state' or 'error-state'.
	 * @param {object} content
	 * @param {HTMLElement} tbody
	 * @returns {Element|null}
	 */
	addStateRow(name, content, tbody)
	{
		const colspan = this.getEmptyStateColspan(tbody);
		const layout = Tr({ class: `${name}-row`, [`data-${name}`]: 'true' }, [
			// @ts-ignore
			Td({ colspan, class: `${name}-cell` }, [content])
		]);

		// @ts-ignore
		const frag = Builder.build(layout, null, this);
		const row = frag.firstElementChild;
		tbody.appendChild(frag);

		/**
		 * During the first render the tbody is not in its table yet,
		 * so the header cells can only be counted once it is placed.
		 */
		if (colspan === null && row)
		{
			queueMicrotask(() =>
			{
				const count = this.getEmptyStateColspan(tbody);
				const cell = row.firstElementChild;
				if (count !== null && cell)
				{
					cell.setAttribute('colspan', String(count));
				}
			});
		}
		return row;
	}

	/**
	 * Returns the onSet watcher that shows the empty state row, or null
	 * when no emptyState is configured.
	 *
	 * @returns {Array<any>|null}
	 */
	getEmptyStateWatcher()
	{
		// @ts-ignore
		if (typeof this.emptyState !== 'function')
		{
			return null;
		}

		return ['hasItems', (hasItems, ele) =>
		{
			this.toggleEmptyState(hasItems === false, ele);
		}];
	}

	/**
	 * Resolves the empty state colspan: the columnCount prop, else the
	 * number of header cells in the table, else null (unknown).
	 *
	 * @param {HTMLElement} container
	 * @returns {number|null}
	 */
	getEmptyStateColspan(container)
	{
		// @ts-ignore
		const columnCount = Number(this.columnCount);
		if (Number.isFinite(columnCount) && columnCount > 0)
		{
			return columnCount;
		}

		const table = (container && typeof container.closest === 'function')? container.closest('table') : null;
		const headerRow = (table)? table.querySelector('thead tr') : null;
		return (headerRow && headerRow.children.length > 0)? headerRow.children.length : null;
	}

	/**
	 * Adds or removes the empty state row.
	 *
	 * Data-fetching bodies set `awaitingData` until their first response
	 * so an empty body that is still loading never shows the empty state.
	 *
	 * @param {boolean} show
	 * @param {HTMLElement} [container]
	 * @returns {void}
	 */
	toggleEmptyState(show, container)
	{
		// @ts-ignore
		const tbody = container || this.listContainer;
		// @ts-ignore
		if (!tbody || typeof this.emptyState !== 'function')
		{
			return;
		}

		// @ts-ignore
		const current = this.emptyStateRow || null;
		const isShown = (current !== null && current.parentNode === tbody);

		// @ts-ignore
		if (show && this.awaitingData !== true)
		{
			if (isShown)
			{
				return;
			}

			// @ts-ignore
			this.emptyStateRow = this.addStateRow('empty-state', this.emptyState(), tbody);
			return;
		}

		if (isShown)
		{
			ChildHelper.remove(current);
		}
		// @ts-ignore
		this.emptyStateRow = null;
	}

	/**
	 * This will render the list.
	 *
	 * @returns {object}
	 */
	render()
	{
		// @ts-ignore
		const rowCallBack = this.row.bind(this);

		return Tbody({
			onCreated: (ele) =>
			{
				// @ts-ignore
				this.cacheEle(ele, 'listContainer');
			},
			// @ts-ignore
			class: `tbody ${this.class || ''}`,
			/**
			 * The explicit-data form with scope=false skips the per-row
			 * scoped Data allocation (a full Data instance plus two link
			 * subscriptions per item key) that row() never uses. Those
			 * scoped sources are not released on rebuild, so each rebuild
			 * added subscriptions to this data that every later publish
			 * had to walk.
			 */
			// @ts-ignore
			for: [this.data, 'items', rowCallBack, false],

			/**
			 * Declared after for: so the rows are built before the empty
			 * state row is placed.
			 */
			onSet: this.getEmptyStateWatcher()
		});
	}
};