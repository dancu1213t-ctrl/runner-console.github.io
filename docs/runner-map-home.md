# Runner shift and map home

Delivery runners use a six-hour continuous window beginning at their first successful online activation each Belize calendar day. Offline breaks, refreshing and different devices do not extend it. The deadline is the earlier of first start + six hours or Belize midnight. New availability and assignments are checked on the server. A minute cron also clears expired availability so push dispatch stops; the claim check rejects immediately at the exact deadline. The browser signs out when expired and no accepted delivery remains. Completion, navigation, handoff, chat and payment checks remain available for accepted deliveries.

Time is kept in a private schema with RLS and no client privileges. The authenticated APIs only read the caller’s status and balances. Existing online runners begin the policy at deployment because the previous system did not record online start times. Subsequent starts are never reset before midnight.

After the face-photo step, Available opens the live dark map. The central badge is today’s completed runner pay including tips, using runner_completed_at in America/Belize. It is independent of an incoming order’s offered pay. Home opens today’s completed runs and outstanding confirmed online/SwiftPay payouts and service fees. Store collections are not claimed as runner earnings. Confirmed payouts are deducted; cashout requests are not treated as confirmed transfers. Fees remain the existing BZ$2.50 per six completed runs. No new payment or commission rule was added.

Google’s existing Maps JavaScript API account/key is reused. Standard Google Maps billing and browser location permissions still apply. No recurring hosting service was added. Rotation requires vector/WebGL support. Heading uses the GPS course when moving or a bearing between accurate positions after sufficient movement; stale fixes and GPS jitter do not create fake direction. Fallback is north-up. Actual movement on a phone still needs a field test.

Run details only display recorded fields. Historical travel duration/distance are not recorded by the existing backend and are not fabricated.

Regression tests: existing Portal checks plus tools/test-runner-welcome.cjs, tools/test-runner-shift-home.cjs and the rollback SQL test in docs/runner-shift-test.sql.
