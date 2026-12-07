# AWS deployment target

**Status: documented target, not deployed and not provisioned by this repository.** There is no AWS account, ECR repository, ECS service, database or secret created here, and the manual deploy workflow intentionally stops before any cloud mutation.

See [ADR-0008](../decisions/0008-deployment-topology.md) for the decision and [SECURITY.md](../../SECURITY.md) for the application security model.

## Topology

```text
Route 53
   │
   ├── web.<domain> ──▶ CloudFront / ALB ──▶ ECS service: web (Next.js)
   │
   └── api.<domain> ──▶ ALB ──▶ ECS service: api (Express + Socket.IO)
                                   │
                                   ├── RDS PostgreSQL 17 + pgvector (private)
                                   ├── ElastiCache Redis (private, TLS + auth)
                                   └── S3 knowledge bucket (private, SSE)

ECS service: worker (private, no inbound) ── same RDS/Redis/S3
ECS service: mcp (private, optional) ── internal API URL + bearer token
ECS one-off task: migrations (before rollout)
```

## AWS building blocks

| Concern | Service | Notes |
| --- | --- | --- |
| Images | ECR | Immutable tags (git SHA); scan on push; one repository per process |
| Compute | ECS/Fargate | Separate services for web, api, worker, mcp; CPU/memory per role |
| Load balancing | ALB | HTTPS listener, WAF optional; sticky sessions not required because Socket.IO uses the Redis adapter |
| Database | RDS PostgreSQL 17 | pgvector extension, private subnets, encryption, PITR, deletion protection |
| Cache/queue | ElastiCache Redis | TLS, AUTH token, Multi-AZ for production |
| Files | S3 | Private bucket, SSE-KMS, tenant-prefixed keys, no public access |
| Secrets | Secrets Manager | DB URL, AUTH_SECRET, Redis URL, NVIDIA key, MCP credentials/token |
| Logs/metrics | CloudWatch | JSON logs, alarms for 5xx, queue age, DB connections, run failures |
| DNS/TLS | Route 53 + ACM | Certificates in the ALB region |
| CI identity | GitHub OIDC → IAM role | No long-lived AWS access keys |

## Required environment differences

- `NODE_ENV=production`
- `COOKIE_SECURE=true`, `COOKIE_DOMAIN=.example.com`, HTTPS-only
- `WEB_URL` and `API_URL` set to the public HTTPS origins
- `DATABASE_URL` uses the RDS endpoint; migrations use the direct endpoint
- `REDIS_URL` uses `rediss://` with the auth token
- `STORAGE_DRIVER=s3` with bucket/region/credentials from the task role (preferred) or Secrets Manager
- `AI_PROVIDER=nvidia`, key injected from Secrets Manager, never baked into an image
- `MCP_TRANSPORT=http`, `MCP_HOST=0.0.0.0`, token required, private security group

Use separate NVIDIA keys per environment if possible. Rotate `AUTH_SECRET` only with a planned session invalidation; refresh tokens are hashed and will not survive a secret change.

## Rollout order

1. Build and scan images; push immutable tags to ECR.
2. Run the migration one-off task and wait for success.
3. Deploy `worker` (it may process old and new queue payloads; keep payloads backward compatible).
4. Deploy `api`; wait for target-group health on `/health/ready`.
5. Deploy `web`.
6. Deploy `mcp` if enabled.
7. Smoke test login, ticket read, approval read, knowledge search and a queued investigation.
8. Watch error rate, p95 latency, queue depth/age and AI failure rate.

## Rollback

- Application: redeploy the previous image tag. Database migrations must be backward compatible; do not roll back a destructive migration.
- Queue: pause consumers if a bad payload version is being processed; drain or requeue deliberately.
- Feature kill switches: set `AI_PROVIDER=mock` to stop hosted inference calls; set `MCP_ALLOW_WRITES=false`; disable automatic investigation in organization settings.

## What is intentionally absent

- Terraform/CDK/CloudFormation modules and a bootstrap script.
- An actual ECS task definition, ALB rule set or IAM policy JSON.
- A functioning deploy job. `.github/workflows/deploy.yml` requires manual confirmation and currently only documents the boundary.

Adding these requires explicit owner approval, a target account, budget confirmation and a separate change. This keeps the portfolio repository honest and avoids surprise spend.
