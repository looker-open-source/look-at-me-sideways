/* Copyright (c)  Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */
const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');
const deepGet = require('../../lib/deep-get.js');

module.exports = function(
	project,
) {
	let rule = {
		$name: 'W1',
		match: `$.file..`,
		description: 'Each LookML block within a file should add one level of indentation for any inner line breaks.',
		ruleFn,
	};
	let messages = checkCustomRule(rule, project, {ruleSource: 'internal'});

	return {messages, rule};
};

function isBlockStringsNode(node, isFileRoot) {
	if (!node || !Array.isArray(node.$s)) {
		return false;
	}
	// List/maplist properties (e.g. fields: [...], filters: [...]) also carry $s
	// in lookml-parser v8+, but W1 intentionally does not enforce in-list
	// indentation for historical compatibility with pre-v6 behavior.
	return isFileRoot || node.$s.includes('{');
}

function findTypeTokenIndex(tokens) {
	return tokens.findIndex((t) => Array.isArray(t) && t[0] === '$type');
}

function getLeadingTrivia(childStringsNode) {
	const tokens = Array.isArray(childStringsNode)
		? childStringsNode
		: (childStringsNode && Array.isArray(childStringsNode.$s) ? childStringsNode.$s : null);
	if (!tokens) {
		return '';
	}
	const typeIdx = findTypeTokenIndex(tokens);
	if (typeIdx <= 0) {
		return '';
	}
	return tokens.slice(0, typeIdx).filter((t) => typeof t === 'string').join('');
}

function ruleFn(match, path, project) {
	let object = match;
	if (!object || typeof object !== 'object' || path[0] !== 'file' || path.length < 2) {
		return true;
	}
	const stringsRoot = deepGet(project, [path[0], path[1], '$strings']);
	const isFileRoot = path.length === 2;
	const stringsNode = isFileRoot ? stringsRoot : deepGet(stringsRoot, path.slice(2));
	if (!isBlockStringsNode(stringsNode, isFileRoot)) {
		// This is a parser-generated collection (e.g. $.model), list property, or property without block strings
		return true;
	}
	const strings = stringsNode.$s;

	let {targetIndentation} = path.slice(2).reduce(
		({fragment, targetIndentation}, pathPart) => {
			const next = fragment && fragment[pathPart];
			return {
				fragment: next,
				targetIndentation: targetIndentation + (isBlockStringsNode(next, false) ? 1 : 0),
			};
		}, {
			fragment: stringsRoot,
			targetIndentation: isBlockStringsNode(stringsRoot, true) ? 0 : -1,
		},
	);

	// In lookml-parser v8+, leading whitespace/comments before non-first sibling
	// declarations are attached to the child's own $s (or scalar token array)
	// before its ["$type"] token. Strip this node's own leading trivia (which is
	// checked as part of its parent block) and splice each direct child's leading
	// trivia back into this block's lines.
	const selfTypeIdx = isFileRoot ? -1 : findTypeTokenIndex(strings);
	const ownStrings = selfTypeIdx > 0 ? strings.slice(selfTypeIdx) : strings;

	const lines = ownStrings
		.map((str) => {
			if (!str) {
				return '';
			}
			if (!Array.isArray(str)) {
				return str;
			}
			if (['$type', '$name'].includes(str[0])) {
				return deepGet(project, [...path, str[0]]) || '@' + str[0];
			}
			const leadingTrivia = getLeadingTrivia(deepGet(stringsNode, str));
			return leadingTrivia + '@' + str[0];
		})
		.join('')
		.split('\n');

	// let lines = [], currentLine = ""
	// for(let str of object.$strings){
	// 	if(Array.isArray(str)){
	// 		currentLine += "@"+str[0];
	// 		continue
	// 	}
	// 	let innerLines = str.split(/\n[^\n]*/g)
	// 	currentLine+=innerLines[0]

	// 	if(!newLines){

	// 		}
	// 		currentLine &
	// 		lines.push(...newLines.slice(0,-1))
	// 		currentLine = newLines.slice(-1)[0]
	// 		}
	// 	else {
	// 		currentLine+
	// 		}
	// }

	const problemLines = lines
		.filter((line, l) => l>0 || targetIndentation==0)
		.map((line, l)=> ({
			line, l,
			actual: countIndentsOrLeadingCloses(line),
		}))
		.map((o) => ({...o,
			specialCase:
				o.l === 0 && o.actual === 0 ? 'F' // First line of a deep object is always 0 because external whitespace including indentation is in the parent object
					: o.line === '' ? 'E' // Empty lines are fine
						: o.line[0] === '#' ? 'C' // Lines immediately starting in a comment are fine
							: false,
		}))
		.filter((o)=> o.actual !== targetIndentation && !o.specialCase)
		.map((o) =>
			`Expected inner indentation level: ${targetIndentation}, found ${o.specialCase || o.actual}: `
			+(o.specialCase || o.actual === targetIndentation ? 'ok' : '❌')
			+ o.line.replace(/\n/g, '⏎').replace(/ /g, '•').replace(/\t/g, '→ ').slice(0, 30),
		);

	return problemLines;
}

function countIndentsOrLeadingCloses(line) {
	return line.replace(/ {2}/g, '\t').match(/^\t*}*/)[0].length;
}
