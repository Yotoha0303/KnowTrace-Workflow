# Security Policy

## Supported versions and deployment boundary

KnowTrace-Workflow is under active development; only the latest code on the default branch is maintained.

The default posture is local use or a protected, trusted network. The repository's default `compose.yaml` binds the application to `127.0.0.1` and does not provide a reverse proxy, TLS termination, or public-facing listener. Do not expose that setup directly to the internet.

Before any public exposure, deployers must independently configure HTTPS and security headers, restrict internal services to loopback/private networking, block internal metrics at the public edge, enforce authentication, and secure SSH and operational monitoring. This list is not a security certification. Compliance assessments, penetration testing, and capacity validation are outside the current stated scope. The intended deployment is for trusted small groups or protected networks, not an anonymous public multi-tenant service.

The Lite Compose configuration includes development-oriented default secrets and disables secure cookies. Change all credentials and secrets, configure HTTPS and secure cookies appropriately, and review the deployment before use beyond a protected local environment. See the [Lite deployment guide](deploy/lite/README.md).

## Report a vulnerability privately

Use GitHub [Private vulnerability reporting](https://github.com/Yotoha0303/KnowTrace-Workflow/security/advisories/new). Do not report vulnerabilities in public Issues or Pull Requests. Do not include real credentials, production databases, user content, evidence attachments, or personally identifying information.

Include, where safe:

- The affected commit or version and deployment context.
- Minimal reproduction steps and the expected and actual behavior.
- The security impact and any mitigation already attempted.
- Logs or screenshots only after removing secrets and private data.

The maintainer will assess the report and determine the scope and disclosure approach. No response-time or remediation guarantee is stated here. Avoid public disclosure of vulnerability details before coordination.

## Deployment responsibilities

- Replace initial or default credentials and use unique, strong secrets.
- Keep `.env` and other secrets out of version control.
- Limit network access and protect database, authentication, and uploaded evidence data.
- Configure an AI provider key only when needed, and keep it private.
