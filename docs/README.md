# Documentation

Start with the root documents for the product and operating model:

- [README](../README.md) — product overview and local setup
- [ARCHITECTURE](../ARCHITECTURE.md) — system design and runtime units
- [DESIGN](../DESIGN.md) — visual language and interaction principles
- [SECURITY](../SECURITY.md) — threat model and controls
- [API](../API.md) — HTTP route index and conventions
- [ROADMAP](../ROADMAP.md) — verified, partial and planned work
- [CHANGELOG](../CHANGELOG.md) — release history
- [CONTRIBUTING](../CONTRIBUTING.md) — workflow and commit conventions

## Detailed documents

| Area | Documents |
| --- | --- |
| Architecture | [Overview](./architecture/overview.md) · [Real-time](./architecture/realtime.md) |
| Database | [Schema](./database/schema.md) · [Operations](./database/operations.md) |
| AI workflows | [Investigation](./ai-workflows/investigation.md) · [Provider and safety](./ai-workflows/provider-and-safety.md) |
| MCP | [Server and tools](./api/mcp.md) |
| Deployment | [Docker Compose](./deployment/docker.md) · [AWS target](./deployment/aws.md) · [Runbook](./deployment/runbook.md) |
| Design | [Reference notes](./design/README.md) |
| Decisions | [Architecture decision records](./decisions) |

## Status language

The documentation distinguishes three states:

- **Implemented and verified** — exercised in this repository's test suite or a live local smoke run.
- **Implemented, pending verification** — code exists but an environment dependency (for example Docker or AWS) was unavailable.
- **Planned** — described as a target only; no working code path is claimed.

The same distinction is used in [ROADMAP.md](../ROADMAP.md) and the [CHANGELOG](../CHANGELOG.md) known-limitations section.
