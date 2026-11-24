/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const path = require('path');
const lams = require('../index.js');
const {printHelp} = require('../lib/cli/help.js');
const rulesCommand = require('../lib/cli/rules-cmd.js');
const queryCommand = require('../lib/cli/query-cmd.js');
const {runBuiltInRules} = require('../lib/runner/run-rules-parallel.js');
const {parse} = require('lookml-parser');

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
	it('prints help for root and subcommands', () => {
		const logs = [];
		const mockConsole = {log: (s) => logs.push(s)};
		printHelp('root', {console: mockConsole});
		printHelp('analyze', {console: mockConsole});
		printHelp('query', {console: mockConsole});
		printHelp('rules', {console: mockConsole});
		expect(logs[0]).toContain('Commands:');
		expect(logs[1]).toContain('lams analyze');
		expect(logs[2]).toContain('lams query');
		expect(logs[3]).toContain('lams rules');
	});

	it('rulesCommand lists built-in rules with tags and effective lint/analyze status', () => {
		const {io} = makeSilentIo();
		const rules = rulesCommand({cwd: basicProjectDir, format: 'json'}, io);
		const w1 = rules.find((r) => r.id === 'W1');
		const a1 = rules.find((r) => r.id === 'A1');
		const f12 = rules.find((r) => r.id === 'F12');
		expect(w1.defaultAnalyze).toBe(false);
		expect(a1.category).toBe('analysis');
		expect(f12.tags).toContain('Data correctness');
	});

	it('analyze mode runs advisory rules, skips W1 by default, emits Markdown Tier 1 + queryable Tier 2, and does not exit 1', async () => {
		const {logs, io} = makeSilentIo();
		const messages = await lams({
			mode: 'analyze',
			cwd: basicProjectDir,
			cache: false,
		}, io);

		expect(io.process.exit).not.toHaveBeenCalled();
		const mdOutput = logs.find((l) => l.includes('# LAMS Analysis Summary'));
		expect(mdOutput).toBeDefined();
		expect(mdOutput).toContain('## Project Inventory');
		expect(mdOutput).toContain('## Findings Summary');
		expect(messages.some((m) => m.rule === 'A1' && m.level === 'info')).toBe(true);
		expect(messages.some((m) => m.rule === 'W1')).toBe(false);

		const queried = queryCommand({cwd: basicProjectDir, level: 'info', rule: 'A1', format: 'json'}, io);
		expect(queried.total).toBe(1);
		expect(queried.results[0].rule).toBe('A1');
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

	it('runs built-in rules in parallel via worker_threads', async () => {
		const project = parse(`model: m { view: v { dimension: d1 {} } }`);
		const rulesDir = path.resolve(__dirname, '../rules');
		const tasks = [
			{rule: {$name: 'F4'}},
			{rule: {$name: 'F12'}},
			{rule: {$name: 'A1'}},
		];
		const results = await runBuiltInRules(project, tasks, {rulesDir, workers: 2});
		expect(results).toHaveLength(3);
		expect(results.map((r) => r.rule.$name)).toEqual(['F4', 'F12', 'A1']);
		expect(results[2].messages[0].rule).toBe('A1');
	});
});
