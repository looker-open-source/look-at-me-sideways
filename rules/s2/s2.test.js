/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

function makeProjectWithExplores(count) {
	const explore = {};
	for (let i = 0; i < count; i++) {
		explore[`e${i}`] = {$name: `e${i}`, hidden: i % 2 === 0};
	}
	return {model: {m1: {$name: 'm1', explore}}};
}

describe('Rules', () => {
	describe('S2', () => {
		it('counts all explores including hidden ones with AI (25) and CI (100) defaults', () => {
			expect(rule(makeProjectWithExplores(25), {mode: 'analyze'})).not.toContainMessage({rule: 'S2', level: 'error'});
			expect(rule(makeProjectWithExplores(26), {mode: 'analyze'})).toContainMessage({rule: 'S2', level: 'error', location: 'model:m1'});
			expect(rule(makeProjectWithExplores(100), {mode: 'lint'})).not.toContainMessage({rule: 'S2', level: 'error'});
			expect(rule(makeProjectWithExplores(101), {mode: 'lint'})).toContainMessage({rule: 'S2', level: 'error', location: 'model:m1'});
		});
	});
});
