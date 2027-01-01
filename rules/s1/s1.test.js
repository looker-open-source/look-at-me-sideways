/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

function makeProjectWithModels(count, manifest) {
	const model = {};
	for (let i = 0; i < count; i++) {
		model[`m${i}`] = {$name: `m${i}`};
	}
	return {model, ...(manifest ? {manifest} : {})};
}

describe('Rules', () => {
	describe('S1', () => {
		it('passes at AI default (25) and fails above 25 in analyze mode', () => {
			expect(rule(makeProjectWithModels(25), {mode: 'analyze'})).not.toContainMessage({rule: 'S1', level: 'error'});
			expect(rule(makeProjectWithModels(26), {mode: 'analyze'})).toContainMessage({rule: 'S1', level: 'error'});
		});

		it('passes at CI default (100) and fails above 100 in lint mode', () => {
			expect(rule(makeProjectWithModels(100), {mode: 'lint'})).not.toContainMessage({rule: 'S1', level: 'error'});
			expect(rule(makeProjectWithModels(101), {mode: 'lint'})).toContainMessage({rule: 'S1', level: 'error'});
		});

		it('respects manifest options.max override', () => {
			const project = makeProjectWithModels(5, {rule: {S1: {options: {max: 3}}}});
			expect(rule(project, {mode: 'lint'})).toContainMessage({rule: 'S1', level: 'error'});
		});
	});
});
