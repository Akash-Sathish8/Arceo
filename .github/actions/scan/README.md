# Moved

The Arceo Agent Security Scan now lives at **https://github.com/zeidanreza/arceo-scan-action**.

```yaml
      - uses: zeidanreza/arceo-scan-action@v1
```

Setup: https://arceoai.app/github-action

This folder only forwards to it, so older workflows keep working. The server side (`POST /api/scan`, `backend/github_oidc.py`, the free limits) stays in this repo, tested by `backend/tests/test_scan_free_github_action.py`.
