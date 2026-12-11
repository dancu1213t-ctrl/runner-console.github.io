# Offer reliability release — 11 December 2026

## Implemented

- Store totals hydrate independently of the order list, with bounded requests, in-memory caching and duplicate-read suppression. A late response from a previous account is discarded. Overlapping refreshes update the latest row, rather than an obsolete object.
- Accepting a delivery through the map now runs the same precise-GPS preparation as accepting it from the list.
- Before accepting, the client rechecks availability and displayed payment/pay details. Driver offers recheck the ride and fare. Changed details require review. The existing server remains authoritative for assignment, payment and role permissions.
- Save actions have bounded requests and mutually exclusive controls. They never automatically retry a write after a timeout. Status reads are refreshed after a save or failure; users are directed to Active rides/runs when the outcome is uncertain.
- Offline requests cannot submit through the offer controls. Offline guidance appears inside the open offer and reconnection refreshes requests without reloading the page.
- Delivery handoff guidance distinguishes already-paid orders, cash collection including delivery, pending online payment and SwiftPay QR handoff.
- Drivers see distinct time-to-pickup and passenger-trip estimates. Pickup estimates require fresh actual driver GPS. No driver position is invented when GPS is missing or stale.
- The existing manual update notice announces the new release. An active request is never automatically reloaded.

## Automated checks

Run the commands in `.github/workflows/ui-checks.yml`. Coverage includes changed/stale fares, offline submissions, duplicate actions, GPS denial, timeout recovery without repeated writes, account isolation, cache reuse, nonblocking hydration, zero/unknown totals, separate tips, payment badges and driver commission calculations.

Browser checks use clearly labeled isolated demo orders. They verify map rendering, both action controls, optional fare details, collection instructions and layouts at desktop and narrow viewports. At the tested narrow 480 × 844 CSS-pixel viewport, the default delivery and driver docks each fit without an internal scroll. Smaller screens, enlarged accessibility text and expanded details can require scrolling; action controls remain reachable.

## Two-phone acceptance test still required

Use two authorized accounts/devices and a business-approved test request. These steps are manual because this release does not send, accept, cancel or pay real customer orders during testing.

1. On the customer phone, submit the agreed test delivery. On the runner phone, verify the actual notification, map, customer, delivery earnings, store total and payment state.
2. Decline one agreed test offer. Confirm the server state and the customer/administrator behavior. Driver Decline retains the existing cancellation semantics; it is not a new redispatch policy.
3. Accept another agreed delivery. First deny location and confirm acceptance is blocked; then enable precise location and verify the accepted run is assigned once.
4. Reload the runner phone. Check the active run, pickup sequence and navigation. Complete each pickup in order.
5. Temporarily disconnect the runner phone. Check the offline notice and blocked submission. Reconnect and verify the saved request state before retrying an uncertain action.
6. Complete the approved payment/handoff flow. Check customer tracking, admin records and the recorded runner earnings. Do not treat a payment-method label as proof of payment.
7. Repeat an agreed ride test with a driver account: compare time to pickup with the passenger-trip estimate, verify earnings/commission, and check arrived, start, payment and completion transitions.
8. Background or lock the receiving phone and verify real system notifications. Check on each supported OS/browser installation. This release does not claim background GPS or guaranteed notification delivery when the OS terminates the browser/app.

Passing code and demo checks establishes a stronger release baseline. Production reliability, safety/support procedures, background behavior, payment-provider behavior and performance under real usage still require the device tests and ongoing operational checks.
