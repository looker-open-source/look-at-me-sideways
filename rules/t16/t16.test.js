/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
const {parse} = require('lookml-parser');
require('../../lib/test-commons.js');

describe('Rules', () => {
	describe('T16', () => {
		it('passes when a PDT is instantiated in only one model', () => {
			const result = rule(parse(`
				model: m1 {
					view: v1 {
						derived_table: {
							sql: SELECT 1 ;;
							datagroup_trigger: dg1
						}
					}
				}
			`));
			expect(result).not.toContainMessage({rule: 'T16', level: 'error'});
		});

		it('errors when a PDT is instantiated in multiple models', () => {
			const result = rule(parse(`
				model: m1 {
					view: shared_pdt {
						derived_table: {
							sql: SELECT 1 ;;
							datagroup_trigger: dg1
						}
					}
				}
				model: m2 {
					view: shared_pdt {
						derived_table: {
							sql: SELECT 1 ;;
							datagroup_trigger: dg1
						}
					}
				}
			`));
			expect(result).toContainMessage({
				rule: 'T16',
				level: 'error',
				location: 'model:m1/view:shared_pdt/derived_table',
			});
			expect(result).toContainMessage({
				rule: 'T16',
				level: 'error',
				location: 'model:m2/view:shared_pdt/derived_table',
			});
		});

		it('ignores PDT fanout when SQL references _model._name in Liquid', () => {
			const result = rule(parse(`
				model: m1 {
					view: shared_pdt {
						derived_table: {
							sql: SELECT '{{ _model._name }}' AS m ;;
							datagroup_trigger: dg1
						}
					}
				}
				model: m2 {
					view: shared_pdt {
						derived_table: {
							sql: SELECT '{{ _model._name }}' AS m ;;
							datagroup_trigger: dg1
						}
					}
				}
			`));
			expect(result).not.toContainMessage({rule: 'T16', level: 'error'});
		});

		it('passes for ephemeral (non-persisted) derived tables in multiple models', () => {
			const result = rule(parse(`
				model: m1 {
					view: eph_dt {
						derived_table: {
							sql: SELECT 1 ;;
						}
					}
				}
				model: m2 {
					view: eph_dt {
						derived_table: {
							sql: SELECT 1 ;;
						}
					}
				}
			`));
			expect(result).not.toContainMessage({rule: 'T16', level: 'error'});
		});
	});
});
