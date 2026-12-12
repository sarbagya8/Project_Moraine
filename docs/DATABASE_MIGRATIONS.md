# Database migrations

Treat the target as a live database until its owner and environment have been verified. The application never runs migrations at startup. The automated suite uses a disposable PGlite instance.

## Before a rollout

1. Compare the target project's migration history and the SQL files in `supabase/migrations`. Use a database backup with a verified restore path. First apply the same changes on an isolated staging copy.
2. Run `npm run db:check` and `npm run db:audit-demo` against the intended target. The former selects zero rows and checks schema availability. The latter prints aggregate counts. A successful schema probe does not verify privileges, functions, triggers or indexes.
3. Apply only missing migrations in numeric order using the approved migration runner or Supabase SQL editor. Check each transaction independently. Older scripts include data reconciliation. Never replay the full set against an existing database.
4. Run `npm run db:check` and check the function signatures, grants, indexes and RLS below. Deploy the corresponding app after the database changes.

| Files | Purpose |
| --- | --- |
| 001–004 | Core relational schema, operations, request identity and integrity |
| 005–009 | WhatsApp lifecycle, priority fields, device ownership and optional measurements |
| 010–015 | Hardware contract, interrupted attempts, active cases and telemetry compatibility |
| 016–017 | Case history, health fields, Supabase Auth links and user/device ownership |
| 018 | SOS replay receipts, case changes with audit entries, serialized receipt handling and temporary status grants |
| 019 | Restricted monitoring history and aggregate integrity query |
| 020 | Recover missing creation history from the original timestamp on cases older than seven days |
| 021 | Encrypted responder browser subscriptions and one aggregate Web Push record per SOS |

## Checks after 018

- Verify `create_sos_event_if_allowed(text,text,integer,text)` takes a transaction lock per trekker. A distinct request can reuse an open case only inside the configured cooldown. Old, unresolved incidents cannot suppress new alerts indefinitely. `sos_receipts` remembers additional request IDs folded into that case so late replays cannot create another case after resolution. A fresh request after closure can create a new incident immediately.
- Verify `change_case(uuid,text,text,text,text)` updates only the expected status. A losing concurrent update returns no rows. Status, timestamps, actor and optional note share a transaction. A failing note rolls back the transition.
- Verify `record_whatsapp_status(text,text,timestamptz,text)` matches a provider reference, locks the event and rejects regressions. A read receipt survives older sent events.
- Verify `passport_grants` stores a SHA-256 digest, expiry and revocation, with one current grant per case. The private passport still requires a valid session. Test link replacement, expiry and revocation with synthetic records.
- Confirm RLS on new tables and no direct reads or function execution for `anon` and `authenticated`. The privileged server client must continue to check roles and ownership. A public API key alone grants no staff access.

## Checks after 019

`sentinel_summary(text)` is a read-only aggregate query reserved for the server. It counts records and checks missing ownership, incomplete cases, delayed data, alert issues and report history. The optional test-device ID stays on the server. The workflow receives check states only. Report IDs are unique and the recent-history index supports the dashboard. Exercise the real role grants on staging, including a rejected anonymous request.

## Checks after 020

Check that imported creation entries use the original SOS timestamp and the label `Imported from original SOS timestamp`. The migration skips cases with any history. It leaves historical status unspecified and never changes the emergency itself. A second run should add no entries. Inspect recent cases with missing history individually.

## Checks after 021

Verify RLS on `responder_push_subscriptions` and `responder_push_reports`. Neither `anon` nor `authenticated` should have table access. Confirm that a service-role schema probe can read both and that the case foreign key is present. Use the [notification guide](NOTIFICATION_SETUP.md) for device enrollment.

## Data handling and recovery

Do not paste snapshots, precise fixes, medical notes, phone numbers or tokens into logs or public issues. Use a retention policy approved for the project before field use. No automatic purge of case records, expired grants or monitoring history is enabled. Review growth of readings, locations, replay receipts and audit records. The responder overview uses bounded queries. Validate coverage and query plans with representative volumes before larger deployments.

If Auth signup succeeds but the profile insert fails, verify the Auth UUID and existing profile ownership through the authorized administration process. Repair the missing link only after identity verification. Login does not silently create a profile.

Stop a rollout on an unexpected diff. Preserve new records, roll the app back to a compatible build, and plan a forward correction or a separately approved recovery. The scripts do not include a destructive down migration.
