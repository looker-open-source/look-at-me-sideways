/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const fs = require('fs');
const path = require('path');
const defaultConsole = console;

/**
 * Output messages as newline-delimited JSON (NDJSON), either to `resultsFile`
 * (when provided) or to stdout.
 *
 * @param {Array} messages
 * @param {object=} options
 * @return {void}
 */
function ndjson(messages, {verbose = false, resultsFile, console = defaultConsole} = {}) {
	const lines = messages
		.filter((m) => m && (verbose || m.level !== 'verbose'))
		.map((m) => JSON.stringify(m));

	if (resultsFile) {
		fs.mkdirSync(path.dirname(resultsFile), {recursive: true});
		fs.writeFileSync(resultsFile, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8');
	} else {
		for (const line of lines) {
			console.log(line);
		}
	}
}

module.exports = ndjson;
