# dVeracity for Devin

Two Devin plugins for deterministic sustainability data validation, Energistics unit-conversion, and version-pinned OPA policy-evaluation infrastructure. Results report `checks_run` and `checks_not_run` alongside model and policy provenance, where those fields are returned; Open Footprint validation uses `checked`. Preserve response names and mark absent coverage as not reported. These checks are distinct from accredited third-party assurance, not legal sign-off or certification.

**Private staging:** not yet submitted to the Devin marketplace. Public availability, production deployment, and acceptance of Cognition's terms require founder approval and independent QA. The companion [Devin guide](https://dveracity.com/docs/devin) must return HTTP 200 before submission; its PR is not a deployment.

## Choose one connection mode

| Plugin | Authentication | Intended use |
| --- | --- | --- |
| `dveracity` — dVeracity | OAuth 2.1 / S256 PKCE; no credential headers in the manifest | Interactive per-user sign-in in Devin Cloud, CLI, and Desktop |
| `dveracity-api-key` — dVeracity (API key) | `X-Api-Key: ${DVERACITY_API_KEY}` | Headless Devin Bots, CI migrations, or organization-scoped service credentials |

Both connect to `https://api.dveracity.com/mcp`. Free account-scoped tools still need identity. `initialize`, `tools/list`, and `billing_plans` allow anonymous discovery. Installing both variants usually duplicates tools; select the authentication mode you need.

### Review the feature branch locally

From the reviewed checkout, on a machine with the Devin CLI:

```sh
devin plugins install --local ./plugins/dveracity
devin mcp login
```

Or install `./plugins/dveracity-api-key` instead. Supply `DVERACITY_API_KEY` through the client's supported credential/environment configuration, not a shell command recorded in history. Never commit a real `dvrc_` key, paste it into chat, or include it in a diagnostic report.

Local installs use the actual folder and do not publish or sync the plugin to Devin Cloud. Sign in to the CLI first, and start a new session after installing. Plugin installation and MCP authentication are separate; syncing a plugin does not share credentials across devices.

### Devin Cloud and managed scopes

1. Open **Customize -> Plugins**, then select **Myself** (Personal), the **Organization**, or **Enterprise** scope for which you have permission.
2. Select **Add plugin -> From repository** with `d-veracity/devin-plugin` and subdirectory `plugins/dveracity` or `plugins/dveracity-api-key`. Private sources require the relevant Git integration to have repository access. This reads the configured source/ref: until the feature PR is merged, use a ZIP of the reviewed plugin directory via **Upload .zip**, with `.devin-plugin/plugin.json` at the ZIP root, rather than the license-only default branch.
3. Inspect the source, permissions, rules, and skills before approving installation. Wait for indexing, then use **Connect MCP**, the plugin's **Connect** action, or **Customize -> MCPs**.
4. OAuth: approve dVeracity's sign-in/consent prompt in chat or the Connect flow. For a shared-scope install with per-user authorization, select **Personal** access; do not unintentionally share a personal login. The OAuth application should identify itself as Devin, not impersonate dVeracity.
5. API key: configure `DVERACITY_API_KEY` with an authorized organization-scoped `dvrc_...` credential for headless Bots. Choose the narrowest suitable Personal, Organization, or Enterprise scope. Scope determines who can use the shared connection; use a service credential, rotate it appropriately, and keep production access separate from QA.
6. Start a new session. First confirm free discovery with `ofp_models`; do not run metered validation or a policy evaluation without approval for the payload, cost, and stored evaluation.

After merge, and only where the source is accessible, a personal git installation can use:

```sh
devin plugins install d-veracity/devin-plugin#plugins/dveracity
```

For approved headless usage, replace the subdirectory with `plugins/dveracity-api-key`. For governed distribution, use a full commit-pinned `git-subdir` source rather than a moving branch. Official instructions: [Devin plugins](https://docs.devin.ai/product-guides/plugins.md) and [CLI reference](https://docs.devin.ai/cli/extensibility/plugins/overview).

## Workflow skills

Use the chosen plugin namespace, for example:

- `/dveracity:open-footprint-validation`: validate dbt/SQL/Snowflake/Databricks migration outputs, ERP extracts, or JSON; separate structural errors, unit/guardrail findings, and checks not run.
- `/dveracity:unit-integrity-check`: audit unit columns and conversion SQL using canonical symbols, a pinned Energistics dictionary, and explicit physical assumptions.
- `/dveracity:regulatory-compliance-check`: inspect policy coverage, evaluate an authorized record or EU CBAM declaration, and retrieve its stored audit result.

The API-key variant uses `/dveracity-api-key:<skill>`. Each variant carries the same always-on guidance and three skills; there are no startup scripts, hooks, or local MCP executables.

## Live tool tiers

Checked against the [server card](https://api.dveracity.com/.well-known/mcp/server-card.json) on **2026-12-04**, server version **0.9.1**, **27 tools**. The current card and `billing_plans` remain authoritative for pricing and availability.

| Tier | Tools | Boundary |
| --- | --- | --- |
| Free discovery and unit conversion (14) | `ofp_models`, `ofp_search_entities`, `ofp_entity`, `ofp_sectors`, `ofp_sector`, `ofp_policies`, `ofp_semantics`, `ofp_semantic_code`, `ofp_model_provenance`, `ofp_units`, `ofp_convert`, `semantic_templates`, `list_standards`, `keri_identity` | Account identity required; vLEI identity may be unconfigured |
| Metered validation and semantic query (3) | `ofp_validate`, `validate_data`, `semantic_query` | Current card: 1 credit ($0.01) per call; check balance and advertised idempotency |
| VaaS-gated regulatory compliance (5) | `compliance_policies`, `compliance_policy`, `compliance_policy_register`, `compliance_evaluate`, `compliance_evaluation` | Plan/scopes required; evaluation stores a record and counts toward plan limits |
| Billing and status (5) | `billing_plans`, `billing_status`, `billing_purchase`, `billing_subscribe`, `credits_balance` | `billing_plans` is anonymous; `credits_balance` is deprecated; checkout requires human approval |

## Refusals and data handling

- **401:** reconnect OAuth or correct/rotate the API key in secure connection settings. Never request credentials in chat. A registration using a confidential-client auth method is rejected; public clients use `none` and S256 PKCE.
- **402:** stop metered calls and show the returned `offers[]`, `checkoutUrl`, or VaaS access instructions. Never retry in a loop or complete a purchase. VaaS access is not necessarily sold through self-service subscription. The commerce restriction applies to ChatGPT/OpenAI hosts, not Devin; the inspected serving revision has no deployment-specific override.
- **422 conversion:** ambiguous `GAL`, incompatible dimensions, or missing density/calorific basis requires a factual correction. Never invent a factor or SQL fallback. Keep dictionary provenance.
- **422 evaluation:** scope, source-hash, coverage, or policy refusal is not a pass. A listed policy is not universally release-eligible. Inspect its register, faithful/weaker checks, exclusions, approved-version verification, and warnings before use.
- Keep `checks_run`/`checked`, `checks_not_run`, schema validity, model version/commit, and policy version/hash separate. A schema-only success is not substantive regulatory compliance.
- Send only authorized, minimized payloads. Review your organization's Devin session retention and residency terms, including US-hosted session considerations, before sending sensitive records. Do not assume the plugin guarantees a hosting region. See dVeracity's [Privacy Policy](https://dveracity.com/privacy) and [Trust page](https://dveracity.com/trust).

## Development and validation

Requires Node 22; no npm dependencies or install step.

```sh
node scripts/sync-shared-assets.mjs
npm test
```

Edit shared content only in `plugins/dveracity`; the sync command copies `logo.png`, `AGENTS.md`, and `skills/` into `plugins/dveracity-api-key` as ordinary files, leaving its manifest intact. Validation checks byte parity and rejects external symlinks. Both logos are byte-identical to `dveracity-web/public/brand/dveracity-icon-512.png`: PNG signature, 512x512, RGBA color type 6.

The Node validator combines the authored-plugin rules from Cognition's marketplace with the plugin-template checks and stricter project requirements. A structural pass is not an end-to-end OAuth, paid-tool, or legal approval. The unmodified upstream validators must also pass against both pinned-subdirectory and vendored submission preparations before the founder submits.

Upstream validation sources:
- `CognitionAI/devin-marketplace`, commit `c935e03dc902b2d7a51875f34277258d02594b37`, `scripts/validate.py`.
- `CognitionAI/plugin-template`, commit `dd46026e57a228050b34c25961cdf9b82d5415bd`, `scripts/validate-plugins.mjs`.

Their MIT copyright and permission notice is retained in `THIRD_PARTY_NOTICES`. dVeracity's repository is Apache-2.0; `LICENSE` is copied unchanged from `d-veracity/semantic-mcp`. No files are added to or modified in either semantic-MCP tree.

## Launch holds from the readiness audit

1. Live MCP/OAuth discovery passes; source-level Devin PKCE/redirect/commerce cases pass. An actual Devin Cloud/CLI sign-in and API-key Bot smoke test still requires the account holder.
2. Read-only Cloud Run inspection at 2026-12-04 08:07Z confirms 100% traffic on `dve-backend-00548-fbz`, serving dVE main `c872f9d868508aec8c270b0ad650bd1a2a46500e`, including PRs #632 and #634. `APPLICABILITY_ROUTING` is already `enforce`; this task did not change it. `CLIENT_COMMERCE_POLICY` is unset, so the ChatGPT/OpenAI-only default applies. The 2026-12-02 07:44Z to 2026-12-04 07:44Z log window contains zero routing divergence/failure/profile-resolution events and 11 successful evaluation requests across revisions 00547/00548. Enforce mode does not run shadow comparisons; these observations do not prove zero mismatches under representative shadow coverage.
3. Draft policies are filtered and review/coverage warnings exist. Zero-faithful/rendered/inconsistent coverage and regression-only refusals are CBAM-specific, not universal. The live Approved CSRD core policy shows zero faithful verdicts (8 weaker, 3 not-a-rule), 11 pending dispositions, and approved enforcement limited to 5 presence-only, 3 typed-only, and 3 unresolved checks. GHG Corporate v8 instead has 17 faithful verdicts but mixed enforcement and unresolved checks; do not generalize an old zero-faithful snapshot to every legacy policy. AJ must decide on a targeted backend release-eligibility guard PR before launch; this plugin does not change backend behavior.
4. The authenticated live review UI on 2026-12-04 shows the approved EU methane policy with 5 faithful/encoded checks and matching saved/approved 6-month, 5-day, and 30-day offsets; OGMP shows 4 faithful/encoded checks and matching 36/60-month offsets. No missing offset repair was observed in those records. The three candidate rulebooks (EPA Part 98, Brazil SBCE, and CVM 193) are now labeled Approved despite their proposed titles; old fixture statuses are not current evidence. Admin approval alone is not a universal release-eligibility guarantee.
5. Sandbox `/explorer` and `/verifications` return the app's 404 view in an existing authenticated browser session; they are absent from the current router. The actual `/verification-engine` route is protected in source, and a cookie-free `/api/auth/me` request returns 401. An authenticated browser observation is not an anonymous end-to-end access test.

Review the internal PR reports for exact file/line evidence and sandbox-route observations. Do not deploy, publish npm/MCP releases, make this repository public, or submit upstream as part of staging. AJ must review the readiness holds, obtain independent QA, merge/deploy the guide and verify HTTP 200, review Cognition's terms/CLA and indemnity, then personally authorize public visibility and upstream submission. The terms checkbox in `UPSTREAM_PR_DRAFT.md` is intentionally unchecked.
