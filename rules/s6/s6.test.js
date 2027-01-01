/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

function makeProjectWithMaterializations(pdtCount, aggCount) {
	const view = {};
	for (let i = 0; i < pdtCount; i++) {
		view[`pdt${i}`] = {$name: `pdt${i}`, derived_table: {datagroup_trigger: 'dg1'}};
	}
	const aggTables = {};
	for (let i = 0; i < aggCount; i++) {
		aggTables[`agg${i}`] = {materialization: {datagroup_trigger: 'dg1'}};
	}
	return {
		model: {
			m1: {
				$name: 'm1',
				view,
				explore: {e1: {aggregate_table: aggTables}},
			},
		},
	};
}

describe('Rules', () => {
	describe('S6', () => {
		it('enforces AI (25) and CI (100) defaults for triggered materializations per model', () => {
			expect(rule(makeProjectWithMaterializations(20, 5), {mode: 'analyze'})).not.toContainMessage({rule: 'S6', level: 'error'});
			expect(rule(makeProjectWithMaterializations(20, 6), {mode: 'analyze'})).toContainMessage({rule: 'S6', level: 'error', location: 'model:m1'});
			expect(rule(makeProjectWithMaterializations(80, 20), {mode: 'lint'})).not.toContainMessage({rule: 'S6', level: 'error'});
			expect(rule(makeProjectWithMaterializations(80, 21), {mode: 'lint'})).toContainMessage({rule: 'S6', level: 'error', location: 'model:m1'});
		});
	});
});
