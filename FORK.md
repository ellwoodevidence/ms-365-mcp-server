# ellwoodevidence/ms-365-mcp-server

A fork of [Softeria/ms-365-mcp-server](https://github.com/Softeria/ms-365-mcp-server)
that Ellwood Evidence runs as an internal MCP server behind Paperclip. It
releases from a reviewed upstream tag plus a few fork-only commits. Every change
that is useful upstream is offered there; once upstream releases it, the fork
drops its copy.

## Branches and tags

- **`main`** tracks upstream `main` unchanged.
- **Feature branches** (for example `feat/<name>`) start from upstream `main`.
  Each one is also the branch of its upstream pull request, so it carries only
  the feature: no fork metadata.
- **`ellwood`** is the release branch. It holds upstream's reviewed release tag,
  plus pending features (cherry-picked), plus the fork-only commits below.
- **Tags** `v<upstream version>-ellwood.<n>` on `ellwood` build a release with
  [`.github/workflows/ellwood-release.yml`](.github/workflows/ellwood-release.yml).

## What differs from upstream on `ellwood`

- **Base:** upstream `v0.207.1` (`2e6012e`).
- **`MS365_MCP_REQUIRE_OWN_APP=true`:** an opt-in check that refuses to start on
  a built-in client ID, or on a tenant-independent authority (`common`,
  `organizations`, `consumers`). Without it, an unset `MS365_MCP_CLIENT_ID`
  silently falls back to the upstream project's multi-tenant app. Ellwood's
  image always sets it. This change is offered upstream.
- **Dependencies:** `semver` 7.8.6 (GHSA-rfgr-cjwv-66j6), from upstream's
  Dependabot.
- **Workflows:** upstream's `release.yml` and `build.yml` are removed on this
  branch, because they publish to npm, ghcr and the MCP Registry.
  `ellwood-ci.yml` runs upstream's checks plus an audit of the shipped
  dependencies; `ellwood-release.yml` builds releases. On `main`, upstream's
  workflows stay but are disabled in the repository settings.
- **Package:** `@ellwoodevidence/ms-365-mcp-server`, never published to npm.
  The release attaches the `npm pack` tarball, `SHA256SUMS`, `SHA512SUMS` and
  `integrity.txt` (the npm lockfile integrity), with a build provenance
  attestation:

  ```sh
  gh attestation verify ellwoodevidence-ms-365-mcp-server-<version>.tgz --repo ellwoodevidence/ms-365-mcp-server
  ```

- **Metadata:** `repository` points here. `mcpName` and `server.json` are
  upstream's and are not published.

## Rules

- The fork is public: no secrets, no client data, synthetic fixtures only.
- Workflows use GitHub-owned actions pinned to full commit SHAs.
- A release installs with `npm ci --omit=dev --omit=optional --ignore-scripts`.
  The optional Azure Key Vault and `keytar` dependencies aren't used.

Consumer: the Ellwood apps-catalog Microsoft 365 adapter (Paperclip's
Microsoft 365 connector), installed from Artifact Keeper.
