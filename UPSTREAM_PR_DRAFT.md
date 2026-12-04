## Summary

Add two commit-pinned dVeracity plugins from `d-veracity/devin-plugin`:

- `plugins/dveracity`: interactive OAuth 2.1 / PKCE, without credential headers.
- `plugins/dveracity-api-key`: `X-Api-Key: ${DVERACITY_API_KEY}` for authorized headless Devin Bots and managed service credentials.

Both provide Open Footprint validation, Energistics unit-integrity checks, and version-pinned OPA policy-evaluation workflows. Shared guidance requires discovery first, explicit clause coverage and exclusions, model/policy provenance, and accurate reporting of `checks_run` / `checks_not_run` (preserving native `checked` fields). These deterministic checks are distinct from accredited third-party assurance.

The plugins contain the same three skills and 512x512 RGBA PNG logo, with no hooks, local executables, embedded credentials, or cross-plugin symlinks. Model/unit discovery is free with account identity; validation/queries are metered; regulatory evaluation is VaaS-gated. Guidance stops on payment-required responses and refuses to guess physical conversion factors.

Use pinned `git-subdir` entries for each plugin at the independently reviewed commit. The vendor guide is `https://dveracity.com/docs/devin`; verify that it returns HTTP 200 and that the source commit is publicly fetchable before submitting. Structural validation does not replace account-holder Cloud/CLI/Desktop/Bot smoke tests.

## Checklist

- [ ] I have read and agree to the [Cognition App Developer Terms](https://cognition.com/legal/app-terms).
