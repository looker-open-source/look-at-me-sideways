The parser rule surfaces errors reported by `lookml-parser`. By default in `lams lint`, only `P0` and `P1` are enabled; in `lams analyze`, all parser sub-rules (`P0`–`P6`) are enabled by default.

To opt in to all parser validation sub-rules at once, you may declare `rule: P {}`. You may also enable all with `rule: P {}` and selectively disable specific sub-rules (e.g. `rule: P3 { enabled: no }`). However, this may expose CI configurations to newly reported errors as parser validation enhancements are introduced, so for granular control in CI, you may opt in to individual sub-rules (e.g. `rule: P2 {}`).

<ul>
	<li id="p0"><b><a href="#p0">P0.</a></b> <code>PARSE_ERROR</code> — Generic parser error other than the specific codes below.</li>
	<li id="p1"><b><a href="#p1">P1.</a></b> <code>SYNTAX_ERROR</code> — LookML syntax error (after expanding any <code>#LAMS</code> conditional comments). Includes a <code>hint</code> with expected syntax context when available.</li>
	<li id="p2"><b><a href="#p2">P2.</a></b> <code>DUPLICATE_SINGULAR_PROPERTY</code> — A singular LookML property was declared more than once in the same block.</li>
	<li id="p3"><b><a href="#p3">P3.</a></b> <code>INVALID_PROPERTY_TYPE</code> — A LookML property value does not match the expected schema type.</li>
	<li id="p4"><b><a href="#p4">P4.</a></b> <code>MISSING_REQUIRED_PROPERTY</code> — A required LookML property is missing from a block.</li>
	<li id="p5"><b><a href="#p5">P5.</a></b> <code>INVALID_PROPERTY_FOR_SCOPE</code> — A known schema property was declared in a scope where it is not valid.</li>
	<li id="p6"><b><a href="#p6">P6.</a></b> <code>REFINEMENT_AFTER_FINAL</code> — A view or explore refinement was applied after a prior refinement marked <code>final: yes</code>.</li>
</ul>
