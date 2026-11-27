#!/usr/bin/env node
// ai-diff-review hook — INACTIVE SKELETON.
//
// TODO: Malakoff Humanis repository — the staged diff must NOT be sent to an external
// AI API (Gemini). Wire this script only once an approved internal LLM endpoint exists.
// Contract to implement then:
//   - read `git diff --cached` (excluding lock files), truncated to 20 000 chars
//   - call the approved endpoint with native fetch (zero dependencies)
//   - log each verdict to .cache/ai-review.log (never inside .git/)
'use strict';

console.log('[ai-review] skipped — TODO: inactive skeleton (no external AI call on MH repos).');
process.exit(0);
