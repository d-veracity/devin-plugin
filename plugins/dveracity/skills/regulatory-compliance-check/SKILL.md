---
name: regulatory-compliance-check
description: Evaluate records or EU CBAM declarations against reviewed, version-pinned regulatory policies and report clause coverage, exclusions, and audit provenance.
---

# Regulatory compliance check

Use dVeracity's version-pinned OPA policy-evaluation infrastructure to assess encoded checks, not to provide legal sign-off. Obtain the regulation, reporting period, entity type, authorized input records, and intended decision scope. For EU CBAM, distinguish an import record from an annual declaration and its lines.

1. Call `billing_status` to verify VaaS access. Require `compliance:read` and `compliance:evaluate` scopes for OAuth. On `402`, stop and relay `offers[]`, `checkoutUrl`, or the returned VaaS access link; do not loop or imply VaaS can necessarily be purchased through self-service subscription.
2. Call `compliance_policies` to discover published approved policies. An empty list means none published for that filter, not no obligations. Do not invent a policy or treat list membership as release eligibility: active legacy policies can have incomplete or unreviewed coverage.
3. Read `compliance_policy_register` and `compliance_policy` for the selected policy ID. Inspect version/hash, approved-version verification, release eligibility when present, faithful/weaker checks, review warnings, encoded clauses and exclusions. A missing eligibility field is not approval. Stop and ask for policy review if coverage is unverified, zero-faithful, inconsistent, regression-only, or insufficient for the intended use; do not rely on every framework having an automatic backend refusal.
4. Present the intended policy version and scope before evaluating. Call `compliance_evaluate` only for an approved, adequate scope: an ordinary record uses `policy_id`, `entity_type`, and `entity`; an annual CBAM declaration uses `entity_type: cbam_declaration`, `declaration`, and `lines` as supported by the live schema. Supply only factual context/evidence, never invented attestations. Evaluation stores a new record and counts toward plan limits; bound concurrency and use the advertised deterministic idempotency key for exact repeats.
5. Inspect `decision` and coverage, not just HTTP success. `denied`, `unevaluable`, `not_applicable`, and `error` are not passes. A `422` refusal requires correcting the named scope/data/coverage issue, not retrying or rewriting the policy. Confirm the evaluated policy version/hash and retained source provenance.
6. For an audit, use `compliance_evaluation` with the stored evaluation ID; only the caller who ran it can retrieve it. Preserve the original decision and inputs rather than substituting a new evaluation of a later version.
7. Return a clause-by-clause table: provision, encoded check, result/evidence, exclusion or weaker coverage, and required next action. Include the evaluation ID, policy version/hash, model version from `ofp_model_provenance` when used, actual `checks_run`/`checks_not_run`, and `coverage.note`. Preserve native response names and label absent fields "not reported"; do not fabricate a complete audit trail.

Conclude with the exact boundary: a pass covers only the encoded checks that ran, says nothing about excluded obligations or factual truth of supplied evidence, and is distinct from accredited third-party assurance. Never claim legal sign-off or certification. Keep credentials and sensitive records out of source code, logs, and shared chat; only humans approve and complete payments.
