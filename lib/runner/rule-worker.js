/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const path = require('path');
const {parentPort, workerData} = require('worker_threads');

const {project, rulesDir} = workerData;

parentPort.on('message', ({id, ruleName, rule}) => {
	try {
		const ruleModule = require(path.join(rulesDir, ruleName.toLowerCase(), 'index.js'));
		const result = ruleModule(project, rule);
		parentPort.postMessage({
			id,
			ok: true,
			messages: result.messages || [],
			rule: result.rule ? {match: result.rule.match, description: result.rule.description} : {},
		});
	} catch (e) {
		parentPort.postMessage({
			id,
			ok: false,
			error: e && e.message ? e.message : String(e),
		});
	}
});
