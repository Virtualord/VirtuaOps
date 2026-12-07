# ADR-0008: AWS ECS/Fargate deployment topology

- **Status:** Proposed — not deployed
- **Date:** 2026-12-06

## Context

The project should demonstrate production deployment competence while remaining cost-aware and safe for a portfolio. The local stack must be runnable with Docker Compose. Deployment must not create paid resources without explicit owner approval.

## Decision

Target:

- **ECR** for immutable web/api/worker/mcp images.
- **ECS/Fargate** services behind an **Application Load Balancer** for web and API; worker and MCP on private subnets (MCP optionally internal).
- **RDS PostgreSQL 17** with pgvector, private subnets, encryption, backups and deletion protection.
- **ElastiCache Redis** with TLS and an auth token in production.
- **S3** for knowledge attachments with SSE and tenant-prefixed keys.
- **Secrets Manager** for database, auth, Redis and NVIDIA keys.
- **CloudWatch** logs, metrics and alarms; optional ADOT/OpenTelemetry collector.
- One-off ECS migration task before rollout.
- GitHub Actions OIDC role for build/push/deploy; no long-lived AWS keys.

CloudFormation/Terraform assets are **not included yet**. The target is documented in [docs/deployment/aws.md](../deployment/aws.md); adding infrastructure code and applying it requires explicit human approval and a target account.

## Consequences

- Cost and operational complexity are appropriate for a production portfolio.
- Web and API can scale independently from AI workers.
- The setup needs careful network, IAM and secret configuration outside the application repository.
