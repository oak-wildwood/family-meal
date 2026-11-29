# family-meal

Family Meal: Angular recipe site whose pages import cleanly into AnyList

## Running locally

Recipe pages render on the server from Supabase, so the dev server needs the project URL
and anon key. Put them in a `.env` file at the repo root:

    cp .env.example .env    # then fill in SUPABASE_URL and SUPABASE_ANON_KEY
    npm start

`npm start` loads `.env` with Node's `--env-file-if-exists`, so it still runs when the
values are exported in your shell instead. `.env` is gitignored; only `.env.example`, with
placeholders, is committed. Use the anon (publishable) key only, never the service-role key.

`npm run recipe:check` and `recipe:check:all` don't read `.env`: without `SUPABASE_URL`
exported they check against the recipe files, so `npm run verify` gives the same result
on every machine.

## License

The source code is under the [MIT License](LICENSE). The recipe content in `public/recipes/`
(text and images) is not covered by it, and all rights to it are reserved.
