/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

function makeProjectWithViews(count) {
	const view = {};
	for (let i = 0; i < count; i++) {
		view[`v${i}`] = {$name: `v${i}`};
	}
	return {model: {m1: {$name: 'm1', view}}};
}

describe('Rules', () => {
	describe('S3', () => {
		it('enforces AI (100) and CI (400) defaults for views per model', () => {
			expect(rule(makeProjectWithViews(100), {mode: 'analyze'})).not.toContainMessage({rule: 'S3', level: 'error'});
			expect(rule(makeProjectWithViews(101), {mode: 'analyze'})).toContainMessage({rule: 'S3', level: 'error', location: 'model:m1'});
			expect(rule(makeProjectWithViews(400), {mode: 'lint'})).not.toContainMessage({rule: 'S3', level: 'error'});
			expect(rule(makeProjectWithViews(401), {mode: 'lint'})).toContainMessage({rule: 'S3', level: 'error', location: 'model:m1'});
		});
	});
});
