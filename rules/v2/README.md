Views included into a model (often unintentionally via broad wildcard `include: "*.view.lkml"` statements) that are never referenced by any `explore`, `from`/`view_name`, `join`, `extends`, or `${view.SQL_TABLE_NAME}` reference add unnecessary LookML compilation overhead and clutter.

Scope model `include` statements to only the views that each model actually uses.
