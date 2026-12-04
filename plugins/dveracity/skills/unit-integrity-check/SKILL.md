---
name: unit-integrity-check
description: Audit unit columns and conversion logic in SQL models or data pipelines using canonical Energistics units and explicit physical assumptions.
---

# Unit integrity check

Use dVeracity's deterministic Energistics unit-conversion infrastructure for physical, energy, or emissions-unit integrity. Require the source value, unit, target unit, quantity type, and conversion SQL or pipeline expression. This does not choose emission factors or calculate CO2e equivalence.

1. Inventory unit-bearing columns and conversion expressions. Record aliases, case, scale, aggregation grain, null behavior, and where unit codes or hard-coded factors enter the pipeline. Do not edit production pipelines without approval.
2. Call `ofp_units` to resolve quantity types and canonical symbols; prefer summary responses. Resolve ambiguous codes before converting. An uncontextualized `GAL` must not silently become US or imperial gallons.
3. Capture dictionary provenance and pass its returned version identifier in `ofp_convert.dictionary` to pin the Energistics dictionary. If the server refuses a mismatched pin, investigate the version change rather than dropping the pin.
4. For each authorized representative value, call `ofp_convert` with `value`, `fromUnit`, `toUnit`, and the pin. For mass/volume/energy bridges, obtain documented density or calorific value with its units and relevant physical basis; provide the returned required fields through `assumption`. Never assume a fluid, temperature, pressure, density, or heating-value basis.
5. Treat `422` (`unresolved_unit`, `incompatible_dimension`, `assumption_required`, or `invalid_conversion_parameters`) as a pipeline defect or missing physical parameter. Relay the detail and candidates. Do not invent a factor, silently change the unit, or add a SQL fallback to force success.
6. Compare returned values and units to the existing expression on positive, zero, fractional, and relevant signed values. Investigate tolerance and rounding against the pipeline's declared requirements, not an invented universal threshold. Preserve the server's conversion provenance with each finding.
7. Return a table with source column/expression, original and canonical unit, dictionary pin, supplied physical assumptions, expected versus observed result, and recommended correction. Separate verified conversions from refused/untested ones. Do not describe a unit audit as schema validation or regulatory approval.

Free model/unit tools still require OAuth or an API key. On `401`, request reconnection in Devin settings, not a pasted key. If any workflow step answers `402`, stop and show the returned checkout/access options; no blind retries. Summarize actual `checks_run` and `checks_not_run` when present; otherwise list the conversions attempted and explicitly mark those coverage fields as not reported. Include model provenance through `ofp_model_provenance` when a model mapping is used, and say no policy evaluation was run when that is the case. Results are distinct from accredited third-party assurance.
