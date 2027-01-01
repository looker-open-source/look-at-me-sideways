/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

function makeProjectWithFields(count) {
	const dimension = {};
	const measure = {};
	for (let i = 0; i < count; i++) {
		if (i % 2 === 0) {
			dimension[`d${i}`] = {$name: `d${i}`, hidden: true};
		} else {
			measure[`m${i}`] = {$name: `m${i}`};
		}
	}
	return {model: {m1: {$name: 'm1', view: {v1: {$name: 'v1', dimension, measure}}}}};
}

describe('Rules', () => {
	describe('S4', () => {
		it('counts all fields ignoring hidden state with AI (100) and CI (400) defaults', () => {
			expect(rule(makeProjectWithFields(100), {mode: 'analyze'})).not.toContainMessage({rule: 'S4', level: 'error'});
			expect(rule(makeProjectWithFields(101), {mode: 'analyze'})).toContainMessage({rule: 'S4', level: 'error', location: 'model:m1/view:v1'});
			expect(rule(makeProjectWithFields(400), {mode: 'lint'})).not.toContainMessage({rule: 'S4', level: 'error'});
			expect(rule(makeProjectWithFields(401), {mode: 'lint'})).toContainMessage({rule: 'S4', level: 'error', location: 'model:m1/view:v1'});
		});
	});
});
