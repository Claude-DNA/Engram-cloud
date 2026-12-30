# Engram Cloud — technical preview

A life in context: private-first personal and lineage archives, not a social network release.

## Available workflows
- New editorial home uses the real React/Zustand/repository foundation and local SQLite. Seven clouds, profile switching, timeline, graph, original-source archive, selective export.
- Talk to Engram: local guided example (rule-based, clearly labelled). Native mode supports configured OpenAI, Anthropic, or Gemini provider with per-action consent and bounded transcript. Review suggested cards, exact user quotes, edit and explicitly select; save selected cards plus checksum-verified conversation original. Proposed duplicates require manual handling; no automatic overwrite. Off-record mode disables extraction and capture.
- Explore a personality: select up to 20 own-profile cards, retrieve at most 5 relevant excerpts by keyword, quote records or use explicitly approved native AI interpretation. Citation validator rejects references and quotes not present in the selected evidence. A cited interpretation is not automatically proven, so outputs remain representations. Empty evidence abstains. It is not the person, a deceased person's consciousness, or a continuous AI instance.
- The browser sample includes a fictional social-style life feed with 30 real local seed records, four fictional relationships, eight illustrated photo posts, illustrative replies and twelve added evidence-context relationships. Photos/replies are demo presentation metadata registered by seed UUID only: they are not original evidence and are not included in exports. No live social network, server, real account, inheritance grant or enforceable cross-user permissions in this preview. Share downloads an unencrypted reviewed selection with advisory audience label, not a revocable grant.

## Running the fictional browser demo
```
npm ci
npm run build:demo
```
Open Engram-Cloud-Test-Sandbox.html. No external calls, backend, login, browser persistence, or live AI. All seeded profiles fictional. Reload discards data. Do not enter private information. Tests assume Python Playwright and a compatible local Chromium; configure the test script's browser path if needed.

## Validation
- TypeScript and Vite build passed.
- 120 unit/regression checks (102 existing plus 18 conversation/retrieval cases) passed.
- Offline Chromium: 9 workflow checks: Home; capture-off; selected-card write plus checksum-verifiable evidence; source retrieval and abstention; profile boundary; explicit sharing approval; reset/no storage; mobile layout; zero outbound requests/errors.
- No external model calls, real user records, native binaries, or production secrets used.
- Native SQLCipher encryption, OS keychain, lock and recovery require macOS runtime tests, verified encrypted backup and restore, security review and failure-mode tests before shipping. Recovery never resets an archive; see [Desktop recovery](DESKTOP_RECOVERY.md) for what is built and tested. Native AI provider integration is implemented, not live-tested. Local source scope and evidence tests are not an independent clinical/security audit.
