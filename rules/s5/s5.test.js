/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

describe('Rules', () => {
	describe('S5', () => {
		it('counts trigger datagroups + independently triggered PDTs and aggregate tables (AI: 4, CI: 8)', () => {
			const project = {
				model: {
					m1: {
						$name: 'm1',
						datagroup: {
							dg_sql: {sql_trigger: 'SELECT 1'},
							dg_interval: {interval_trigger: '1 hour'},
							dg_cache_only: {max_cache_age: '1 hour'},
						},
						view: {
							pdt_shared: {derived_table: {datagroup_trigger: 'dg_sql'}},
							pdt_indep1: {derived_table: {sql_trigger_value: 'SELECT 1'}},
							pdt_indep2: {derived_table: {interval_trigger: '2 hours'}},
						},
						explore: {
							e1: {
								aggregate_table: {
									agg_shared: {materialization: {datagroup_trigger: 'dg_sql'}},
									agg_indep: {materialization: {sql_trigger_value: 'SELECT 2'}},
								},
							},
						},
					},
				},
			};
			// Total independent triggers = 2 datagroups + 2 PDTs + 1 agg table = 5
			expect(rule(project, {mode: 'analyze'})).toContainMessage({rule: 'S5', level: 'error', location: 'model:m1'});
			expect(rule(project, {mode: 'lint'})).not.toContainMessage({rule: 'S5', level: 'error'});
		});
	});
});
