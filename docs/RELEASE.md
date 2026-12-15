# Releasing Worktrace

Worktrace releases are automated through two GitHub Actions workflows:

- **Scheduled / automatic PR + tagging** (`.github/workflows/auto-release.yml`): runs every Monday at 18:00 UTC (after Renovate's Monday updates) or manually via `workflow_dispatch`. If releasable commits (anything other than `docs:` or `chore(release):`) landed since the last `v*` tag, it computes the next semantic version (`scripts/next-version.mts`), bumps versions, opens a `chore/release-<x.y.z>` PR with auto-merge enabled, and—once merged into `main`—tags `v<x.y.z>` directly on `main`.
- **Build & publish** (`.github/workflows/release.yml`): triggered by pushing a `v*` tag, builds signed macOS/Windows installers, merges `latest.json`, generates categorized GitHub release notes (`.github/release.yml`), and updates Homebrew and Scoop.

## Prerequisites

- Push access to `main` and tags on `sebkasanzew/worktrace`.
- Repository secrets configured in GitHub Actions:
  - `RELEASE_GITHUB_TOKEN` (required for `auto-release.yml`) — Fine-grained PAT scoped to `sebkasanzew/worktrace` with `Contents: Read and write` and `Pull requests: Read and write` (needed so automated PRs trigger CI and tag pushes trigger `release.yml`).
  - `TAURI_SIGNING_PRIVATE_KEY` (required) — private key matching `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`.
  - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (required if key is password-protected).
  - `HOMEBREW_TAP_REPO` (optional) — target repo (e.g., `owner/homebrew-tap`) for `Casks/worktrace.rb`.
  - `SCOOP_BUCKET_REPO` (optional) — target repo (e.g., `owner/scoop-bucket`) for `worktrace.json`.
  - `TAP_GITHUB_TOKEN` (optional) — token with write access to the Homebrew tap and Scoop bucket repos.

## Step-by-Step Release Process

### 1. Prepare `main` and Release Branch

`main` is protected and requires a pull request with passing status checks. Start from a clean, up-to-date `main` and create a release branch:

```bash
git checkout main
git pull origin main
git status --short
git checkout -b chore/release-<x.y.z>
```

Ensure the working tree is clean and all desired PRs are merged into `main`.

### 2. Run Pre-Release Checks

Run the checks that `.github/workflows/ci.yml` enforces:

```bash
pnpm typecheck
pnpm lint
pnpm i18n:extract
cargo test --manifest-path src-tauri/Cargo.toml
```

- If `pnpm i18n:extract` modifies locale files, commit those changes before releasing.
- Optionally run Playwright E2E tests: `pnpm test:e2e`.

### 3. Bump the Version

Use the version bump script (pass `x.y.z` without a leading `v`):

```bash
pnpm version:bump <x.y.z>
cargo update --workspace --manifest-path src-tauri/Cargo.toml
```

`scripts/bump-version.mts` updates:
- `package.json` (`version`)
- `src-tauri/tauri.conf.json` (`version`)
- `src-tauri/Cargo.toml` (`[package].version`)

`cargo update --workspace` updates the `worktrace` entry in `src-tauri/Cargo.lock`.

### 4. Open PR, Merge, Tag, and Push

Commit the version bump on the release branch and open a pull request into `main`:

```bash
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "chore(release): bump version to <x.y.z>"
git push -u origin chore/release-<x.y.z>
gh pr create --base main --head chore/release-<x.y.z> --title "chore(release): bump version to <x.y.z>"
```

After required status checks pass and the PR is merged into `main`, tag the merged commit and push the tag:

```bash
git checkout main
git pull origin main
git tag -a v<x.y.z> -m "Release v<x.y.z>"
git push origin v<x.y.z>
```

> **Note:** Always trigger releases by pushing a `v*` tag after merging to `main` (rather than running `workflow_dispatch` from `main`, because the workflow reads `github.ref_name` as the release tag name).

### 5. Monitor and Verify

Track the GitHub Actions workflow (`Release`):

```bash
gh run list --workflow=release.yml --limit 5
gh run watch
```

Verify the published release assets:

```bash
gh release view v<x.y.z>
```

Expected release assets:
- **macOS (`aarch64-apple-darwin`)**: `.dmg`, `Worktrace.app.tar.gz`, `Worktrace.app.tar.gz.sig`
- **Windows (`x86_64-pc-windows-msvc`)**: NSIS `.exe`, `.msi`, `Worktrace_<x.y.z>_x64-portable.zip`
- **Auto-updater**: merged `latest.json` (plus per-target `latest.json-<target>.json` and `hashes.json-<target>.json`)

Optionally edit the release notes on GitHub to summarize changes for users.

## What the Release Workflow Does

`.github/workflows/release.yml` runs five jobs in sequence:

1. **`create-release`** — Creates a published GitHub Release (`draft: false`, `prerelease: false`) for `v<x.y.z>`.
2. **`build-tauri`** — Runs on `macos-latest` (`aarch64-apple-darwin`) and `windows-latest` (`x86_64-pc-windows-msvc`):
   - Verifies `TAURI_SIGNING_PRIVATE_KEY` is set.
   - Builds signed bundles via `pnpm build:all` (`scripts/build-with-key.mts`).
   - Packages a portable Windows zip (`Worktrace_<version>_x64-portable.zip`).
   - Generates per-target updater manifest via `scripts/generate-latest-json.mts`.
   - Generates SHA-256 hashes via `scripts/hash-artifacts.mts`.
   - Uploads installers, updater artifacts, and partial JSON files to the GitHub Release.
3. **`merge-manifests`** — Downloads all `latest.json-*` files, merges them with `scripts/merge-latest-json.mts`, and uploads the unified `latest.json` (consumed by `tauri-plugin-updater` at `https://github.com/sebkasanzew/worktrace/releases/latest/download/latest.json`).
4. **`publish-packages`** — Downloads `hashes.json-*`, generates `worktrace.rb` and `worktrace.json` via `scripts/generate-package-manifests.mts`, and pushes them to `HOMEBREW_TAP_REPO` and `SCOOP_BUCKET_REPO` (skipped if secrets are unset).
5. **`finalize-release`** — Confirms all jobs completed.

## Local Dry-Run (macOS)

To test signed updater artifact generation locally without tagging:

```bash
pnpm test:release
```

`scripts/test-release.mts` reads `TAURI_SIGNING_PRIVATE_KEY` (or a gitignored `app.key` at the repo root), prompts for `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, runs `pnpm tauri build`, generates `latest.json`, and verifies `Worktrace.app.tar.gz`, `Worktrace.app.tar.gz.sig`, and `latest.json` exist. Never commit `app.key` or signing credentials.

## Troubleshooting

- **Missing signing key error in CI**: Verify `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` are set in repository secrets.
- **Homebrew or Scoop skipped**: Check `HOMEBREW_TAP_REPO`, `SCOOP_BUCKET_REPO`, and `TAP_GITHUB_TOKEN` in repository secrets.
- **Re-running a failed tag**: Delete the failed GitHub Release and remote/local tag before re-tagging:
  ```bash
  gh release delete v<x.y.z> --yes
  git push --delete origin v<x.y.z>
  git tag -d v<x.y.z>
  ```
