// Filters only the rows already returned by a bounded or existing staff query.
import { escapeHtml as e } from './html.js';
export function localListControls({label='Search records', options=[], count=0, bounded=false}={}) {
    return `<div class="p2-list-controls"><label>${e(label)}<input type="search" data-p2-search maxlength="150"></label>
        ${options.length ? `<label>Filter<select data-p2-filter><option value="">All</option>${options.map(([value,label]) => `<option value="${e(value)}">${e(label)}</option>`).join('')}</select></label>` : ''}
        <button class="admin-secondary-button" type="button" data-p2-clear>Clear filters</button>
        <span data-p2-count role="status">${Number(count)} loaded${bounded ? ' (up to 200)' : ''}</span></div>`;
}
