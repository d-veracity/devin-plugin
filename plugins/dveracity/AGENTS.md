# dVeracity

Use deterministic sustainability data validation, Energistics unit-conversion, and version-pinned OPA policy-evaluation infrastructure for these tasks:
- Check sustainability, carbon, or methane payloads and pipeline outputs against Open Footprint.
- Convert physical, energy, or emissions units deterministically; unit conversion does not calculate CO2e.
- Map ERP/warehouse fields using O-DEF semantic codes, or evaluate records against approved regulatory policies such as EU CBAM.
Do not use it for generic GHG textbook explanations or unverified emission-factor guessing.

## Discovery first
1. Free authenticated discovery (`ofp:read`): `ofp_models` -> `ofp_search_entities` / `ofp_entity` -> `ofp_semantics` / `ofp_semantic_code` -> `ofp_sectors` / `ofp_policies` -> `ofp_units` / `ofp_convert`.
2. Metered schema/guardrail validation (`ofp:validate`): `ofp_validate`, or `list_standards` before `validate_data`. Check structural validity AND whether sector/policy rules ran; schema-only success is not substantive compliance.
3. VaaS plan-gated regulatory evaluation (`compliance:read`, `compliance:evaluate`): `compliance_policies` -> `compliance_policy_register` / `compliance_policy` -> `compliance_evaluate`.
A listed policy is not necessarily release-eligible. Inspect review warnings, faithful-check counts, approved-version verification, clause coverage, and exclusions; stop and ask for review if these do not support the intended use.

## Operational boundaries
- Check `billing_status` before metered work; avoid unbounded parallel bursts.
- For supported metered validation/query workflows, derive a deterministic `Idempotency-Key` from the operation and unchanged input; reuse it only for that same request. Use the advertised header or `params._meta.idempotencyKey`.
- On HTTP `402`, never retry in a loop. Show returned `offers[]`, `checkoutUrl`, or VaaS access instructions; only a human may approve and complete payment.
- On `ofp_convert` HTTP `422` (ambiguous `GAL`, incompatible dimensions, missing density/calorific basis), surface the missing physical parameter or defective unit logic. Never invent a fallback factor in code or SQL.
- Report `checks_run`, `checks_not_run`, model version from `ofp_model_provenance`, and policy version accurately. Preserve response field names (`ofp_validate` uses `checked`); mark absent fields as not reported, never fabricate coverage.
- Preserve unit-dictionary and evaluated-policy provenance. A pass covers only the checks actually run, not excluded obligations.
- Results are distinct from accredited third-party assurance: never say validation certifies regulatory compliance or substitutes for an accredited verifier's opinion.
- Keep credentials in Devin connection settings, not source files, prompts, logs, or reports; send only authorized, minimized payloads.
