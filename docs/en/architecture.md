# Architecture

TradeMind Education follows a layered architecture:

```
client → Next.js Route Handlers → Supabase (PostgREST + PostgreSQL)
```

## Layers

| Layer | Responsibility |
|---|---|
| `src/app/` | Pages and API routes |
| `src/components/` | UI components |
| `src/lib/server/` | Server-only logic (auth, Supabase admin, market data) |
| `src/lib/` | Shared models and rules |
| `src/data/` | Scenarios and lessons |

## Key Technologies

- **Next.js 15** — App Router, server and client components
- **React 19** — UI library
- **TypeScript strict** — type safety
- **Tailwind 3** — styling
- **Recharts** — candlestick charts
- **Supabase** — database and authentication

---

[Русский](../architecture.md) — переключиться на русский
