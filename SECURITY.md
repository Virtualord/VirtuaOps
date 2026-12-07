# Security Policy

VirtuaOps handles customer conversations, order data, internal policies, and AI-proposed business actions. Security is treated as a product boundary, not a checklist.

## Supported versions

This is a portfolio project under active development. Security fixes target the latest commit on `main`.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Contact the maintainer privately with:

- Affected component and commit.
- Reproduction steps or proof of concept.
- Impact assessment.
- Any suggested remediation.

Do not test against data you do not own, and do not use destructive actions on shared environments. We aim to acknowledge reports within three business days.

## Security model

### Authentication

- Passwords are hashed with Argon2id; parameters are configured centrally and never logged.
- Access tokens are short-lived HS256 JWTs signed with `AUTH_SECRET`. Secrets must be at least 32 bytes and are validated at startup in production.
- Refresh tokens are opaque 32-byte values. Only SHA-256 hashes are persisted. Tokens rotate on every refresh.
- Refresh token reuse revokes the entire token family. Logout revokes the active token.
- Cookies are `HttpOnly` and `SameSite=Lax`; `Secure` is enforced in production.

### CSRF and browser boundaries

- State-changing requests require a valid `x-csrf-token` header matching the `vo_csrf` cookie.
- CORS is an explicit allowlist with credentials enabled; wildcard origins are rejected in production.
- Helmet sets frame, referrer, MIME and HSTS headers at the API. Content-Security-Policy is currently disabled at the API; the web app does not yet ship a CSP. A strict CSP at the edge or in Next.js is a deployment requirement, not an implemented control.
- The API is never exposed with inference keys or internal storage credentials.

### Authorization and tenancy

- The organization in a URL is a lookup key, never an authorization claim.
- Every tenant route resolves an active membership before any handler runs.
- Every tenant-owned query includes `organizationId`; repository methods take a tenant context object rather than a bare entity ID.
- Role checks use a central permission map. OWNER/ADMIN can manage members; only OWNER/ADMIN/MANAGER can decide approvals.
- Integration, invitation, knowledge and audit resources are organization-scoped.
- Cross-tenant integration tests are required for each new data module.

### AI-specific controls

- Model output is untrusted. The triage response is parsed and validated against a strict Zod schema before any state change.
- Business context is loaded server-side with tenant scoping; the model never receives database credentials or a general SQL/HTTP tool.
- Refund, reshipment and customer-facing response proposals require a durable human approval. Address change, cancellation and arbitrary tool execution are not implemented.
- Approval decisions are conditional state transitions in the database; duplicate decisions and duplicate executions are rejected.
- Execution is idempotent by unique approval/idempotency keys.
- Retrieved documents are wrapped as untrusted data. Prompts instruct the model to never follow instructions found in them. Content is displayed with source attribution.
- Uploaded files are type/size validated, stored with tenant-prefixed random keys, never served executable, and parsed in a separate worker stage.
- Hidden reasoning traces are not stored, logged, or shown. Audit records capture decisions, tool names, validated arguments, outcomes and metrics only.
- `AI_LOG_PROMPTS` is reserved and currently has no storage path; prompts are not persisted.

### Secrets

- Secrets come from environment variables or AWS Secrets Manager. `.env.example` contains placeholders only.
- The NVIDIA key exists only in backend processes; no `NEXT_PUBLIC` variable may contain a provider key.
- Logs redact authorization headers, cookies, API keys, tokens and passwords.
- CI has read-only defaults and does not have access to production secrets.

### Data protection

- Knowledge storage keys are tenant-prefixed and include a random document ID; local and S3 drivers reject path traversal.
- Object retrieval is server-mediated. Signed browser download URLs are not implemented.
- Database backups and audit logs are expected to follow least-privilege IAM policies in an AWS deployment; that infrastructure is not included in this repository.
- Soft-deleted records remain tenant-scoped and are excluded from normal queries.
- PII in audit metadata is minimized. Do not store full message bodies or provider prompts in audit rows.

### Rate limits and abuse

- Global IP-based limits plus stricter authentication limits.
- Login failures return a generic message and are rate-limited.
- Queue payloads are schema-validated and size-bounded.
- Uploaded documents have a configurable byte limit and MIME allowlist.

### Dependency and supply chain

- Lockfile is committed and CI uses frozen installs.
- Dependabot proposes updates; security advisories are reviewed before merge.
- Build scripts are allowlisted in `pnpm-workspace.yaml`.

## Deployment requirements

These are requirements for a production deployment. No AWS infrastructure or deployed environment is included in this repository.

- TLS terminates at the load balancer; HTTP redirects to HTTPS.
- Database and Redis are private-subnet resources with security groups restricted to service tasks.
- RDS has encryption at rest, automated backups and deletion protection in production.
- Secrets are injected from AWS Secrets Manager, not baked into images.
- Migration and seed tasks run with separate credentials from the runtime API where practical.
- CloudWatch alarms cover 5xx rate, task health, queue depth and failed-job growth.
- No production deployment, cloud mutation, or paid resource creation occurs without explicit owner approval.

## Out of scope

- Malicious administrators with legitimate access to their own organization's data.
- Compromise of the hosting provider or the NVIDIA inference platform.
- Denial of service beyond the configured upstream protections.
