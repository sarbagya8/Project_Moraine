# Responder alerts

## Web Push

Each authorized responder can enroll a browser from **Responder → Settings → Turn on alerts**. Allow notifications, then choose **Send test to this device**. The test targets only that subscription and creates no SOS. With `DEMO_MODE=true` it stays on the server. On [iPhone and iPad](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), use iOS or iPadOS 16.4 or later. In Safari choose Share → Add to Home Screen and open the installed app before signing in. Other supported browsers can run directly over HTTPS or localhost.

The [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) uses browser push services without a paid messaging account. Existing hosting, database and data plan limits still apply. Keep `ALLOW_BILLABLE_MESSAGES=false` and `WHATSAPP_NOTIFICATIONS_ENABLED=false`. No separate app key, Telegram account or WhatsApp template is needed. Only authorize responders who may see private cases. Never give a tester staff credentials solely to show a notification.

- Migration 021 creates server-only tables for encrypted subscriptions and aggregate results. The server derives separate signing, encryption and device keys from `SESSION_SECRET` and the configured application origin. Changing either requires enrolling browsers again. Enroll each browser separately. One browser profile counts once.
- Sign-out or **Turn off alerts** revokes this browser. Eligibility ends with the current session or earlier browser expiry. Expired entries are excluded from sends and pruned at enrollment. A push service returning 404 or 410 removes that subscription. Enroll again after signing in for the next shift.
- A newly saved SOS from the phone or device starts a background send. Each case can claim one batch. The encrypted payload contains only the message type. A generic notice opens the protected dashboard. The worker does not cache portal pages or data. Previously queued notifications can arrive for up to 90 seconds after sending.
- **Alert delivery** shows the last five cases and the number of browsers whose push services accepted the request. A server interruption can leave a result unconfirmed. No push is retried automatically. Delivery requires connectivity, permission and a functioning push service. Use the dashboard and an independent emergency channel. No push status confirms a human response or rescue.

## Optional WhatsApp messages

[Meta messaging charges](https://business.whatsapp.com/products/platform-pricing) can apply. Both server switches must be explicitly enabled before the application can contact Meta. An older deployment with only `WHATSAPP_NOTIFICATIONS_ENABLED=true` stays off after this update.


MORAINE uses Meta's WhatsApp Cloud API. Only the single server-controlled `WHATSAPP_RECIPIENT_NUMBER` is eligible for the SOS workflow and the separate smoke test. The profile's primary, secondary and guide contacts are reference information. Editing them cannot change delivery. No SMS fallback is configured.

## Configuration

Keep sending off during development. `DEMO_MODE=true` simulates provider calls but still allows database writes. For automated tests use `npm test` and the isolated browser fixture. The public signal walkthrough never calls an emergency endpoint.

For a separately approved integration environment, configure the server's encrypted variables.

| Variable | Purpose |
| --- | --- |
| `ALLOW_BILLABLE_MESSAGES` | Explicit opt-in to potentially billable messaging, disabled by default |
| `WHATSAPP_NOTIFICATIONS_ENABLED` | Explicit provider switch, disabled by default |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID` and `WHATSAPP_ACCESS_TOKEN` | Meta sender and server credentials |
| `WHATSAPP_API_VERSION` | Graph API version supported by the configured Meta application. Verify it before release |
| `WHATSAPP_RECIPIENT_NUMBER` | One consenting recipient in the supported Nepal mobile format |
| `WHATSAPP_TEMPLATE_NAME` and `WHATSAPP_TEMPLATE_LANGUAGE` | Exact approved template and locale. Verify the account's template before enabling |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` and `META_APP_SECRET` | Separate subscription verification token and signature secret |
| `WHATSAPP_TIMEOUT_MS` and `NOTIFICATION_RETRY_COOLDOWN_SECONDS` | Request deadline and manual retry delay |
| `NEXT_PUBLIC_APP_URL` | Canonical origin for the private passport link |

The compatibility template `argus_sos_alert` has five text fields in order. They carry the trekker name, trekker ID, operational priority, map link or unavailable value, and private passport URL. Its dashboard button is fixed. A differently named template uses a separate 16-field contract in `src/lib/whatsapp-protocol.ts`. Confirm approval, parameter count, message language, privacy and consent with the provider. The template can disclose a location to the configured recipient. A link to the private passport still requires authorization.

## Receipts

Register the HTTPS callback `/api/webhooks/whatsapp` and subscribe to messaging status events. GET verifies the subscription token. POST verifies the raw body signature using the app secret before applying receipts to a matching message ID. Migration 018 serializes lifecycle updates and prevents an older sent event from overwriting delivery or read evidence.

| Status | Evidence |
| --- | --- |
| Pending or queued | Work or an audit entry exists. The provider outcome may be unknown |
| Not configured | A usable recipient or integration is missing |
| Simulated | Demo only, no external delivery |
| Accepted | Meta returned a message ID |
| Sent, delivered, read | Signed status events for that message |
| Failed | Rejected request, transport failure or provider failure receipt. A timeout leaves the remote outcome uncertain |

A successful HTTP request, a case acknowledgment and a rescue dispatch are separate events. A signed read receipt does not prove anyone is responding.

## Reconciliation

Check the case and alert history before retrying. The retry endpoint requires an authorized responder and an open case. It checks the latest attempt, enforces the cooldown and claims the expected database state before sending. There is no automatic resend of an ambiguous outcome. For a timeout or interrupted queued attempt, first reconcile the provider history to avoid duplicate messages. Check the callback configuration, sender, template and credentials without copying secrets or private snapshots into logs.

The separate `hello_world` test can send a real message to the configured recipient. It is not a full SOS test. **Obtain explicit authorization before any external test.** No live delivery or webhook subscription was verified in this review.
