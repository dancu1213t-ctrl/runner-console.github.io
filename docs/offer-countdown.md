# Persistent 45-second runner offers

A countdown begins only when an online, eligible runner opens a real available offer. The server stores one pending offer per runner. Rendering, navigation refreshes and another device do not restart the 45 seconds. Sliding fully is the only offer-accept action in the UI; tapping the end of the range is still rejected by the existing gesture checks. The offer dialog hides close/decline buttons and prevents Back/Escape dismissal while pending.

A server cron resolves elapsed presented offers every second. Timed-out offers insert one runner_run_declines record, the existing decline-history record and an audit event. This feeds the profile’s existing acceptance/rejection totals. Existing decline repricing and immutable quoted-route guards remain in force. Accepted, cancelled, taken-by-another-runner and shift-expired offers do not receive a timeout penalty. Claim checks validate both the six-hour shift and the server offer deadline.

The shrinking bar is visual feedback only: it never accepts automatically. If connectivity drops, acceptance stays locked until the server state is confirmed. Closing/reloading the app does not erase a presented offer or deadline. Offers never shown are not counted as declined.

The map footer now shows the signed-in runner’s real display name, review average and review count, or No ratings yet. Existing day earnings, shift countdown, navigation, payment and completion flows remain.

Tests: tools/test-runner-offer-timer.cjs, existing Portal checks and the rollback SQL test in docs/offer-countdown-test.sql.
