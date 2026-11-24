/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
const {parse} = require('lookml-parser');

describe('Rules', () => {
	describe('A2', () => {
		it('counts PDT and aggregate table instances across models', () => {
			const result = rule(parse(`
				model: m1 {
					explore: e1 {
						aggregate_table: agg1 {
							query: { dimensions: [d1] }
							materialization: { datagroup_trigger: dg1 }
						}
					}
					view: v1 {
						derived_table: {
							sql: SELECT 1 ;;
							datagroup_trigger: dg1
						}
						dimension: d1 {}
					}
				}
			`));
			expect(result.footprint).toEqual({
				pdtsInFiles: 0,
				pdtInstances: 1,
				aggregateTableInstances: 1,
				totalRebuiltTables: 2,
			});
			expect(result.messages[0].level).toBe('info');
			expect(result.messages[0].rule).toBe('A2');
		});
	});
});
