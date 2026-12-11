# Runner and driver offers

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
