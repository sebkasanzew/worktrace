---
name: publish-release
description: >-
  Release a new Worktrace version: bump versions, run pre-release checks, tag,
  and verify CI publishing. Use when releasing or tagging a version.
---

# Publish a Worktrace Release

Prefer triggering `.github/workflows/auto-release.yml` (`gh workflow run auto-release.yml -f bump=<auto|patch|minor|major>`) when `RELEASE_GITHUB_TOKEN` is configured; it opens the version-bump PR with auto-merge, tags `main` after merge, and triggers `.github/workflows/release.yml`. Use the manual workflow below when cutting a release locally.

For CI pipeline internals, required GitHub secrets, local dry-runs, and failed-tag recovery, see [docs/RELEASE.md](../../../docs/RELEASE.md).

## Workflow

### 1. Confirm version and permissions

- Check the current version in `package.json` and recent tags (`git tag --sort=-creatordate | head -n 5`).
- Confirm the target semantic version (`x.y.z`, without a leading `v`) with the user.
- Confirm permission before modifying `src-tauri/tauri.conf.json` (edited by `pnpm version:bump`) and before pushing commits/tags to `origin`.

### 2. Branch from clean `main` and run pre-release checks

Ensure `main` is up to date and clean, then create a release branch (`main` requires a PR and status checks):

```bash
git checkout main && git pull origin main
git status --short
git checkout -b chore/release-<x.y.z>
```

Run local verification (mirrors `.github/workflows/ci.yml`):

```bash
pnpm typecheck
pnpm lint
pnpm i18n:extract
cargo test --manifest-path src-tauri/Cargo.toml
```

- Run `pnpm test:e2e` when app behavior or UI changed.
- Done when all checks pass and `git status --short` is still clean after `pnpm i18n:extract`.

### 3. Bump version and sync lockfile

```bash
pnpm version:bump <x.y.z>
cargo update --workspace --manifest-path src-tauri/Cargo.toml
```

Done when `git diff` contains only the expected version changes across `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock`.

### 4. Open PR, merge to `main`, then tag and push

```bash
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "chore(release): bump version to <x.y.z>"
git push -u origin chore/release-<x.y.z>
gh pr create --base main --head chore/release-<x.y.z> --title "chore(release): bump version to <x.y.z>"
```

Wait for required status checks and merge the PR into `main`, then tag the merged `main` commit:

```bash
git checkout main && git pull origin main
git tag -a v<x.y.z> -m "Release v<x.y.z>"
git push origin v<x.y.z>
```

Pushing the `v<x.y.z>` tag triggers `.github/workflows/release.yml`.

### 5. Monitor and verify the release

If `gh` is available:

```bash
gh run list --workflow=release.yml --limit 5
gh run watch
gh release view v<x.y.z>
```

Done when all five jobs succeed (`create-release`, `build-tauri`, `merge-manifests`, `publish-packages`, `finalize-release`) and the release contains:

- macOS: `.dmg`, `.app.tar.gz`, `.app.tar.gz.sig`
- Windows: `.exe` (NSIS), `.msi`, `Worktrace_<x.y.z>_x64-portable.zip`
- Auto-updater: merged `latest.json`
