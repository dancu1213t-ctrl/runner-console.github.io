# Runner map experience

The Runner interface keeps one Google map instance across offline, available, incoming and active delivery views. SwiftRide retains its existing interface. Authentication, assignment locks, route provider, scanner, availability preferences and settlement calculations remain in place. There is no new photo requirement or six-hour limit.

Incoming offers use the server-owned deadline. New offers last 30 seconds; existing deadlines retain their original expiry. An explicit Accept button submits once, checks fresh assignment/payment/pay fields, and calls the existing atomic claim RPC. Timeout never accepts. Network uncertainty locks acceptance until revalidation and never retries a write automatically.

Pickup arrival, waiting, item checks, customer arrival and payment review are Runner checkpoints stored per account/order/server status/stop. The existing collected-stop and delivery RPCs remain authoritative; local checkpoints alone never move an order or take payment. Each pickup requires an item check. The normal SwiftPay scanner remains responsible for SwiftPay confirmation. Confirmed completion displays recorded earnings.

Store avatars come from an unambiguous catalogue identity or a precise unique saved pin. Unknown stops retain numbered markers. Only the current pickup glows. Absolute compass requires supported hardware and, on iOS, permission from a user gesture. Travelling GPS course takes precedence. Manual map gestures suspend following until recentering.

## Validation

Portal checks include script parsing, release health, real/missing amount presentation, GPS-denied acceptance, duplicate mutation suppression, changed/stale offers, 30-second expiry, reconnect deadline preservation, withdrawal, saved sessions, map home, collapsed action protection, earnings, map studio/store pins, SwiftRide regression coverage and the complete simulated multi-pickup/SwiftPay handoff flow. Tests use isolated fixtures and do not create customer orders or payments.

## Remaining device checks and sound limitation

Physical iPhone/Android compass, background delivery, safe areas, battery use and frame timing still require connected devices. Web push notifications use OS-controlled background sound. This web repository contains no native Runner notification-channel project. The original Sound alert was generated, but its file transfer failed; it has not been installed. The existing foreground cue is retained with a single two-second loop, cancellation and supported vibration. No proprietary notification sound is copied.
