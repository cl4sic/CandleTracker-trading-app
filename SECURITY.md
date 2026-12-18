# Security Policy

## Supported Versions

Security fixes are applied to the latest `main` branch and published in the newest `v2.x` release on [GitHub Releases](https://github.com/cl4sic/CandleTracker-trading-app/releases/latest).

## Verifying Official Releases

1. Download installers **only** from [`cl4sic/CandleTracker-trading-app/releases`](https://github.com/cl4sic/CandleTracker-trading-app/releases).
2. Verify checksums against `SHA256SUMS.txt`:
   - **Windows**: `certutil -hashfile CandleTracker-<version>-win-x64-portable.exe SHA256`
   - **Linux / macOS**: `sha256sum -c SHA256SUMS.txt`
3. On Windows builds signed via **SignPath Foundation**, verify the Authenticode signature:
   ```powershell
   Get-AuthenticodeSignature .\CandleTracker-<version>-win-x64-portable.exe | Format-List
   ```

See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) for full build provenance, code signing, and privacy details.

## Reporting a Vulnerability

Please report suspected security vulnerabilities privately via [GitHub Security Advisories](https://github.com/cl4sic/CandleTracker-trading-app/security/advisories/new) or open an issue without disclosing exploitable credentials/keys. We aim to acknowledge reports promptly and issue patched releases transparently.
