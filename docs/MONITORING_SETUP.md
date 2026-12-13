# MORAINE Sentinel

The workflow runs on GitHub Actions after it reaches `main` in `sarbagya8/Project_Moraine`. The computer can then be off. The target is [Project Moraine](https://project-moraine.vercel.app). The public site, application routes and database migrations need to be in place before the first run.

The notification check reads active enrollment and the five most recent Web Push reports on the server. The monitor receives only a status. A missed or incomplete batch in the last 72 hours produces a warning even after a new browser enrolls. With no recent misses, zero enrolled devices leaves the check unverified. **System health** shows the current browser count and links to **Alert delivery** for enrollment and testing. Demo mode stays unverified. Optional WhatsApp checks run only when both switches are enabled.

On production Vercel deployments, a missing or loopback public origin falls back to the platform's `VERCEL_PROJECT_PRODUCTION_URL`. Manual checks use the same fallback for a loopback target. Set the correct HTTPS origin explicitly. If the resolved application origin changes, enroll responder browsers again because the push keys are scoped to the origin.

## Setup

1. Enable Actions and Issues. Deploy the matching app with `NEXT_PUBLIC_APP_URL=https://project-moraine.vercel.app`. The workflow requests a [short-lived GitHub identity](https://docs.github.com/en/actions/reference/security/oidc). The app verifies the signature, issuer, audience, repository ID and name, main branch, workflow path and scheduled or manual event. The token can read aggregate check states and write monitoring history. No database key, session signing secret or administrator credential belongs in Actions.
2. For another target, set `MONITOR_BASE_URL` in the Actions secrets and server configuration. Use the exact HTTPS origin without paths or redirects. Set an independent random `MONITOR_TOKEN` of at least 32 characters on both sides. The local runner accepts a loopback URL and needs that token for the restricted endpoints.
3. For sign-in verification, create a dedicated, confirmed test trekker with no operational information. Set `MONITOR_EMAIL` and `MONITOR_PASSWORD` in Actions secrets. Set them on the application server to check sign-in on manual dashboard runs too. Missing credentials produce an unconfigured result and other checks continue. Never reuse a staff account or IMIDR credentials.
4. Optionally set `MONITOR_TEST_DEVICE` on the server to an existing isolated test device. A missing, inactive or stale configured device produces a warning. Sentinel never generates readings.
5. Use **Actions → MORAINE Sentinel → Run workflow**. Check the summary and **Responder → System health**. The access indicator confirms the server accepts a monitoring identity. Only the workflow logs establish that a run took place.

## Timing and reports

The workflow wakes daily at 03:17 UTC. The script counts complete UTC days since the Unix epoch with a 03:17 offset. Every third slot runs a full check, including across leap days and month ends. Other slots check the homepage and call `/api/health?deep=true` to verify database access and the firmware column. Set the repository variable `MONITOR_DAILY=false` to skip these lighter checks. The displayed next target assumes the workflow is enabled. Manual runs leave the schedule unchanged.

A workflow concurrency group serializes runs. Each scheduled slot has a stable ID. The runner checks history before starting, and a primary key prevents a second stored report. A dashboard run uses a separate 30-second ID and a rate limit. If storage is unavailable, more than one request may perform read checks. A missed trigger is not backfilled.

The full check inspects rendered public content, both sign-in pages, the manifest, three image resources, the API, database integrity, notification configuration, history and authentication. It signs in through the normal trekker route, requests an authorization-only response for that account, then verifies that logout clears the session cookie. A login can update ordinary Auth sign-in metadata. The monitor never edits profiles or operational records.

The server reads aggregate data. Actions receives status values and timing, without private rows, exact coordinates, recipient numbers or readings. Only the restricted history endpoint accepts a report. The dashboard shows the last full review, last healthy review, response durations, recent reports and failures. **Run check now** initiates the server-side checks. A local CLI run is available with `npm run sentinel` when the variables are present in the process environment.

| Result | Meaning |
| --- | --- |
| Healthy | Configured probes succeeded |
| Warning | A partial concern or missing configuration needs review |
| Failed | A required check failed |
| Unconfigured | A credential or integration is absent |
| Unverified | A check was skipped or provider evidence is unavailable |

A configured messaging integration only confirms configuration. Sentinel never sends a test message, generates an SOS, changes a case, updates a device, migrates a database or writes analytics events.

## Failure and recovery

A failed review or unavailable history storage causes a failing Actions run. A separate step opens a GitHub issue for that check type, reuses the open incident and comments on recovery before closing it after a healthy result. Issues contain a workflow link only. Dashboard-only runs do not create GitHub issues. For optional email, use [GitHub notification settings](https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications) for Issues and Actions. Verify delivery with a staged outage and recovery in a private test repository.

If Actions itself is disabled, neither the job nor its issue reporter can run. Check the Actions run log periodically and review [GitHub's schedule limitations](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Scheduled work can be delayed or skipped. The checks do useful database work but cannot guarantee a free-tier project stays active. Review [Supabase free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing). [Database cron](https://supabase.com/docs/guides/cron) would share the monitored database's outage, so the main schedule is external.

Set the repository variable `MORAINE_SENTINEL_ENABLED=false` to stop the scheduled workflow. To revoke external access, rotate any static token and disable the workflow identity on the server. Automatic history deletion is disabled.
