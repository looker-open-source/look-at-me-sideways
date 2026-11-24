/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const fs = require('fs');
const path = require('path');
const {getProjectTempDir} = require('../reporting/project-summary.js');

/**
 * Query and paginate Tier 2 NDJSON results produced by `lams analyze` or `--output=agent`.
 *
 * @param {object} options
 * @param {object=} io
 * @return {object} Query result payload
 */
function queryCommand(options = {}, {console = global.console} = {}) {
	const cwd = options.cwd || process.cwd();
	const resultsFile = options.resultsFile || path.join(getProjectTempDir(cwd), 'results.ndjson');

	if (!fs.existsSync(resultsFile)) {
		const msg = `No results file found at ${resultsFile}. Run \`lams analyze\` first.`;
		console.error(msg);
		return {error: msg, total: 0, results: []};
	}

	const rawLines = fs.readFileSync(resultsFile, 'utf8')
		.split('\n')
		.filter(Boolean);

	let records = rawLines.map((line) => JSON.parse(line));

	if (options.rule) {
		const target = String(options.rule).toUpperCase();
		records = records.filter((r) => (r.rule || '').toUpperCase() === target);
	}
	if (options.level) {
		const target = String(options.level).toLowerCase();
		records = records.filter((r) => (r.level || '').toLowerCase() === target);
	}
	if (options.location) {
		const substr = String(options.location).toLowerCase();
		records = records.filter((r) => (r.location || '').toLowerCase().includes(substr));
	}
	if (options.status) {
		const target = String(options.status).toLowerCase();
		records = records.filter((r) => (r.status || '').toLowerCase() === target);
	}
	if (options.enforcement) {
		const target = String(options.enforcement).toLowerCase();
		records = records.filter((r) => (r.enforcement || '').toLowerCase() === target);
	}
	if (options.tag) {
		const target = String(options.tag).toLowerCase();
		records = records.filter((r) => Array.isArray(r.tags) && r.tags.some((t) => t.toLowerCase() === target));
	}
	if (options.exempt !== undefined) {
		const wantExempt = options.exempt === true || options.exempt === 'true' || options.exempt === 'yes';
		records = records.filter((r) => Boolean(r.exempt) === wantExempt);
	}

	const total = records.length;
	const offset = Math.max(0, Number(options.offset) || 0);
	const limit = options.limit !== undefined ? Math.max(1, Number(options.limit)) : 50;
	const slice = records.slice(offset, offset + limit);
	const hasMore = offset + slice.length < total;
	const nextOffset = hasMore ? offset + slice.length : null;

	const format = options.json ? 'json' : (options.format || 'lines');
	if (format === 'json') {
		console.log(JSON.stringify({
			total,
			offset,
			limit,
			hasMore,
			nextOffset,
			results: slice,
		}, null, 2));
	} else if (format === 'ndjson') {
		for (const r of slice) {
			console.log(JSON.stringify(r));
		}
	} else {
		console.log(`Showing ${slice.length} of ${total} matching results (offset ${offset}):`);
		for (const r of slice) {
			const badges = [r.level, r.rule, r.enforcement, r.status].filter(Boolean).join(' | ');
			console.log(`- [${badges}] ${r.location || '(project)'}: ${r.description || ''}`);
		}
		if (hasMore) {
			console.log(`... ${total - (offset + slice.length)} more. Use --offset=${nextOffset} --limit=${limit}`);
		}
	}

	return {total, offset, limit, hasMore, nextOffset, results: slice};
}

module.exports = queryCommand;
