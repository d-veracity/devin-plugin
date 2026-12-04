---
name: open-footprint-validation
description: Validate dbt, SQL, Snowflake, Databricks, ERP extract, or JSON migration outputs against Open Footprint and return a scoped remediation table.
---

# Open Footprint validation

Use dVeracity's deterministic sustainability data validation infrastructure to check concrete pipeline outputs, not to calculate a footprint or guess emission factors. Obtain the source payload, intended entity/domain, sector, and migration acceptance criteria; request missing inputs instead of inventing them. Minimize sensitive data before sending it to the service.

1. Call `ofp_models` and `ofp_model_provenance`. Record the served model version, source commit, extension-pack status, and domain. Draft extension packs are for review, not adoption.
2. Resolve the target with `ofp_search_entities` and `ofp_entity`; supply the domain for ambiguous names. Map dbt/SQL/Snowflake/Databricks column types, ERP fields, nullability, identifiers, and relationships to the returned schema without silently changing source values.
3. Use `ofp_semantics` and `ofp_semantic_code` for O-DEF mappings. Start with precise codes, such as a low `maxFieldCount`; a generic code alone does not prove semantic equivalence. Record unresolved mappings.
4. Inspect `ofp_sectors`, then `ofp_policies` with the actual sector ID. Distinguish implemented/published guardrails from planned placeholders. No published rules means no sector coverage, not a clean bill of health.
5. Resolve unit columns with `ofp_units`; use `ofp_convert` only for an authorized conversion with an explicit physical basis. Retain dictionary provenance. A `422` is a defect or missing assumption to surface, never permission to guess.
6. Check `billing_status`. Call `ofp_validate` with the resolved entity, domain, payload, and applicable sector/entity type. Use a deterministic supported `Idempotency-Key` for the same unchanged request; limit concurrency. For another standard, call `list_standards` before `validate_data`.
7. Inspect `schemaValid` separately from `checked`, sector-policy outcome, schema coverage, and `checks_not_run`. Do not interpret structural success as substantive compliance; missing range rules, referential integrity, factor provenance, or unit coherence are not implicitly checked.
8. Return the table below, followed by a provenance and coverage summary. Keep actual server error paths/codes and counts; where a field is absent, say "not reported". Report `checks_run` when returned and preserve `checked` when that is the response field.

| Category | Record / field | Evidence from response | Remediation | Recheck needed |
| --- | --- | --- | --- | --- |
| Structural schema errors | Actual path | Required/type/enum constraint and observed error | Concrete mapping or source-data correction | Named schema check |
| Unit / guardrail findings | Actual unit or rule | Conversion refusal or sector-policy outcome | Explicit physical context or rule-specific correction | Named conversion/rule |
| Checks not run | Actual excluded/missing check | `checks_not_run` or unreported coverage | Missing input, unpublished policy, or separate review | Scope still unresolved |

On `401`, reconnect rather than requesting credentials in chat. On `402`, stop metered calls and relay `offers[]`, `checkoutUrl`, or VaaS access instructions; never loop or complete a purchase. Preserve the model version/commit and any policy version used. State that these deterministic checks are distinct from accredited third-party assurance and do not establish legal sign-off.
