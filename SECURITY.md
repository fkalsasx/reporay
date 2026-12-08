# Security Policy

RepoRay analyzes local repositories statically and optionally serves an interactive studio UI over loopback (`127.0.0.1`).

## Reporting a Vulnerability

Use the repository's **Security → Advisories → Report a vulnerability** flow when private reporting is available. If it is unavailable, open a minimal issue requesting a private contact route without posting exploit details, private source code, or credentials publicly.

Include the affected commit or version, a small synthetic reproduction, expected behavior, and potential impact.

## Boundaries

- Only the current `main` source tree is maintained.
- RepoRay does not execute target repository code during `scan`, `report`, or `serve`; it reads and parses source files statically.
- The interactive studio server binds to loopback (`127.0.0.1`) and confines file-preview requests to the scanned workspace root, returning `403` on path-traversal attempts. It is a local developer tool, not a hardened internet-facing server.
- No repository data is sent off-device by RepoRay.
