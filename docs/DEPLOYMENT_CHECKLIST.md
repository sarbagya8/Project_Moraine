# MORAINE release checklist

Use this checklist with an approved staging environment first. Each unchecked item is an operator verification step.

## Configuration and storage

- [ ] Confirm the repository, target environment and change owner. Back up the database and verify restoration independently.
- [ ] Review [migration order and permissions](DATABASE_MIGRATIONS.md). Apply only missing files through 021. Check all five new tables, execute permissions, RLS, indexes, statement timeouts and case lifecycle triggers.
- [ ] Run `npm run db:check` and `npm run db:audit-demo` on the intended environment. Review linked profiles and devices. Keep seed, reset and live-route scripts out of production automation.
- [ ] Set the exact public HTTPS origin, Supabase URL and public key. Configure confirmation and password recovery redirects, including `/user/login` and `/user/reset-password`. Verify a real password reset on a dedicated test account.
- [ ] Store service-role, session, responder, admin, device, provider and monitoring credentials in the server's secret store. Hash the responder password with `npm run auth:hash-password`. Review session lifetime, access revocation and staff credential rotation. One configured staff login provides limited individual accountability.
- [ ] Configure durable shared rate limits at the hosting edge for a multi-instance deployment. Application limits are process-local. Check proxies supply trustworthy client addresses.
- [ ] Review data minimization, consent, retention, log redaction and cleanup of local BLE storage on shared phones. Restrict operational access to approved staff. Verify that no secrets, demo profiles or private screenshots are bundled as public assets.

## Build and staging validation

- [ ] Install from lockfile using Node 24 and `npm ci`. Run `npm run verify`, `npm run build:qa` and `npm run test:browser`. Build production with the target's public variables. Do not publish the QA build.
- [ ] Check permitted and forbidden routes, legacy redirects, disabled accounts, session expiry and logout. Test a private passport, expired and revoked status links, and an unrelated account.
- [ ] Perform the [physical device and phone tests](HARDWARE_TESTING.md). Exercise network loss, stale signals, missing GPS, BLE reconnection, queue isolation and device reassignment with synthetic data.
- [ ] Test concurrent SOS and case status requests from separate database connections in staging. Inspect the event count, status history, attempt count, rejected stale updates and rollback behavior.
- [ ] Check map tile policies, attribution, capacity, privacy, keyboard use, fullscreen, touch and list fallback. Use an appropriate hosted or self-operated tile service before sustained traffic. Check the optional `OVERPASS_API_URL` for nearby-care searches. Mapped facilities are unverified.
- [ ] Review [the notification guide](NOTIFICATION_SETUP.md). Test Web Push on an authorized responder device and verify revocation. Keep both paid messaging switches off for the free pilot. Reconcile pending or uncertain attempts manually.
- [ ] Check reduced motion, assistive technology, actual browser zoom, a small phone in bright light, a slow mobile connection and alternate browsers. Verify that the web SOS stays reachable.

## Release and monitoring

- [ ] Obtain approval for the release. Set `DEMO_MODE=false` on the real deployment, retain the intended notification switch and use the standard Next.js production build.
- [ ] Check homepage, login pages, health, authenticated navigation and visible service limitations. Do not generate a production alert as a routine release check.
- [ ] Configure [Sentinel](MONITORING_SETUP.md) independently. Check workflow summaries, an authorized manual run, encrypted secrets, issue access and optional email notifications. Validate failure and recovery in a private test environment.
- [ ] Record the previous compatible app build, operational owner, rollback process and escalation channel. If behavior is uncertain, stop the rollout, preserve database evidence and restore the compatible application before any approved data recovery.
