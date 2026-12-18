# Code Signing Policy — CandleTracker

> **Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).**

This document defines the code signing, build provenance, team governance, and privacy policies for official **CandleTracker** desktop releases distributed from [`cl4sic/CandleTracker-trading-app`](https://github.com/cl4sic/CandleTracker-trading-app) and its official website [`https://cl4sic.github.io/CandleTracker-trading-app/`](https://cl4sic.github.io/CandleTracker-trading-app/).

---

## 1. Scope & License

- CandleTracker is free and open-source software licensed exclusively under the OSI-approved **[GNU Affero General Public License v3.0 (`AGPL-3.0-only`)](LICENSE)** with no proprietary components or commercial dual-licensing.
- Official Windows desktop binaries — both the embedded application executable (`CandleTracker.exe`) and the NSIS/Portable installers (`CandleTracker-*-win-x64-setup.exe` and `CandleTracker-*-win-x64-portable.exe`) — are built solely from the public source code in this repository and signed in two CI stages so SmartScreen validates both installer launch and installed app launch.

## 2. Trusted Build Provenance

- All release artifacts are built **exclusively on GitHub-hosted runners** (`windows-latest`, `ubuntu-latest`, `macos-latest`) via [`.github/workflows/release.yml`](.github/workflows/release.yml) triggered by version tags (`v*`) or authorized maintainer dispatch.
- No self-hosted build runners and no locally compiled binaries are ever submitted for signing.
- Every release publishes a `SHA256SUMS.txt` checksum manifest alongside the signed installers so end users can independently verify binary integrity.
- Private signing keys are stored exclusively inside SignPath Foundation's Hardware Security Module (HSM); project maintainers never hold or access private signing key material.

## 3. Team Roles & Access Control

| Role | GitHub Account(s) | Responsibilities |
| :--- | :--- | :--- |
| **Committers & Reviewers** | `@cl4sic` | Authors code, reviews pull requests and dependency updates, verifies CI (`typecheck`, Vitest unit tests, Playwright E2E) prior to merging to `main`. |
| **Release Approvers** | `@cl4sic` | Tags releases (`v*`), reviews build provenance logs, and authorizes signing requests in SignPath. |

- Multi-Factor Authentication (**2FA / MFA**) is mandatory for all GitHub and SignPath accounts with repository write or signing approval privileges.

## 4. Privacy Policy

- **Zero Telemetry & Zero Analytics**: CandleTracker does **not** collect, store, or transmit usage analytics, device fingerprints, advertising IDs, or crash telemetry to any project-operated server.
- **Local-First Persistence**: Drawings, watchlists, preferences, alerts, custom scripts, and bots are stored strictly on the user's own device (`IndexedDB` and local `node:sqlite` inside the OS `userData` folder).
- **Network Requests**:
  - Public market data is fetched directly from public **Binance** and **Yahoo Finance** endpoints solely to display charts and quotes.
  - External notifications (Discord/Telegram webhooks) or optional Binance API order execution occur **only** if explicitly configured and enabled by the user; credentials remain stored locally on the user's machine.

## 5. Maintainer Setup Guide (Enabling SignPath in GitHub Actions)

Once the project is approved by [SignPath Foundation](https://signpath.org/):

1. Install the **SignPath GitHub App** on `cl4sic/CandleTracker-trading-app`.
2. In SignPath, configure an Artifact Configuration (`default` or custom slug) accepting the GitHub Actions ZIP artifact containing `*.exe` PE files (covers both Stage 1 `CandleTracker.exe` and Stage 2 `CandleTracker-*-win-x64-setup.exe` / `CandleTracker-*-win-x64-portable.exe`):
   ```xml
   <artifact-configuration xmlns="http://signpath.io/artifact-configuration/v1">
     <zip-file>
       <pe-file-set>
         <include pattern="**/*.exe" />
         <authenticode-sign />
       </pe-file-set>
     </zip-file>
   </artifact-configuration>
   ```
3. In GitHub (`Settings → Secrets and variables → Actions`), add:
   - **Secrets**:
     - `SIGNPATH_API_TOKEN`
     - `SIGNPATH_ORGANIZATION_ID`
   - **Variables** *(optional — defaults shown)*:
     - `SIGNPATH_PROJECT_SLUG` *(default: `candletracker`)*
     - `SIGNPATH_SIGNING_POLICY_SLUG` *(default: `release-signing`)*
     - `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` *(default: `default`)*
4. Re-run **Actions → Build & Publish Desktop Releases → Run workflow** with the target `tag_name` (e.g. `v2.1.1`) to replace the Windows release assets with SignPath-signed installers automatically.
