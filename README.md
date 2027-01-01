# Valuto

Valuto is a personal and family budgeting app for the web and Android. It uses Google sign-in through Supabase Auth and stores budgets, expenses, family membership, and other synced records in Supabase Postgres.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

The default Supabase URL and publishable key are in `supabase/project.json`. To use a separate project, set the two variables from `.env.example` and apply the SQL files in `supabase/migrations` in order.

- `npm run check` runs lint, type checking, unit and database policy tests, and the production build.
- [Google sign-in and Android builds](docs/ANDROID_APK.md)
- [Database migration and access rules](docs/DATABASE_MIGRATION.md)

## License

MIT
