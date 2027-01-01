/* Copyright (c) 2027 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
const {parse} = require('lookml-parser');
require('../../lib/test-commons.js');

describe('Rules', () => {
	describe('V2', () => {
		it('passes when all views in a model are referenced by explores, joins, extends, or DT SQL_TABLE_NAME', () => {
			const project = parse(`
				model: m1 {
					explore: orders {
						from: orders_base
						join: users {
							sql_on: \${orders.user_id} = \${users.id} ;;
						}
					}
					view: orders_base {
						derived_table: {
							sql: SELECT * FROM \${raw_orders.SQL_TABLE_NAME} ;;
						}
						dimension: user_id {}
					}
					view: users {
						dimension: id {}
					}
					view: raw_orders {
						sql_table_name: raw_orders ;;
					}
				}
			`);
			const result = rule(project);
			expect(result).not.toContainMessage({rule: 'V2', level: 'error'});
		});

		it('errors when a view is included in a model but never referenced', () => {
			const project = parse(`
				model: m1 {
					explore: orders {}
					view: orders {
						sql_table_name: orders ;;
					}
					view: unused_view {
						sql_table_name: unused ;;
					}
				}
			`);
			const result = rule(project);
			expect(result).toContainMessage({
				rule: 'V2',
				level: 'error',
				location: 'model:m1/view:unused_view',
			});
			expect(result).not.toContainMessage({
				rule: 'V2',
				level: 'error',
				location: 'model:m1/view:orders',
			});
		});

		it('does not treat cross-view field references (${alias.field}) as view references', () => {
			const project = parse(`
				model: m1 {
					explore: orders {
						join: ghost_alias {
							from: real_users
							sql_on: \${orders.user_id} = \${ghost_alias.id} ;;
						}
					}
					view: orders {
						dimension: user_id {}
					}
					view: real_users {
						dimension: id {}
					}
					view: ghost_alias {
						sql_table_name: unused ;;
					}
				}
			`);
			const result = rule(project);
			expect(result).toContainMessage({
				rule: 'V2',
				level: 'error',
				location: 'model:m1/view:ghost_alias',
			});
		});

		it('recognizes ${view.SQL_TABLE_NAME} references inside create_process.sql_step', () => {
			const project = parse(`
				model: m1 {
					explore: my_pdt {}
					view: my_pdt {
						derived_table: {
							create_process: {
								sql_step: CREATE TABLE \${SQL_TABLE_NAME} AS SELECT * FROM \${step_source.SQL_TABLE_NAME} ;;
							}
						}
					}
					view: step_source {
						sql_table_name: step_source ;;
					}
				}
			`);
			const result = rule(project);
			expect(result).not.toContainMessage({rule: 'V2', level: 'error'});
		});
	});
});
