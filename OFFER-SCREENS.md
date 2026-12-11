# Runner and driver offers

## Compact runner update — 11 December 2026

The runner screen now shows only run pay, pickup/shopping type, Paid/Unpaid beside that type, route time/distance, customer, order and store total. A supplied delivery note appears as plain text after the total. Stop lists, route dropdowns, repeated order descriptions, GPS diagnostics and collection explanations are hidden in both the offer and accepted-run views. GPS checks, route calculation, pickup progression and payment processing remain operational.

Incoming runs use a native slide-to-accept control. A pointer must start on the left and move to the end; tapping the end or releasing an incomplete slide does not accept. Keyboard users can move the slider to its end. Existing availability, GPS and changed-payment checks still run before submission.

While a visible offer waits, the slider gently bounces every 1.75 seconds with an original two-pair synthesized chime. A short two-pulse vibration accompanies it where the browser supports vibration; muting, hiding or closing the offer cancels vibration. Muting persists in the existing per-account sound preference. A speaker control unlocks audio when the browser requires a gesture. Motion respects reduced-motion preferences; alerts stop during a submission, while hidden/offline, when accepted, or when the offer closes. The older runner alarm and duplicate inbox beep do not play over this offer alert. Driver alerts are unchanged.

Run `node tools/test-run-offer-ui.cjs` for slide, one-submit, bounce/chime, mute and lifecycle checks. The sections below describe the earlier map-and-earnings release; the compact runner layout above supersedes its runner presentation details.

The black and orange offer screens use the existing Google Maps route and existing server actions. Desktop presents the route beside the offer; phones present the route above a compact dock. Key offer information and decision buttons are visible together at ordinary phone sizes. Long item descriptions show two lines; expand route details to read the complete instructions. Extra detail panels can scroll, including on short screens and with larger accessibility text.

## Delivery runners

- **Run only** is runner pay minus the separately displayed SwiftShop tip. Total earnings remain visible when a tip exists.
- Customer name, item description, store total and Paid/Unpaid badge use actual order data. Paid means `orders.is_paid` is true; payment method alone never marks an order paid.
- `swift_runner_offer_totals(text[])` calculates store totals from saved item prices and quantities, excluding delivery and tips. For manually dispatched orders without a customer snapshot it subtracts the saved runner pay from the full customer total. Unknown amounts display **Not provided**, never a guessed zero.
- The read-only function permits active administrators, assigned runners and eligible runners reviewing an unassigned request in their service zone. Anonymous users and other roles cannot retrieve totals. It does not update orders or trigger notifications.
- Apply both `20261211*_runner_offer_*` migrations when restoring a new backend. They are installed in the existing SwiftShop project.

## Ride drivers

- Earnings calculations still use existing ride pricing and daily commission rules. The main offer shows estimated driver earnings, passenger name, pickup, destination and the actual passenger-route estimate.
- Fare and commission details remain available under **Map & fare details**. Route estimates are not estimates of the driver's distance from pickup. No ratings, verification badges or driver proximity are invented.
- Accept and Decline call the existing priced ride action controller. Decline retains the existing cancellation confirmation and server behavior; this release does not change matching or cancellation policy.

## Verification

Run `node --experimental-vm-modules tools/check-ui.cjs`, `node tools/test-release-health.cjs` and `node tools/test-offer-amounts.cjs`.

`delivery-navigation-preview.html` and `driver-offer-preview.html` are explicitly labeled isolated demos. Their Accept/Decline actions do not modify real orders. Both use real Google Maps routes; only the delivery demo simulates GPS. Do not represent those demo orders as real requests.

Browser checks covered desktop and narrow viewports, visible primary actions, expanded details and isolated accept/decline flows. Actual dispatch and ride transitions remain the existing server contracts; no real customer request was accepted, declined or cancelled during testing.
