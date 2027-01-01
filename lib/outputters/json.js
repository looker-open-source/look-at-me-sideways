/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const defaultConsole = console;

/**
 * Output messages as a pretty-printed JSON array to stdout.
 *
 * @param {Array} messages
 * @param {object=} options
 * @return {void}
 */
function json(messages, {verbose = false, console = defaultConsole} = {}) {
	const filtered = messages.filter((m) => m && (verbose || m.level !== 'verbose'));
	console.log(JSON.stringify(filtered, null, 2));
}

module.exports = json;
