# Valuto database migration

The Supabase migrations create a private Postgres schema and three authenticated RPCs for exact reads, scoped lists, and atomic writes. The rules in [the original Firestore file](legacy/firestore.rules) are the reference for field validation and allowed operations.

## Access and integrity

- The private table has no client table grants and a deny policy. The public RPCs delegate to rule-enforcing functions in the private schema.
- Private profiles and personal collections are owner-scoped. Public profiles and username claims are available by exact ID only. Family ID lookup, member-only family lists, admin-only request lists, and owner-only expense edits follow the original rules.
- The write RPC checks for a verified email using Supabase Auth, validates field names, types, bounds and the allowed changed fields, and checks all writes before committing a batch. Username ownership is unique and concurrent first-profile creation uses a retryable revision check.
- Creation and update timestamps use UTC ISO 8601 from Postgres. Date-only fields keep their original calendar strings. Expense and income event times still use epoch milliseconds, and INR amounts retain their existing representation.
- Validated receipt and warranty records sync to Supabase. Receipt images use the existing account-scoped IndexedDB store. Active screens refresh on local saves, on reconnect and return, and every 15 seconds while visible.

## Existing Firebase data

This source archive contained rules and app code. It had no Firestore records or Firebase Auth export. The live Valuto project starts with an empty ledger. If the Firebase app already has users or records, migrate them before switching those users over:

1. Export the Firestore records and the Firebase Auth identifiers through the project owner's access. Take a backup and keep the export private.
2. Prepare a verified mapping from Firebase UIDs to the new Supabase Auth UIDs. Match using authorized provider identities, then update references consistently, including family members and admins, member profiles, usernames, join requests, expense owners, and composite budget document IDs.
3. Convert Firestore timestamps to UTC strings with millisecond precision. Preserve numeric expense and income event times, local calendar strings, and amounts.
4. Import through an administrative database connection after validating the batch in staging. Compare record counts and verify sample owners and family access before switching clients. Existing device-only files and settings are keyed by the legacy UID and require an explicit on-device remap if they are to follow the new account.

The older audit and engineering reports describe the Firebase version.
