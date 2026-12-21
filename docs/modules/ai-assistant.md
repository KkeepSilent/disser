# AI assistant

## Purpose
Provide educational explanations, guided practice and optional asset/portfolio analysis. Never present predictions as guarantees or silently execute trades.

## Requirements
- Use the established AI integration where available; verify active model, configuration and available APIs.
- Explain trading concepts, lessons and mistakes with relevant context.
- Limit portfolio analysis to authorized and necessary personal data; class access requires explicit permitted scope.
- Keep API keys server-side; validate requests, handle rate limits and do not expose private prompts or other users' data.
- Define Free/Pro allowances separately; exact limits and pricing are not set here.

## Token efficiency
- Send concise stable instructions and only relevant recent messages; summarize older context.
- Retrieve only relevant educational passages; do not attach entire documentation or trade history.
- Calculate balances, percentages and statistics deterministically in application/database code.
- Prefer an economical configured model for routine questions; escalate complex tasks only when justified.
- Cap output/context size, track input/output usage where available, and handle budget exhaustion gracefully.
- Cache public, stable explanations where appropriate. Never share private portfolio/class responses across users.

## Acceptance checks
The assistant receives only permitted scoped data, refuses unauthorized retrieval, handles missing/stale context, and accounts for limits reliably. Long conversations and repeated requests stay within configured context/usage budgets without sacrificing correctness.
