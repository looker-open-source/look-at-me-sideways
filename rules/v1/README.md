<p>Views declared in LookML files that are not included in any model are dead code that adds maintenance burden and confusion. Remove unused views or include them in the appropriate model.</p>
<p>Abstract base views (<code>extension: required</code>) and view refinements (<code>+view_name</code>) are excluded from this check.</p>
