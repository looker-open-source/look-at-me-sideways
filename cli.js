#! /usr/bin/env node
/* Copyright (c) 2018 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */
const minimist = require('minimist');
const fromEntries = require('fromentries');
const lams = require('./index.js');
const {printHelp} = require('./lib/cli/help.js');
const rulesCommand = require('./lib/cli/rules-cmd.js');
const queryCommand = require('./lib/cli/query-cmd.js');

const SUBCOMMANDS = new Set(['lint', 'analyze', 'query', 'rules', 'summary']);

const rawArgv = process.argv.slice(
	process.argv[0] == 'lams'
		? 1 // e.g. lams --bla
		: 2, // e.g. node cli.js --bla
);

const parsed = minimist(rawArgv, {
	alias: {
		source: ['input', 'i'],
		help: ['h'],
	},
});

const cliArgs = fromEntries(
	Object.entries(parsed)
		// Convert kebab-case and snake_case to camelCase
		.map(([k, v]) => [k.replace(/[-_][a-zA-Z-0-9]/g, (s) => s.slice(1).toUpperCase()), v]),
);

const firstPositional = Array.isArray(cliArgs._) && cliArgs._[0];
const command = SUBCOMMANDS.has(firstPositional) ? firstPositional : null;

!async function() {
	if (cliArgs.help) {
		printHelp(command || 'root');
		return;
	}

	switch (command) {
	case 'rules':
		rulesCommand(cliArgs);
		return;
	case 'query':
		queryCommand(cliArgs);
		return;
	case 'analyze':
		await lams({...cliArgs, mode: 'analyze'});
		return;
	case 'summary':
		await lams({...cliArgs, mode: 'summary'});
		return;
	case 'lint':
	default:
		await lams({...cliArgs, mode: 'lint'});
	}
}();
