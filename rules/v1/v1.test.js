/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
require('../../lib/test-commons.js');

describe('Rules', () => {
	describe('V1', () => {
		it('passes when all non-abstract file views are included in a model', () => {
			const project = {
				file: {
					'a.view': {
						view: {
							'orders': {$name: 'orders'},
							'base_orders': {$name: 'base_orders', extension: 'required'},
							'+orders': {$name: '+orders'},
						},
					},
				},
				model: {
					m1: {
						view: {
							orders: {$name: 'orders'},
						},
					},
				},
			};
			const result = rule(project);
			expect(result).not.toContainMessage({rule: 'V1', level: 'error'});
		});

		it('errors when a non-abstract view in a file is not included in any model', () => {
			const project = {
				file: {
					'orphan.view': {
						view: {
							orphan_view: {$name: 'orphan_view'},
						},
					},
				},
				model: {
					m1: {
						view: {
							other_view: {$name: 'other_view'},
						},
					},
				},
			};
			const result = rule(project);
			expect(result).toContainMessage({
				rule: 'V1',
				level: 'error',
				location: 'file:orphan.view/view:orphan_view',
			});
		});

		it('passes when project has no models', () => {
			const project = {
				file: {
					'standalone.view': {
						view: {
							standalone_view: {$name: 'standalone_view'},
						},
					},
				},
				model: {},
			};
			const result = rule(project);
			expect(result).not.toContainMessage({rule: 'V1', level: 'error'});
		});
	});
});
