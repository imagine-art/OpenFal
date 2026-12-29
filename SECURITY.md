# Reporting a security issue

**[Report a vulnerability privately on GitHub](https://github.com/imagine-art/OpenFal/security/advisories/new).** Use this channel for security problems in the web studio, local runner, downloaded app or release packages. Please keep the details out of public issues, pull requests and Discord while maintainers investigate.

## What to include

- The release tag or commit, operating system and browser. For the hosted studio, include the page and when you saw the problem.
- The affected tool and how you ran it, including whether you paired a runner or connected a provider.
- What happened, who could be affected and the smallest steps that demonstrate the problem using your own data.
- Any workaround you found. Remove credentials, signed links, personal paths and private media from attachments.

Use the [private advisory](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately) for follow-up details and discussion of a fix.

## If you shared a secret by mistake

Revoke an exposed provider key with the provider, replace it in the runner environment and review recent usage. For a leaked pairing token, stop the runner and restart it to create a new session. Remove the secret from the original post, file or screenshot as well.

For installation or generation errors without a security impact, see [Support](SUPPORT.md).
