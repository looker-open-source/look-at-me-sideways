/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const fs = require('fs');
const path = require('path');
const lams = require('../index.js');
const {printHelp} = require('../lib/cli/help.js');
const rulesCommand = require('../lib/cli/rules-cmd.js');
const evalCommand = require('../lib/cli/eval-cmd.js');
const {getProjectTempDir, buildSummaryReport} = require('../lib/outputters/agent.js');

const basicProjectDir = path.resolve(__dirname, 'dummy-projects/00-basic');

function makeSilentIo() {
	const logs = [];
	const errors = [];
	return {
		logs,
		errors,
		io: {
			console: {
				log: (...args) => logs.push(args.join(' ')),
				warn: () => {},
				error: (...args) => errors.push(args.join(' ')),
			},
			process: {
				cwd: () => basicProjectDir,
				exit: jest.fn(),
			},
		},
	};
}

describe('CLI Commands & Agentic Features', () => {
	it('prints help for root and subcommands with LIYAD skill path on eval', () => {
		const logs = [];
		const mockConsole = {log: (s) => logs.push(s)};
		printHelp('root', {console: mockConsole});
		printHelp('analyze', {console: mockConsole});
		printHelp('eval', {console: mockConsole});
		printHelp('rules', {console: mockConsole});
		expect(logs[0]).toContain('--manifest <spec>');
		expect(logs[0]).not.toContain('query');
		expect(logs[0]).not.toContain('--workers');
		expect(logs[1]).toContain('Tier 2 NDJSON Record Schema');
		expect(logs[1]).not.toContain('enforcement');
		expect(logs[1]).not.toContain('"resolved"');
		expect(logs[2]).toContain('liyad-rules/SKILL.md');
		expect(logs[2]).not.toContain('markdown');
		expect(logs[3]).toContain('--expand');
	});

	it('rulesCommand renders conditional columns in table mode and supports scoped lookup with truncation and --expand', async () => {
		// Unscoped table with default allow_exemptions/pass_existing omits conditional columns
		const {logs: defaultTableLogs, io: defaultIo} = makeSilentIo();
		await rulesCommand({cwd: basicProjectDir}, defaultIo);
		expect(defaultTableLogs[0]).toBe('Rule\tEnabled?\tTags');

		// Table with non-default allow_exemptions and pass_existing shows both columns
		const {logs: customTableLogs, io: customIo} = makeSilentIo();
		const rules = await rulesCommand({
			cwd: basicProjectDir,
			manifest: {
				rule: {
					S1: {options: {max: 50}, pass_existing: true},
					MY_CUSTOM: {
						description: 'Custom rule with a very long description exceeding fifty characters for truncation test',
						doc_url: 'https://internal.example.com/rules/my-custom',
						allow_exemptions: false,
						match: '$.model.*',
						expr_rule: '($concat "This expression string is deliberately longer than fifty characters")',
					},
				},
			},
		}, customIo);
		expect(customTableLogs[0]).toBe('Rule\tEnabled?\tAllow exemptions?\tPass Existing?\tTags');
		const s1 = rules.find((r) => r.id === 'S1');
		const custom = rules.find((r) => r.id === 'MY_CUSTOM');
		expect(s1.enabled).toBe('Yes');
		expect(s1.lintOptions).toEqual({max: 50});
		expect(custom.allowExemptions).toBe(false);
		expect(custom.docUrl).toBe('https://internal.example.com/rules/my-custom');

		// Scoped lookup truncates >50-char strings unless expanded via --expand
		const {logs: lookupLogs, io: lookupIo} = makeSilentIo();
		await rulesCommand({
			cwd: basicProjectDir,
			_: ['rules', 'MY_CUSTOM'],
			manifest: {
				rule: {
					MY_CUSTOM: {
						match: '$.model.*',
						expr_rule: '($concat "This expression string is deliberately longer than fifty characters")',
					},
				},
			},
		}, lookupIo);
		expect(lookupLogs.some((l) => l.includes('use --expand=expr_rule'))).toBe(true);

		const {logs: expandedLogs, io: expandedIo} = makeSilentIo();
		await rulesCommand({
			cwd: basicProjectDir,
			_: ['rules', 'MY_CUSTOM'],
			expand: 'expr_rule',
			manifest: {
				rule: {
					MY_CUSTOM: {
						match: '$.model.*',
						expr_rule: '($concat "This expression string is deliberately longer than fifty characters")',
					},
				},
			},
		}, expandedIo);
		expect(expandedLogs.some((l) => l.includes('deliberately longer than fifty characters') && !l.includes('use --expand=expr_rule'))).toBe(true);

		// Sub-rules are listed with accurate effective enabled status and can be looked up directly
		const allRules = await rulesCommand({cwd: basicProjectDir, format: 'json'}, makeSilentIo().io);
		expect(allRules.find((r) => r.id === 'P0').enabled).toBe('Yes');
		expect(allRules.find((r) => r.id === 'P2').enabled).toBe('[analyze]');
		expect(allRules.find((r) => r.id === 'T2.1').parentRule).toBe('T2');
		expect(allRules.find((r) => r.id === 'T3.2').parentRule).toBe('T3');

		const subLookup = await rulesCommand({cwd: basicProjectDir, _: ['rules', 'P2', 'T2.1'], format: 'json'}, makeSilentIo().io);
		expect(subLookup.map((r) => r.id)).toEqual(['T2.1', 'P2']);
		expect(subLookup[0].docs).toBeTruthy();
		expect(subLookup[1].docs).toBeTruthy();
	});

	it('analyze mode writes normalized NDJSON (path/file/line, no location/enforcement/category/tags) and prunes old runs', async () => {
		const {logs, io} = makeSilentIo();
		const messages = await lams({
			mode: 'analyze',
			cwd: basicProjectDir,
			cache: false,
			maxResultsFiles: 2,
		}, io);

		expect(io.process.exit).not.toHaveBeenCalled();
		const mdOutput = logs.find((l) => l.includes('# LAMS Analysis Summary'));
		expect(mdOutput).toBeDefined();
		expect(mdOutput).toContain('Error Paths');
		expect(mdOutput).toContain('## Additional Rule Info');
		expect(mdOutput).toContain('**Passing rules**:');
		expect(mdOutput).toContain('W1 (Block indentation)');
		expect(mdOutput).toContain('## Full Results (NDJSON)');
		expect(mdOutput).not.toContain('`location`');
		expect(mdOutput).not.toContain('`enforcement`');
		if (mdOutput.includes('## Impact Areas')) {
			expect(mdOutput).toContain('Distinct Rules with Errors');
		}
		if (mdOutput.includes('## Findings by Rule')) {
			expect(mdOutput).toContain('  - Error paths:');
			expect(mdOutput).toContain('  - Sample:');
		}
		expect(messages.some((m) => m.rule === 'S1')).toBe(true);
		expect(messages.some((m) => m.rule === 'V1')).toBe(true);
		expect(messages.some((m) => m.rule === 'T16')).toBe(true);
		expect(messages.some((m) => m.rule === 'W1')).toBe(false);

		const matchPath = mdOutput.match(/Path: `([^`]+)`/);
		expect(matchPath).not.toBeNull();
		const resultsFile = matchPath[1];
		expect(fs.existsSync(resultsFile)).toBe(true);
		const records = fs.readFileSync(resultsFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
		expect(records.length).toBeGreaterThan(0);
		for (const rec of records) {
			expect(rec.location).toBeUndefined();
			expect(rec.enforcement).toBeUndefined();
			expect(rec.category).toBeUndefined();
			expect(rec.tags).toBeUndefined();
		}
		const errorWithPath = records.find((r) => r.level === 'error' && Array.isArray(r.path));
		if (errorWithPath) {
			expect(errorWithPath.file).toBeTruthy();
			expect(typeof errorWithPath.line).toBe('number');
		}

		// Run two more times with maxResultsFiles: 2 and verify pruning keeps at most 2 files
		await lams({mode: 'analyze', cwd: basicProjectDir, cache: false, maxResultsFiles: 2}, makeSilentIo().io);
		await lams({mode: 'analyze', cwd: basicProjectDir, cache: false, maxResultsFiles: 2}, makeSilentIo().io);
		const runsDir = path.join(getProjectTempDir(basicProjectDir), 'runs');
		const remaining = fs.readdirSync(runsDir).filter((n) => /^results-.*\.ndjson$/.test(n));
		expect(remaining.length).toBeLessThanOrEqual(2);
	});

	it('evalCommand evaluates an ad-hoc LIYAD rule without manifest rules', async () => {
		const {logs, io} = makeSilentIo();
		const findings = await evalCommand({
			cwd: basicProjectDir,
			cache: false,
			match: '$.model.*.view.*',
			expr: '($concat "Found view " ::match:$name)',
			output: 'eval-lines',
		}, io);
		expect(findings.length).toBeGreaterThan(0);
		expect(logs.some((l) => l.includes('Found view '))).toBe(true);
		expect(logs.some((l) => l.includes('Rule EVAL summary'))).toBe(false);
	});

	it('supports enabled: [analyze] vs enabled: [lint] in manifest', async () => {
		const {io: lintIo} = makeSilentIo();
		const lintMsgs = await lams({
			mode: 'lint',
			cwd: basicProjectDir,
			cache: false,
			manifest: {
				rule: {
					F12: {enabled: ['analyze']},
				},
			},
		}, lintIo);
		expect(lintMsgs.some((m) => m.rule === 'F12')).toBe(false);

		const {io: analyzeIo} = makeSilentIo();
		const analyzeMsgs = await lams({
			mode: 'analyze',
			cwd: basicProjectDir,
			cache: false,
			manifest: {
				rule: {
					F12: {enabled: ['analyze']},
				},
			},
		}, analyzeIo);
		expect(analyzeMsgs.some((m) => m.rule === 'F12')).toBe(true);
	});

	it('buildSummaryReport favors --focus JSONPath prefixes when selecting sample findings', () => {
		const summary = buildSummaryReport({
			mode: 'analyze',
			focus: '$.model.sales',
			builtInRules: [{name: 'F4', shortSummary: 'Descriptions', tags: ['User experience']}],
			ruleStatuses: {F4: 'evaluated', W1: 'skipped'},
			messages: [
				{rule: 'F4', level: 'error', path: ['model', 'finance', 'view', 'v1', 'dimension', 'd1'], description: 'Finance dim'},
				{rule: 'F4', level: 'error', path: ['model', 'sales', 'view', 'v2', 'dimension', 'd2'], description: 'Sales dim'},
			],
		});
		expect(summary.byRule.F4.sample.description).toBe('Sales dim');
		expect(summary.byRule.F4.sample.path).toEqual(['model', 'sales', 'view', 'v2', 'dimension', 'd2']);
	});
});
