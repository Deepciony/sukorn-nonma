# Install & operations

Long-form setup. Kept out of `README.md`/`CLAUDE.md` so agents don't load it every session.

## First run

```bash
npm install
docker run -d --name moo-pg -e POSTGRES_USER=moo -e POSTGRES_PASSWORD=moo \
  -e POSTGRES_DB=moo_kratha -p 5432:5432 postgres:16-alpine
npx prisma migrate deploy
npx prisma db seed          # ingredients / 7 categories
npx tsx scripts/sync-menu.ts   # sets + à la carte items the shop sells
npm run dev                 # http://localhost:3100
```

Later runs: `docker start moo-pg && npm run dev`.

Auto-start on session open: `.claude/settings.json` runs `scripts/dev-up.ps1` (starts Docker
Desktop → Postgres → dev server; exits early if :3100 already answers).

## Env (`.env`)

| Var | Notes |
|---|---|
| `DATABASE_URL` | `postgresql://moo:moo@localhost:5432/moo_kratha` |
| `APP_URL` | `http://localhost:3100` |
| `AUTH_SECRET` | NextAuth v5 |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google login |
| `LINE_CLIENT_ID` / `LINE_CLIENT_SECRET` | optional provider |
| `PROMPTPAY_ID`, `STORE_LAT`, `STORE_LNG` | payments / delivery distance |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob (transfer slips) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | only for `npm run gen:images` |

`.env` is not auto-loaded by standalone tsx scripts — they read it manually.

## Google OAuth

1. console.cloud.google.com → project → **APIs & Services → OAuth consent screen** (External,
   app name, support email; add test users while in Testing).
2. **Credentials → Create OAuth client ID → Web application**
   - JS origin: `http://localhost:3100`
   - Redirect URI: `http://localhost:3100/api/auth/callback/google`
3. Put id/secret in `.env`, restart dev (env is read at boot).

`Missing required parameter: client_id` = empty env or server started before the env was set.

## Images

- Sets + à la carte: `public/dishes/<id>.png`, mapped in `lib/dish-images.ts` / `lib/ala-images.ts`.
- Builder ingredients: `public/ingredients/<slug>.png`, mapped in `lib/ingredient-images.ts`
  (key = Thai ingredient name = DB id). Missing file → line icon fallback, so partial fills are safe.
- Generate: `npm run gen:images` — prompts per set in `scripts/dish-prompts.ts`. Provider is
  Pollinations (free, keyless); swap `generate()` in `scripts/gen-images.ts` for Gemini/OpenAI
  (both need billing enabled; Gemini free tier has no image quota).
- Watermarked source photos: `npx tsx scripts/crop-watermark.ts` trims top 7% / bottom 9%.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Clicks/scroll dead, login link missing, CSS raw | Two dev servers; stale one holds :3100. Kill all node on :3100, start one. |
| Cart shows total but no items | Fixed overlay trapped by a `backdrop-blur`/`will-change` ancestor, or whole-state zustand read. Portal + selectors. |
| `Hydration failed` | Persisted (localStorage) cart rendered before mount — gate with `lib/use-mounted.ts`. |
| Checkout 401 / `.find of undefined` | Not logged in; `/checkout` guards with a login prompt. |
| Broken dish image | Map entry exists but file missing under `public/`. |
| Corrupt cart | `localStorage.removeItem("moo-kratha-cart")` |

## Deploy notes

Run `npx tsx scripts/sync-menu.ts` against the production DB after changing sets or à la carte items.
Without it `/api/orders` rejects them, because orders are priced from DB products.
