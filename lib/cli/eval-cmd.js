/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const path = require('path');
const parser = require('lookml-parser');
const checkCustomRule = require('../custom-rule/custom-rule.js');
const outputters = require('../outputters/index.js');
const {getProjectTempDir} = require('../outputters/agent.js');

/**
 * Evaluate a single ad-hoc LIYAD rule directly against the parsed LookML project
 * without loading or merging rules from manifest.lkml.
 *
 * @param {object} options
 * @param {object=} io
 * @return {Promise<Array<object>>}
 */
async function evalCommand(options = {}, {console = global.console, process = global.process} = {}) {
	const match = options.match;
	const expr = options.expr || options.exprRule;
	if (!match || !expr) {
		console.error('Usage: lams eval --match="<jsonpath>" --expr="<liyad>" [--output=eval-lines|json|ndjson]');
		process.exit(1);
		return [];
	}

	const cwd = options.cwd || process.cwd();
	const ignore = options.ignore || 'node_modules/**';
	const tempDir = getProjectTempDir(cwd);
	const useCache = options.cache !== false;
	const cacheDir = useCache ? (options.cacheDir || path.join(tempDir, 'parser-cache')) : undefined;
	const needsStrings = options.strings !== undefined
		? Boolean(options.strings)
		: /\$strings\b/.test(String(match) + ' ' + String(expr));

	const project = await parser.parseFiles({
		input: options.source,
		conditionalCommentString: 'LAMS',
		fileOutput: 'by-name',
		modelAssembly: true,
		extensions: true,
		strings: needsStrings,
		positions: false,
		...(cacheDir ? {cacheDir} : {cache: false}),
		...(options.gitRef ? {gitRef: options.gitRef} : {}),
		...(options.transformations ? {transformations: options.transformations} : {}),
		cwd,
		globOptions: {ignore},
	});

	if (project.error) {
		throw project.error;
	}

	const ruleDef = {
		$name: 'EVAL',
		match,
		expr_rule: expr,
		...(options.description ? {description: options.description} : {}),
	};

	const rawMessages = checkCustomRule(ruleDef, project, {ruleSource: 'eval'});
	// Strip the synthetic "Rule EVAL summary: ..." info line for concise eval output
	const findings = rawMessages.filter((m) => !(m.level === 'info' && !m.location && /^Rule EVAL summary:/.test(m.description || '')));

	const outputModes = options.json ? 'json' : (options.output || 'eval-lines');
	for (const output of outputModes.split(',')) {
		switch (output) {
		case '': break;
		case 'eval-lines':
			await outputters.evalLines(findings, {verbose: options.verbose || false, console});
			break;
		case 'lines':
			await outputters.lines(findings, {verbose: options.verbose || false, console});
			break;
		case 'json':
			await outputters.json(findings, {verbose: options.verbose || false, console});
			break;
		case 'ndjson':
			await outputters.ndjson(findings, {verbose: options.verbose || false, console});
			break;
		default:
			console.warn(`Unrecognized output mode: ${output}`);
		}
	}

	return findings;
}

module.exports = evalCommand;
