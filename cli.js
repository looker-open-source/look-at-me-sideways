#! /usr/bin/env node
/* Copyright (c) 2018 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */
const minimist = require('minimist');
const fromEntries = require('fromentries');
const lams = require('./index.js');
const {printHelp} = require('./lib/cli/help.js');
const rulesCommand = require('./lib/cli/rules-cmd.js');
const evalCommand = require('./lib/cli/eval-cmd.js');

const SUBCOMMANDS = new Set(['lint', 'analyze', 'eval', 'rules', 'help']);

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

const positionals = Array.isArray(cliArgs._) ? cliArgs._ : [];
const firstPositional = positionals[0];
const command = SUBCOMMANDS.has(firstPositional) ? firstPositional : null;

!async function() {
	if (command === 'help') {
		const target = positionals[1];
		printHelp(SUBCOMMANDS.has(target) && target !== 'help' ? target : 'root');
		return;
	}
	if (cliArgs.help) {
		printHelp(command || 'root');
		return;
	}

	switch (command) {
	case 'rules':
		await rulesCommand(cliArgs);
		return;
	case 'eval':
		await evalCommand(cliArgs);
		return;
	case 'analyze':
		await lams({...cliArgs, mode: 'analyze'});
		return;
	case 'lint':
	default:
		await lams({...cliArgs, mode: 'lint'});
	}
}().catch((err) => {
	console.error(err);
	process.exit(1);
});
