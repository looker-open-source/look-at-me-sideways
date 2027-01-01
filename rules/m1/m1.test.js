/* Copyright (c) 2027 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const rule = require('./index.js');
const {parseFiles} = require('lookml-parser');
require('../../lib/test-commons.js');

describe('Rules', () => {
	describe('M1', () => {
		it('passes when all include patterns match at least one file (including duplicate includes)', async () => {
			const project = await parseFiles({
				input: [
					{path: 'm.model.lkml', content: 'connection: "c"\ninclude: "a.view.lkml"\ninclude: "b.view.lkml"\nexplore: a {}\n'},
					{path: 'a.view.lkml', content: 'include: "b.view.lkml"\nview: a { sql_table_name: a ;; }\n'},
					{path: 'b.view.lkml', content: 'view: b { sql_table_name: b ;; }\n'},
				],
				fileOutput: 'by-name',
				modelAssembly: true,
				extensions: true,
				strings: false,
			});
			const result = rule(project);
			expect(result).not.toContainMessage({rule: 'M1', level: 'error'});
		});

		it('errors when an include pattern matches 0 files', async () => {
			const project = await parseFiles({
				input: [
					{path: 'm.model.lkml', content: 'connection: "c"\ninclude: "a.view.lkml"\ninclude: "missing/*.view.lkml"\nexplore: a {}\n'},
					{path: 'a.view.lkml', content: 'view: a { sql_table_name: a ;; }\n'},
				],
				fileOutput: 'by-name',
				modelAssembly: true,
				extensions: true,
				strings: false,
			});
			const result = rule(project);
			expect(result).toContainMessage({
				rule: 'M1',
				level: 'error',
				description: 'Include pattern "missing/*.view.lkml" in "m.model.lkml" matched 0 files (model "m").',
			});
		});
	});
});
