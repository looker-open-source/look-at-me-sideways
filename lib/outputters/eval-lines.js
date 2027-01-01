/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const defaultConsole = console;

/**
 * Concise single-rule outputter (location + description, no rule column).
 *
 * @param {Array} messages
 * @param {object=} options
 * @return {void}
 */
function evalLines(messages, {verbose = false, console = defaultConsole} = {}) {
	const filtered = messages.filter((m) => m && (verbose || m.level !== 'verbose'));
	if (!filtered.length) {
		console.log('No findings.');
		return;
	}
	for (const m of filtered) {
		const loc = m.location || '(project)';
		console.log(`${loc}\t${m.description || ''}`);
	}
}

module.exports = evalLines;
