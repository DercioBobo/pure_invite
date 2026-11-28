# Pure Invite

Turn one invitation design and one guest list into personalised PDF invites.
Everything runs in the browser; nothing is uploaded. See `docs/` for the project plan.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

## Tests

```bash
npm test           # unit tests (Vitest): layout, PDF positions, guest import, batch generation
npm run e2e        # browser tests (Playwright, uses the installed Chrome)
                   # sign-in tests need SUPABASE_SECRET_KEY in .env.test.local (never commit it):
                   # npx supabase projects api-keys --reveal  → copy the "secret" key
npm run test:db    # database security tests against the linked Supabase project (rolled back)
```

## Database

Schema changes are migrations in `supabase/migrations/`, applied with the Supabase CLI (no Docker needed):

```bash
npx supabase migration new <name>   # create a migration file
npx supabase db push --remote       # apply pending migrations to the linked project
npm run db:types                    # regenerate src/lib/supabase/database.types.ts
npm run test:db                     # re-run the security tests
```

## How it works

- `src/lib/layout.ts` lays out each field's text (shrink to fit, alignment). The same function drives the
  on-screen preview and the PDF, so they match.
- `src/lib/generate.ts` writes the PDFs with pdf-lib; the original design page stays vector.
- `src/lib/guests.ts` imports Excel/CSV/pasted lists and maps columns to fields.
- `src/workers/generate.worker.ts` runs batch generation off the main thread.
- `src/lib/storage.ts` autosaves the work in the browser (IndexedDB).

Fonts in `public/fonts` are SIL Open Font License (see `public/fonts/LICENSE.txt`).
