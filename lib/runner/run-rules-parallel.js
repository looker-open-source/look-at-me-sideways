/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const path = require('path');
const {Worker} = require('worker_threads');

/**
 * Run built-in rules, optionally in parallel across a worker_threads pool.
 *
 * @param {object} project - Parsed LookML project
 * @param {Array<{rule: object}>} tasks - Built-in rule tasks to evaluate
 * @param {object} options
 * @param {string} options.rulesDir - Absolute path to rules directory
 * @param {number=} options.workers - Number of worker threads (1 = main thread)
 * @return {Promise<Array<{rule: object, messages: Array}>>}
 */
async function runBuiltInRules(project, tasks, {rulesDir, workers = 1} = {}) {
	if (!tasks.length) {
		return [];
	}

	if (!workers || workers <= 1 || tasks.length <= 1) {
		return tasks.map(({rule}) => {
			try {
				const ruleModule = require(path.join(rulesDir, rule.$name.toLowerCase(), 'index.js'));
				const result = ruleModule(project, rule);
				return {
					rule,
					resultRule: result.rule,
					messages: result.messages || [],
				};
			} catch (e) {
				return {
					rule,
					messages: [{
						rule: 'LAMS1',
						level: 'error',
						description: `LAMS error evaluating rule ${rule.$name.toUpperCase()}: ${e.message || e}`,
					}],
				};
			}
		});
	}

	const poolSize = Math.min(workers, tasks.length);
	const workerPath = path.join(__dirname, 'rule-worker.js');
	const results = new Array(tasks.length);
	let nextIndex = 0;

	const runWorker = () => new Promise((resolve) => {
		const worker = new Worker(workerPath, {
			workerData: {project, rulesDir},
		});

		const dispatchNext = () => {
			if (nextIndex >= tasks.length) {
				worker.terminate().then(resolve, resolve);
				return;
			}
			const idx = nextIndex++;
			const {rule} = tasks[idx];
			worker.postMessage({id: idx, ruleName: rule.$name, rule});
		};

		worker.on('message', (msg) => {
			const {rule} = tasks[msg.id];
			if (msg.ok) {
				results[msg.id] = {
					rule,
					resultRule: msg.rule,
					messages: msg.messages,
				};
			} else {
				results[msg.id] = {
					rule,
					messages: [{
						rule: 'LAMS1',
						level: 'error',
						description: `LAMS error evaluating rule ${rule.$name.toUpperCase()}: ${msg.error}`,
					}],
				};
			}
			dispatchNext();
		});

		worker.on('error', (err) => {
			// Fallback: if a worker crashes, complete remaining tasks synchronously
			while (nextIndex < tasks.length) {
				const idx = nextIndex++;
				const {rule} = tasks[idx];
				results[idx] = {
					rule,
					messages: [{
						rule: 'LAMS1',
						level: 'error',
						description: `LAMS worker error evaluating rule ${rule.$name.toUpperCase()}: ${err.message || err}`,
					}],
				};
			}
			worker.terminate().then(resolve, resolve);
		});

		dispatchNext();
	});

	await Promise.all(Array.from({length: poolSize}, () => runWorker()));
	return results;
}

module.exports = {runBuiltInRules};
