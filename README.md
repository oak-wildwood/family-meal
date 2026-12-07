# family-meal

Family Meal is a household's recipe collection, and the start of a meal planner. Today it is
a recipe site with a cook mode, an installable app you can share recipe links into, and an
admin flow for importing a recipe from a link and refining it before it is published.

Where it is headed: households with an admin and members, a pantry, and meal planning that
accounts for leftovers ([#29](https://github.com/oak-wildwood/family-meal/issues/29)), with
grocery lists as a possible later step. None of that is built yet. The aim is for Family Meal
to take over the meal planning that an app like AnyList does today.

Until then, every recipe page stays compatible with AnyList: each one carries schema.org
`Recipe` JSON-LD in the server-rendered HTML, so AnyList (and other recipe importers that
don't run JavaScript) can import it from the URL. [AGENTS.md](AGENTS.md) lists the rules that
keep that working.

Built with Angular (server-side rendering) and Supabase.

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
