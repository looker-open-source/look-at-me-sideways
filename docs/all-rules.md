---
favicon: img/logo.png
---
<!-- This file is generated, and any manual changes will be overwritten. See scripts/build-docs.js -->
# Opting In to Built-in Rules

Built-in rule defaults depend on which LAMS command you run:

- **`lams lint` (CI gate)**: Built-in rules are **opt-in** via your project's manifest (except `P0` and `P1`, which are enabled by default). Pick and choose the rules that make sense for your team's CI checks.
- **`lams analyze` (project analysis)**: All built-in rules are **enabled by default** (except `W1`) unless explicitly disabled in your manifest (e.g. `enabled: no`).

You can also scope any rule to a single mode with `enabled: [lint]` or `enabled: [analyze]`, or inspect effective rule configuration with `lams rules`.

The snippets below are provided as a ready-to-use copy-and-paste starting point to opt in to all currently available built-in rules (remove or comment out any you do not want to enforce).

## LookML (`manifest.lkml`)

```lkml
#LAMS
## Key Dimensions
#rule: K1{} # Primary key naming
#rule: K3{} # Primary keys first
#rule: K4{} # Primary keys hidden
#rule: K7{} # Provide one primary_key
#rule: K8{} # primary_key uses PK dims
## Other Fields
#rule: F1{} # No cross-view fields
#rule: F2{} # No view-labeled fields
#rule: F3{} # Count fields filtered
#rule: F4{} # Description or hidden
#rule: F8{} # Numeric ID/USD value_format_name
#rule: F9{} # Field label 30-char max
#rule: F10{} # Valid suggest_explore / suggest_dimension
#rule: F11{} # Correct NOT NULL / -NULL in measure filters
#rule: F12{} # No conflicting field aliases
## Views
#rule: V1{} # Avoid orphaned views
#rule: V2{} # Avoid unused views included in models
## Transformations & Tables
#rule: T1{} # Triggers use datagroups
#rule: T2{} # Primary keys in DT
#rule: T3.1{} # Table views require filter or row-count test
#rule: T3.2{} # required_filter references valid view field
#rule: T3.3{} # PDT required_filter matches first key
#rule: T11{} # Assert or explicitly alias MIN/MAX/ANY
#rule: T14{} # No Liquid/dynamic SQL in PDTs
#rule: T15{} # Prefer UNION ALL over bare UNION
#rule: T16{} # Avoid PDT rebuild fanout across models
## Explores
#rule: E1{} # Join with subst'n operator
#rule: E2 { options: { strict_mode: yes } } # Join on PK for "one" joins
#rule: E4{} # Enforce base view required_filter
#rule: E5{} # Avoid multiplicative fanout
#rule: E6{} # FK joins are m:1
#rule: E7{} # Explore label 25-char max
#rule: E8{} # Correct NOT NULL / -NULL in explore filters
## Models
#rule: M1{} # Include directives should match files
## Hierarchy
#rule: H1{} # Hoist identifiers
#rule: H2{} # Group fields
#rule: H3{} # Sort-group groups
#rule: H4{} # Group more
#rule: H5{} # Hoist main view
#rule: H6{} # Sort-group views
## Scalability & Size
#rule: S1{} # Limit models per project
#rule: S2{} # Limit explores per model
#rule: S3{} # Limit views per model
#rule: S4{} # Limit fields per view
#rule: S5{} # Limit independent materialization triggers per model
#rule: S6{} # Limit triggered materializations per model
## Whitespace
#rule: W1{} # Block indentation
## Parser Errors & Validation
#rule: P0{} # Generic parser errors
#rule: P1{} # LookML syntax errors
#rule: P2{} # Duplicate singular property errors
#rule: P3{} # Invalid property type errors
#rule: P4{} # Missing required property errors
#rule: P5{} # Invalid property for scope errors
#rule: P6{} # Refinement after final errors
```

## YAML (for `manifest` CLI / config)

```yaml
rule:
  # Key Dimensions
  K1: {} # Primary key naming
  K3: {} # Primary keys first
  K4: {} # Primary keys hidden
  K7: {} # Provide one primary_key
  K8: {} # primary_key uses PK dims
  # Other Fields
  F1: {} # No cross-view fields
  F2: {} # No view-labeled fields
  F3: {} # Count fields filtered
  F4: {} # Description or hidden
  F8: {} # Numeric ID/USD value_format_name
  F9: {} # Field label 30-char max
  F10: {} # Valid suggest_explore / suggest_dimension
  F11: {} # Correct NOT NULL / -NULL in measure filters
  F12: {} # No conflicting field aliases
  # Views
  V1: {} # Avoid orphaned views
  V2: {} # Avoid unused views included in models
  # Transformations & Tables
  T1: {} # Triggers use datagroups
  T2: {} # Primary keys in DT
  T3.1: {} # Table views require filter or row-count test
  T3.2: {} # required_filter references valid view field
  T3.3: {} # PDT required_filter matches first key
  T11: {} # Assert or explicitly alias MIN/MAX/ANY
  T14: {} # No Liquid/dynamic SQL in PDTs
  T15: {} # Prefer UNION ALL over bare UNION
  T16: {} # Avoid PDT rebuild fanout across models
  # Explores
  E1: {} # Join with subst'n operator
  E2: # Join on PK for "one" joins
    options:
      strict_mode: true
  E4: {} # Enforce base view required_filter
  E5: {} # Avoid multiplicative fanout
  E6: {} # FK joins are m:1
  E7: {} # Explore label 25-char max
  E8: {} # Correct NOT NULL / -NULL in explore filters
  # Models
  M1: {} # Include directives should match files
  # Hierarchy
  H1: {} # Hoist identifiers
  H2: {} # Group fields
  H3: {} # Sort-group groups
  H4: {} # Group more
  H5: {} # Hoist main view
  H6: {} # Sort-group views
  # Scalability & Size
  S1: {} # Limit models per project
  S2: {} # Limit explores per model
  S3: {} # Limit views per model
  S4: {} # Limit fields per view
  S5: {} # Limit independent materialization triggers per model
  S6: {} # Limit triggered materializations per model
  # Whitespace
  W1: {} # Block indentation
  # Parser Errors & Validation
  P0: {} # Generic parser errors
  P1: {} # LookML syntax errors
  P2: {} # Duplicate singular property errors
  P3: {} # Invalid property type errors
  P4: {} # Missing required property errors
  P5: {} # Invalid property for scope errors
  P6: {} # Refinement after final errors
```
