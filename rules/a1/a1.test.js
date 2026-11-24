/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
const {parse} = require('lookml-parser');

describe('Rules', () => {
	describe('A1', () => {
		it('computes project inventory and file/view inclusion counts', () => {
			const result = rule(parse(`
				model: m1 {
					explore: e1 {}
					view: v1 {
						dimension: d1 {}
						measure: m1 {}
					}
					view: v2 {
						derived_table: {
							sql: SELECT 1 ;;
							datagroup_trigger: dg1
						}
						dimension: d2 {}
					}
				}
			`));
			expect(result.inventory).toMatchObject({
				files: 0,
				models: 1,
				explores: 1,
				views: 2,
				derivedTables: 1,
				pdts: 1,
				dashboards: 0,
				totalFields: 3,
				fields: {
					dimension: 2,
					dimension_group: 0,
					measure: 1,
					filter: 0,
					parameter: 0,
				},
			});
			expect(result.messages[0].level).toBe('info');
			expect(result.messages[0].rule).toBe('A1');
		});
	});
});
