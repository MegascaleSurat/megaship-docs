<!-- # MegaShip × ShipDelight — Complete Developer Integration Spec

Everything a developer needs to integrate ShipDelight with MegaShip: endpoints, payloads, responses, latency/timeouts, rate limits, idempotency, webhooks, and error handling.

---

## 1. Base URL & Authentication

- **Base URL:** `https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight`
- **Protocol:** HTTPS only (`Cache-Control: no-store` on all responses)
- **Headers (required on every request):**
  ```http
  Authorization: Bearer sd_<24-hex-chars>.<43-char-secret>
  Content-Type: application/json
  ```
- **IP Allowlisting:** Optional per-merchant / global IPv4/IPv6 & IPv4 CIDR whitelist (when enabled, non-whitelisted IPs receive `403 INVALID_IP`).

---

## 2. Latency, Timeouts & Rate Limits

### Rate Limits (Fixed 60s Window, `draft-7` `RateLimit-*` Headers)

| Scope                              | Limit                     | Error on Exceed                    |
| ---------------------------------- | ------------------------- | ---------------------------------- |
| **Per API Token (`credentialId`)** | **90 requests / minute**  | `429` (`SHIPDELIGHT_RATE_LIMITED`) |
| **Per Source IP**                  | **300 requests / minute** | `429` (`SHIPDELIGHT_RATE_LIMITED`) |

### Expected Latency & Recommended HTTP Client Timeouts

| Endpoint                        | Typical Latency         | Recommended Client Timeout | Notes                                                                |
| ------------------------------- | ----------------------- | -------------------------- | -------------------------------------------------------------------- |
| `POST /shipments/book`          | **1.0s – 4.0s**         | **>= 50s**                 | Executes courier booking inline (internal courier SLA: `45,000 ms`). |
| `POST /returns/book`            | **1.0s – 5.0s**         | **>= 50s**                 | Executes return case + reverse courier booking inline.               |
| `POST /bookings/:id/cancel`     | **0.5s – 3.0s**         | **>= 20s**                 | Executes courier cancellation + wallet refund inline.                |
| `POST /shipments/book-bulk`     | **1s – 3s × N orders**  | **>= 120s**                | Max **50 orders** per call; processes sequentially per batch.        |
| `POST /bookings/cancel-bulk`    | **0.5s – 2s × N items** | **>= 90s**                 | Max **50 bookings** per call.                                        |
| `POST /shipments/debug-routing` | **0.3s – 1.5s**         | **>= 15s**                 | Dry-run rate & priority check; no DB write or wallet charge.         |
| `GET /bookings/:id`             | **40ms – 150ms**        | **>= 10s**                 | Reads MongoDB + reconciles pending bookings.                         |
| `GET /bookings/:id/tracking`    | **40ms – 150ms**        | **>= 10s**                 | Reads saved scans from MongoDB (zero courier API load).              |

---

## 3. Idempotency, Retries & Status Lifecycle

- **Idempotent Replay (`200 OK`):** Re-sending the exact same `externalReference` and identical JSON payload returns the existing booking without creating a duplicate shipment.
- **Conflict (`409 BOOKING_REFERENCE_CONFLICT`):** Re-using an `externalReference` (or `shopifyOrderId` for an active/booked forward order) with _different_ details returns `409`—**except** when the existing booking is in `needs_review` with a retryable issue (`BOOKING_FAILED`, `NO_ELIGIBLE_FORWARD_COURIER`, `INSUFFICIENT_WALLET_BALANCE`, etc.) and has no AWB yet.
- **Auto-Retry on `422 needs_review`:** Fix the invalid field (e.g. customer phone or address) and re-POST to `POST /shipments/book` (or `/returns/book`)—MegaShip re-queues and books it immediately.
- **Timeout Fallback (`202 Accepted`):** Only if a courier takes longer than `45s`, MegaShip returns `202` (`queued` / `courier_check_pending`). Poll `GET /bookings/:bookingId` every **3–5s** (max ~2 min) until `booked` or `needs_review`.

### Status Enums

- **`mappedBookingStatus`:** `BOOKING_IN_PROGRESS` · `BOOKED` · `BOOKING_FAILED_REVIEW` · `CANCELLATION_PENDING` · `CANCELLATION_NEEDS_REVIEW` · `CANCELLED`
- **`mappedShipmentStatus`:** `MANIFESTED` · `PICKUP_SCHEDULED` · `PICKED_UP` · `IN_TRANSIT` · `OUT_FOR_DELIVERY` · `DELIVERED` · `NDR` · `RTO_INITIATED` · `RTO_IN_TRANSIT` · `RTO_DELIVERED` · `CANCELLED` · `LOST`

---

## 4. Endpoints Reference

### 4.1 Book Forward Shipment — `POST /shipments/book`

Creates the `ShopifyOrder` in MegaShip (if not synced), selects courier via merchant priority rules, deducts wallet, and returns the AWB inline.

- **Success (`201 Created` / `200 OK`):** `bookingStatus: "booked"`, `awb`, `courier`, `trackingUrl`, `financeStatus: "posted"`, `labelUrl: null`.
- **Courier Rejection (`422`):** `bookingStatus: "needs_review"`, `issue`, `issueMessage` (sanitized courier reason).

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/book" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "SD-ORDER-10042",
    "shopifyOrderId": "gid://shopify/Order/1234567890",
    "orderNumber": "#10042",
    "orderDate": "2026-12-28T10:30:00Z",
    "totalPrice": 2498,
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "parcel": { "weight": 1.2, "length": 25, "breadth": 20, "height": 12 },
    "paymentMode": "prepaid",
    "codAmount": 0,
    "customer": { "name": "Pavan Kumar", "phone": "9712654875", "email": "customer@gmail.com" },
    "deliveryAddress": {
      "name": "Pavan Kumar",
      "phone": "9712654875",
      "address1": "42 HSR Layout Sector 2",
      "address2": "Near Agara Lake",
      "city": "Bengaluru",
      "state": "Karnataka",
      "pincode": "560105"
    },
    "items": [
      { "lineItemId": "gid://shopify/LineItem/111222333444", "title": "Cotton T-Shirt (M)", "sku": "TSHIRT-M", "hsn": "6109", "quantity": 1, "price": 1499 },
      { "lineItemId": "gid://shopify/LineItem/111222333445", "title": "Cap (Black)", "sku": "CAP-BLK", "hsn": "6505", "quantity": 2, "price": 499.5 }
    ]
  }'
```

---

### 4.2 Bulk Book Forward Shipments — `POST /shipments/book-bulk`

Accepts `{ "orders": [...] }` (1–50 items, same schema as `/shipments/book`). Returns `200 OK` with `{ total, bookedCount, failedCount, pendingCount, results }`.

---

### 4.3 Debug Routing (Dry-Run) — `POST /shipments/debug-routing`

Evaluates warehouse mapping, merchant priority rank (`1, 2, 3...`), Velocity vs. Legacy routing, Velocity account label, and live rates **without** creating a shipment or deducting wallet.

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/debug-routing" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "paymentMode": "prepaid",
    "totalPrice": 2498,
    "parcel": { "weight": 1, "length": 12, "breadth": 12, "height": 12 },
    "deliveryAddress": { "pincode": "560105" }
  }'
```

---

### 4.4 Book Reverse Pickup (Refund or Exchange) — `POST /returns/book`

Requires the `shopifyOrderId` to exist in MegaShip with matching `items[].lineItemId`.

- `resolution`: `"refund"` or `"exchange"`
- `qcRequired`: `true` | `false`
- `items[].image`: optional `http://` or `https://` image URL per SKU for Doorstep QC.

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/returns/book" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "SD-RET-10042",
    "shopifyOrderId": "gid://shopify/Order/1234567890",
    "shopifyReturnId": "gid://shopify/Return/987654321",
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "qcRequired": true,
    "resolution": "exchange",
    "parcel": { "weight": 0.5, "length": 15, "breadth": 10, "height": 8 },
    "pickupAddress": {
      "name": "Pavan Kumar",
      "phone": "9712654875",
      "address1": "42 HSR Layout Sector 2",
      "city": "Bengaluru",
      "state": "Karnataka",
      "pincode": "560105"
    },
    "items": [
      { "lineItemId": "gid://shopify/LineItem/111222333444", "quantity": 1, "reason": "Need size L", "image": "https://example.com/tshirt.jpg" }
    ]
  }'
```

---

### 4.5 Book Exchange Replacement Forward Order — `POST /shipments/book`

Call `POST /shipments/book` with:

- `"exchangeReturnReference"`: exact `externalReference` from Step 4.4 (`"SD-RET-10042"`).
- `"shopifyOrderId"`: **must be a different order ID** from the original order (`409 INVALID_EXCHANGE_LINK` otherwise).

---

### 4.6 Get Booking Status — `GET /bookings/:bookingId`

Returns current `bookingStatus`, `mappedBookingStatus`, `courier`, `awb`, `trackingUrl`, `mappedShipmentStatus`, `financeStatus`, `issue`, `issueMessage`.

### 4.7 Get Tracking Scans — `GET /bookings/:bookingId/tracking?cursor=<nextCursor>`

Returns `25` scan events per page sorted newest-first (`events: [{ eventAt, status, mappedStatus, location }]`, `nextCursor`).

### 4.8 Cancel Booking — `POST /bookings/:bookingId/cancel`

Body: `{ "reason": "Customer requested cancellation" }` (non-empty string, max 500 chars).

- Returns `200` (`bookingStatus: "cancelled"`, `cancellationStatus: "confirmed"`, `financeStatus: "refunded"`), or `422` (`cancellationStatus: "rejected"`). Re-calling after `"rejected"` retries the cancellation.

### 4.9 Bulk Cancel Bookings — `POST /bookings/cancel-bulk`

Body: `{ "reason": "...", "bookingIds": ["..."] }` or `{ "bookings": [{ "bookingId": "...", "reason": "..." }] }` (1–50 items). Returns `{ total, cancelledCount, failedCount, pendingCount, results }`.

---

## 5. Outbound Tracking Webhook (`tracking.updated`)

- **Trigger:** Background dispatcher runs every **2 minutes** (`SHIPDELIGHT_WEBHOOK_INTERVAL_MS=120000`) for active bookings and pushes `POST` to your `webhookUrl` **only when `mappedShipmentStatus` or `eventAt` changes** (stops after `DELIVERED`, `CANCELLED`, or `RTO_DELIVERED`).
- **Headers:**
  - `Content-Type: application/json`
  - `X-Megaship-Event: tracking.updated` (`tracking.test` for test pings)
  - `X-Megaship-Signature: sha256=<HMAC_SHA256_HEX>`
- **Signature Verification (Node.js):**
  ```js
  import crypto from "node:crypto";
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex");
  const isValid = crypto.timingSafeEqual(
    Buffer.from(signatureHeader),
    Buffer.from(expected),
  );
  ```

---

## 6. Validation Rules & Error Codes

- **`shopifyOrderId`:** Numeric string or `gid://shopify/Order/<digits>`.
- **`warehouseId`:** 24-char MongoDB ObjectId of an active warehouse.
- **`phone`:** Valid 10-digit Indian mobile number (avoid dummy numbers like `9876543210` / `9999999999`).
- **`pincode`:** 6-digit Indian pincode.
- **`paymentMode` / `codAmount`:** `0` for `prepaid`, `> 0` (matching `totalPrice`) for `cod`.
- **`parcel`:** `weight` (kg), `length`/`breadth`/`height` (cm), all `> 0`.

| HTTP  | Code                                                   | Meaning                                                                   |
| ----- | ------------------------------------------------------ | ------------------------------------------------------------------------- |
| `400` | `INVALID_BOOKING_REQUEST`                              | Invalid/missing field or unknown key.                                     |
| `401` | `INVALID_CONNECTOR_CREDENTIAL`                         | Missing, invalid, or revoked `Bearer sd_...` token.                       |
| `403` | `SHIPDELIGHT_ACCESS_DENIED` / `INVALID_IP`             | Connector disabled or IP not whitelisted.                                 |
| `404` | `ORDER_OR_WAREHOUSE_NOT_FOUND` / `BOOKING_NOT_FOUND`   | Missing/cancelled order, inactive warehouse, or invalid bookingId.        |
| `409` | `BOOKING_REFERENCE_CONFLICT` / `INVALID_EXCHANGE_LINK` | Duplicate reference/order with changed details, or invalid exchange link. |
| `422` | `BOOKING_FAILED` / `COURIER_REJECTED_CANCELLATION`     | Courier rejected booking/cancellation (see `issueMessage`).               |
| `429` | `SHIPDELIGHT_RATE_LIMITED`                             | Rate limit exceeded (90/min per token, 300/min per IP).                   |

---

## 7. Request & Response Variable Reference

### Key Request Variables (What to Send & Why)

| Variable                  | Direction | Required      | What It Does                                                                                                     |
| ------------------------- | --------- | ------------- | ---------------------------------------------------------------------------------------------------------------- |
| `externalReference`       | Both      | Yes           | Your unique ShipDelight booking/return ID (used for idempotency & exchange linking).                             |
| `shopifyOrderId`          | Both      | Yes           | Shopify Order ID (`"1234567890"` or `"gid://shopify/Order/1234567890"`).                                         |
| `orderNumber`             | Forward   | No            | Sets MegaShip's visible order number (e.g. `"#10042"`); defaults to `SD-<shopifyOrderId>`.                       |
| `warehouseId`             | Both      | Yes           | 24-char MegaShip warehouse ID (provided by MegaShip during onboarding).                                          |
| `parcel`                  | Both      | Yes           | `{ weight (kg), length (cm), breadth (cm), height (cm) }` — all numbers `> 0`.                                   |
| `paymentMode`             | Forward   | Yes           | `"prepaid"` or `"cod"`.                                                                                          |
| `codAmount`               | Forward   | Yes           | `0` for `"prepaid"`; `> 0` (must match `totalPrice`) for `"cod"`.                                                |
| `customer`                | Forward   | Conditional   | `{ name, phone, email }` — required if the order is not already synced in MegaShip.                              |
| `deliveryAddress`         | Forward   | Conditional   | `{ name, phone, address1, address2, city, state, pincode }`.                                                     |
| `pickupAddress`           | Reverse   | Yes           | Customer doorstep pickup address `{ name, phone, address1, address2, city, state, pincode }`.                    |
| `items[]`                 | Both      | Reverse: Yes  | Forward: `{ lineItemId, title, sku, hsn, quantity, price }`. Reverse: `{ lineItemId, quantity, reason, image }`. |
| `qcRequired`              | Reverse   | Yes           | `true` to enable rider Doorstep Quality Check; `false` for standard pickup.                                      |
| `resolution`              | Reverse   | Yes           | `"refund"` or `"exchange"`.                                                                                      |
| `exchangeReturnReference` | Forward   | Exchange only | Exact `externalReference` of the earlier `"exchange"` reverse booking.                                           |
| `shopifyReturnId`         | Reverse   | No            | Optional Shopify Return ID (`gid://shopify/Return/...`).                                                         |

### Key Response Variables (What MegaShip Returns)

| Variable                                  | Type           | Meaning                                                                                             |
| ----------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| `bookingId`                               | string         | MegaShip's unique booking ID (use for `GET /bookings/:id`, `/tracking`, and `/cancel`).             |
| `bookingStatus`                           | string         | `"booked"`, `"needs_review"`, `"cancelled"`, `"queued"`, `"courier_check_pending"`, etc.            |
| `mappedBookingStatus`                     | string         | Normalized status: `BOOKED`, `BOOKING_FAILED_REVIEW`, `BOOKING_IN_PROGRESS`, `CANCELLED`, etc.      |
| `courier`                                 | object \| null | `{ code, name }` of the assigned courier partner (e.g. `{ code: "shadowfax", name: "Shadowfax" }`). |
| `awb`                                     | string \| null | Assigned courier tracking number / AWB.                                                             |
| `trackingUrl`                             | string \| null | Public MegaShip tracking page URL.                                                                  |
| `labelUrl`                                | null           | Always `null` (not exposed via API).                                                                |
| `shipmentStatus` / `mappedShipmentStatus` | string \| null | Current shipment status (`PICKUP_SCHEDULED`, `IN_TRANSIT`, `DELIVERED`, etc.).                      |
| `financeStatus`                           | string \| null | Wallet state: `"posted"`, `"refunded"`, or `"not_required"`.                                        |
| `cancellationStatus`                      | string \| null | `"confirmed"`, `"rejected"`, `"pending"`, or `null`.                                                |
| `issue` / `issueMessage`                  | string \| null | Machine error code + human-readable courier/validation reason when failed.                          |

---

## 8. Multi-Language Code Examples (cURL · JavaScript · Python)

### Option 1: cURL

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/book" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "SD-ORDER-10042",
    "shopifyOrderId": "gid://shopify/Order/1234567890",
    "orderNumber": "#10042",
    "totalPrice": 1499,
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "parcel": { "weight": 1, "length": 12, "breadth": 12, "height": 12 },
    "paymentMode": "prepaid",
    "codAmount": 0,
    "customer": { "name": "Pavan Kumar", "phone": "9712654875", "email": "customer@gmail.com" },
    "deliveryAddress": {
      "name": "Pavan Kumar", "phone": "9712654875",
      "address1": "42 HSR Layout Sector 2", "city": "Bengaluru", "state": "Karnataka", "pincode": "560105"
    },
    "items": [{ "lineItemId": "gid://shopify/LineItem/111222333444", "title": "Cotton T-Shirt (M)", "sku": "TSHIRT-M", "quantity": 1, "price": 1499 }]
  }'
```

### Option 2: JavaScript (`fetch` / Node.js)

```javascript
const BASE_URL =
  "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight";
const HEADERS = {
  Authorization: "Bearer <TOKEN>",
  "Content-Type": "application/json",
};

// 1. Book Forward Shipment
const bookRes = await fetch(`${BASE_URL}/shipments/book`, {
  method: "POST",
  headers: HEADERS,
  signal: AbortSignal.timeout(50000),
  body: JSON.stringify({
    externalReference: "SD-ORDER-10042",
    shopifyOrderId: "gid://shopify/Order/1234567890",
    orderNumber: "#10042",
    totalPrice: 1499,
    warehouseId: "<WAREHOUSE_OBJECT_ID>",
    parcel: { weight: 1, length: 12, breadth: 12, height: 12 },
    paymentMode: "prepaid",
    codAmount: 0,
    customer: {
      name: "Pavan Kumar",
      phone: "9712654875",
      email: "customer@gmail.com",
    },
    deliveryAddress: {
      name: "Pavan Kumar",
      phone: "9712654875",
      address1: "42 HSR Layout Sector 2",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560105",
    },
    items: [
      {
        lineItemId: "gid://shopify/LineItem/111222333444",
        title: "Cotton T-Shirt (M)",
        sku: "TSHIRT-M",
        quantity: 1,
        price: 1499,
      },
    ],
  }),
});
const booking = await bookRes.json();

// 2. Get Tracking Scans
const trackRes = await fetch(
  `${BASE_URL}/bookings/${booking.bookingId}/tracking`,
  { headers: HEADERS },
);
console.log(await trackRes.json());

// 3. Cancel Booking
const cancelRes = await fetch(
  `${BASE_URL}/bookings/${booking.bookingId}/cancel`,
  {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ reason: "Customer requested cancellation" }),
  },
);
console.log(await cancelRes.json());
```

### Option 3: Python (`requests`)

```python
import requests

BASE_URL = "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight"
HEADERS = {
    "Authorization": "Bearer <TOKEN>",
    "Content-Type": "application/json",
}

# 1. Book Forward Shipment
book_res = requests.post(
    f"{BASE_URL}/shipments/book",
    headers=HEADERS,
    timeout=50,
    json={
        "externalReference": "SD-ORDER-10042",
        "shopifyOrderId": "gid://shopify/Order/1234567890",
        "orderNumber": "#10042",
        "totalPrice": 1499,
        "warehouseId": "<WAREHOUSE_OBJECT_ID>",
        "parcel": {"weight": 1, "length": 12, "breadth": 12, "height": 12},
        "paymentMode": "prepaid",
        "codAmount": 0,
        "customer": {"name": "Pavan Kumar", "phone": "9712654875", "email": "customer@gmail.com"},
        "deliveryAddress": {
            "name": "Pavan Kumar", "phone": "9712654875",
            "address1": "42 HSR Layout Sector 2", "city": "Bengaluru", "state": "Karnataka", "pincode": "560105",
        },
        "items": [{"lineItemId": "gid://shopify/LineItem/111222333444", "title": "Cotton T-Shirt (M)", "sku": "TSHIRT-M", "quantity": 1, "price": 1499}],
    },
)
booking = book_res.json()
print(book_res.status_code, booking)

# 2. Get Tracking Scans
track_res = requests.get(f"{BASE_URL}/bookings/{booking['bookingId']}/tracking", headers=HEADERS, timeout=10)
print(track_res.json())

# 3. Cancel Booking
cancel_res = requests.post(
    f"{BASE_URL}/bookings/{booking['bookingId']}/cancel",
    headers=HEADERS,
    timeout=20,
    json={"reason": "Customer requested cancellation"},
)
print(cancel_res.status_code, cancel_res.json())
``` -->

# MegaShip × ShipDelight — Complete Developer Integration Spec

Everything a developer needs to integrate ShipDelight with MegaShip: endpoints, payloads, responses, latency/timeouts, rate limits, idempotency, webhooks, and error handling.

---

## 1. Base URL & Authentication

- **Base URL:** `https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight`
- **Protocol:** HTTPS only (`Cache-Control: no-store` on all responses)
- **Headers (required on every request):**
  ```http
  Authorization: Bearer sd_<24-hex-chars>.<43-char-secret>
  Content-Type: application/json
  ```
- **IP Allowlisting:** Optional per-merchant / global IPv4/IPv6 & IPv4 CIDR whitelist (when enabled, non-whitelisted IPs receive `403 INVALID_IP`).

---

## 2. Latency, Timeouts & Rate Limits

### Rate Limits (Fixed 60s Window, `draft-7` `RateLimit-*` Headers)

| Scope                              | Limit                     | Error on Exceed                    |
| ---------------------------------- | ------------------------- | ---------------------------------- |
| **Per API Token (`credentialId`)** | **90 requests / minute**  | `429` (`SHIPDELIGHT_RATE_LIMITED`) |
| **Per Source IP**                  | **300 requests / minute** | `429` (`SHIPDELIGHT_RATE_LIMITED`) |

### Expected Latency & Recommended HTTP Client Timeouts

| Endpoint                        | Typical Latency         | Recommended Client Timeout | Notes                                                                |
| ------------------------------- | ----------------------- | -------------------------- | -------------------------------------------------------------------- |
| `POST /shipments/book`          | **1.0s – 4.0s**         | **>= 50s**                 | Executes courier booking inline (internal courier SLA: `45,000 ms`). |
| `POST /returns/book`            | **1.0s – 5.0s**         | **>= 50s**                 | Executes return case + reverse courier booking inline.               |
| `POST /bookings/:id/cancel`     | **0.5s – 3.0s**         | **>= 20s**                 | Executes courier cancellation + wallet refund inline.                |
| `POST /shipments/book-bulk`     | **1s – 3s × N orders**  | **>= 120s**                | Max **50 orders** per call; processes sequentially per batch.        |
| `POST /bookings/cancel-bulk`    | **0.5s – 2s × N items** | **>= 90s**                 | Max **50 bookings** per call.                                        |
| `POST /shipments/debug-routing` | **0.3s – 1.5s**         | **>= 15s**                 | Dry-run rate & priority check; no DB write or wallet charge.         |
| `GET /bookings/:id`             | **40ms – 150ms**        | **>= 10s**                 | Reads MongoDB + reconciles pending bookings.                         |
| `GET /bookings/:id/tracking`    | **40ms – 150ms**        | **>= 10s**                 | Reads saved scans from MongoDB (zero courier API load).              |

---

## 3. Idempotency, Retries & Status Lifecycle

- **Idempotent Replay (`200 OK`):** Re-sending the exact same `externalReference` and identical JSON payload returns the existing booking without creating a duplicate shipment.
- **Conflict (`409 BOOKING_REFERENCE_CONFLICT`):** Re-using an `externalReference` (or `shopifyOrderId` for an active/booked forward order) with _different_ details returns `409`—**except** when the existing booking is in `needs_review` with a retryable issue (`BOOKING_FAILED`, `NO_ELIGIBLE_FORWARD_COURIER`, `INSUFFICIENT_WALLET_BALANCE`, etc.) and has no AWB yet.
- **Auto-Retry on `422 needs_review`:** Fix the invalid field (e.g. customer phone or address) and re-POST to `POST /shipments/book` (or `/returns/book`)—MegaShip re-queues and books it immediately.
- **Timeout Fallback (`202 Accepted`):** Only if a courier takes longer than `45s`, MegaShip returns `202` (`queued` / `courier_check_pending`). Poll `GET /bookings/:bookingId` every **3–5s** (max ~2 min) until `booked` or `needs_review`.

### Status Enums

- **`mappedBookingStatus`:** `BOOKING_IN_PROGRESS` · `BOOKED` · `BOOKING_FAILED_REVIEW` · `CANCELLATION_PENDING` · `CANCELLATION_NEEDS_REVIEW` · `CANCELLED`
- **`mappedShipmentStatus`:** `MANIFESTED` · `PICKUP_SCHEDULED` · `PICKED_UP` · `IN_TRANSIT` · `OUT_FOR_DELIVERY` · `DELIVERED` · `NDR` · `RTO_INITIATED` · `RTO_IN_TRANSIT` · `RTO_DELIVERED` · `CANCELLED` · `LOST`

---

## 4. Endpoints Reference

### 4.1 Book Forward Shipment — `POST /shipments/book`

Creates the `ShopifyOrder` in MegaShip (if not synced), selects courier via merchant priority rules, deducts wallet, and returns the AWB inline.

- **Success (`201 Created` / `200 OK`):** `bookingStatus: "booked"`, `awb`, `courier`, `trackingUrl`, `financeStatus: "posted"`, `labelUrl: null`.
- **Courier Rejection (`422`):** `bookingStatus: "needs_review"`, `issue`, `issueMessage` (sanitized courier reason).

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/book" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "SD-ORDER-10042",
    "shopifyOrderId": "gid://shopify/Order/1234567890",
    "orderNumber": "#10042",
    "orderDate": "2026-12-28T10:30:00Z",
    "totalPrice": 2498,
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "parcel": { "weight": 1.2, "length": 25, "breadth": 20, "height": 12 },
    "paymentMode": "prepaid",
    "codAmount": 0,
    "customer": { "name": "Pavan Kumar", "phone": "9712654875", "email": "customer@gmail.com" },
    "deliveryAddress": {
      "name": "Pavan Kumar",
      "phone": "9712654875",
      "address1": "42 HSR Layout Sector 2",
      "address2": "Near Agara Lake",
      "city": "Bengaluru",
      "state": "Karnataka",
      "pincode": "560105"
    },
    "items": [
      { "lineItemId": "gid://shopify/LineItem/111222333444", "title": "Cotton T-Shirt (M)", "sku": "TSHIRT-M", "hsn": "6109", "quantity": 1, "price": 1499 },
      { "lineItemId": "gid://shopify/LineItem/111222333445", "title": "Cap (Black)", "sku": "CAP-BLK", "hsn": "6505", "quantity": 2, "price": 499.5 }
    ]
  }'
```

**Success Response (`201 Created` / `200 OK`):**

```json
{
  "bookingId": "6b2e3c440b9410f8355cf436",
  "externalReference": "SD-ORDER-10042",
  "direction": "forward",
  "shopifyOrderId": "1234567890",
  "shopifyReturnId": null,
  "returnCaseId": null,
  "replacementFor": null,
  "bookingStatus": "booked",
  "mappedBookingStatus": "BOOKED",
  "cancellationStatus": null,
  "cancellationReference": null,
  "courier": { "code": "shadowfax", "name": "Shadowfax" },
  "awb": "SF45734054578",
  "labelUrl": null,
  "trackingUrl": "https://megaship.megascale.co.in/track-orders/SF45734054578",
  "shipmentStatus": "pickup_scheduled",
  "mappedShipmentStatus": "PICKUP_SCHEDULED",
  "financeStatus": "posted",
  "issue": null,
  "issueMessage": null
}
```

---

### 4.2 Bulk Book Forward Shipments — `POST /shipments/book-bulk`

Accepts `{ "orders": [...] }` (1–50 items, same schema as `/shipments/book`).

**Success Response (`200 OK`):**

```json
{
  "total": 2,
  "bookedCount": 2,
  "failedCount": 0,
  "pendingCount": 0,
  "results": [
    {
      "index": 0,
      "externalReference": "SD-BULK-001",
      "httpStatus": 201,
      "bookingId": "6b2e3c440b9410f8355cf499",
      "bookingStatus": "booked",
      "mappedBookingStatus": "BOOKED",
      "courier": { "code": "shadowfax", "name": "Shadowfax" },
      "awb": "SF45734054999",
      "trackingUrl": "https://megaship.megascale.co.in/track-orders/SF45734054999",
      "financeStatus": "posted"
    }
  ]
}
```

---

### 4.3 Debug Routing (Dry-Run) — `POST /shipments/debug-routing`

Evaluates warehouse mapping, merchant priority rank (`1, 2, 3...`), Velocity vs. Legacy routing, Velocity account label, and live rates **without** creating a shipment or deducting wallet.

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/debug-routing" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "paymentMode": "prepaid",
    "totalPrice": 2498,
    "parcel": { "weight": 1, "length": 12, "breadth": 12, "height": 12 },
    "deliveryAddress": { "pincode": "560105" }
  }'
```

**Success Response (`200 OK`):**

```json
{
  "debugOnly": true,
  "booked": false,
  "merchantId": "6a3f876e32d21dcd04898bd8",
  "warehouse": {
    "warehouseId": "6a4259d1726a4d55bac0c993",
    "name": "NILKANTHDHAM",
    "pincode": "393145",
    "velocityWarehouseId": "WHJ2NN"
  },
  "selectedPartner": {
    "priorityRank": 1,
    "wouldSelect": true,
    "courierName": "shadowfax (Legacy)",
    "courierSlug": "shadowfax",
    "providerType": "legacy",
    "merchantPriority": 2,
    "bookingWarehouseId": "6a4259d1726a4d55bac0c993",
    "totalAmount": 82.6
  },
  "totalCouriers": 3,
  "prioritizedCouriers": ["..."]
}
```

---

### 4.4 Book Reverse Pickup (Refund or Exchange) — `POST /returns/book`

Requires the `shopifyOrderId` to exist in MegaShip with matching `items[].lineItemId`.

- `resolution`: `"refund"` or `"exchange"`
- `qcRequired`: `true` | `false`
- `items[].image`: optional `http://` or `https://` image URL per SKU for Doorstep QC.

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/returns/book" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "SD-RET-10042",
    "shopifyOrderId": "gid://shopify/Order/1234567890",
    "shopifyReturnId": "gid://shopify/Return/987654321",
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "qcRequired": true,
    "resolution": "exchange",
    "parcel": { "weight": 0.5, "length": 15, "breadth": 10, "height": 8 },
    "pickupAddress": {
      "name": "Pavan Kumar",
      "phone": "9712654875",
      "address1": "42 HSR Layout Sector 2",
      "city": "Bengaluru",
      "state": "Karnataka",
      "pincode": "560105"
    },
    "items": [
      { "lineItemId": "gid://shopify/LineItem/111222333444", "quantity": 1, "reason": "Need size L", "image": "https://example.com/tshirt.jpg" }
    ]
  }'
```

**Success Response (`201 Created` / `200 OK`):**

```json
{
  "bookingId": "6b2e41001122334455667788",
  "externalReference": "SD-RET-10042",
  "direction": "reverse",
  "shopifyOrderId": "1234567890",
  "shopifyReturnId": "987654321",
  "returnCaseId": "6b2e41001122334455667700",
  "replacementFor": null,
  "bookingStatus": "booked",
  "mappedBookingStatus": "BOOKED",
  "courier": { "code": "shadowfax", "name": "Shadowfax Reverse QC" },
  "awb": "SFX987654321",
  "labelUrl": null,
  "trackingUrl": "https://megaship.megascale.co.in/track-orders/SFX987654321",
  "shipmentStatus": "pickup_scheduled",
  "mappedShipmentStatus": "PICKUP_SCHEDULED",
  "financeStatus": "posted"
}
```

---

### 4.5 Book Exchange Replacement Forward Order — `POST /shipments/book`

Call `POST /shipments/book` with:

- `"exchangeReturnReference"`: exact `externalReference` from Step 4.4 (`"SD-RET-10042"`).
- `"shopifyOrderId"`: **must be a different order ID** from the original order (`409 INVALID_EXCHANGE_LINK` otherwise).

**Success Response (`201 Created`):**

```json
{
  "bookingId": "6b2e42001122334455667799",
  "externalReference": "SD-EXCH-FWD-10042",
  "direction": "forward",
  "shopifyOrderId": "1234567999",
  "replacementFor": "6b2e41001122334455667788",
  "bookingStatus": "booked",
  "mappedBookingStatus": "BOOKED",
  "courier": { "code": "shadowfax", "name": "Shadowfax" },
  "awb": "SF45734055111",
  "labelUrl": null,
  "trackingUrl": "https://megaship.megascale.co.in/track-orders/SF45734055111",
  "shipmentStatus": "pickup_scheduled",
  "mappedShipmentStatus": "PICKUP_SCHEDULED",
  "financeStatus": "posted"
}
```

---

### 4.6 Get Booking Status — `GET /bookings/:bookingId`

Returns current `bookingStatus`, `mappedBookingStatus`, `courier`, `awb`, `trackingUrl`, `mappedShipmentStatus`, `financeStatus`, `issue`, `issueMessage`.

**Success Response (`200 OK`):**

```json
{
  "bookingId": "6b2e3c440b9410f8355cf436",
  "externalReference": "SD-ORDER-10042",
  "direction": "forward",
  "bookingStatus": "booked",
  "mappedBookingStatus": "BOOKED",
  "courier": { "code": "shadowfax", "name": "Shadowfax" },
  "awb": "SF45734054578",
  "labelUrl": null,
  "trackingUrl": "https://megaship.megascale.co.in/track-orders/SF45734054578",
  "shipmentStatus": "in_transit",
  "mappedShipmentStatus": "IN_TRANSIT",
  "financeStatus": "posted",
  "issue": null,
  "issueMessage": null
}
```

### 4.7 Get Tracking Scans — `GET /bookings/:bookingId/tracking?cursor=<nextCursor>`

Returns `25` scan events per page sorted newest-first.

**Success Response (`200 OK`):**

```json
{
  "bookingId": "6b2e3c440b9410f8355cf436",
  "awb": "SF45734054578",
  "shipmentStatus": "in_transit",
  "mappedShipmentStatus": "IN_TRANSIT",
  "lastEventAt": "2026-12-28T10:15:00.000Z",
  "events": [
    {
      "eventAt": "2026-12-28T10:15:00.000Z",
      "status": "in_transit",
      "mappedStatus": "IN_TRANSIT",
      "location": "Bengaluru Hub"
    },
    {
      "eventAt": "2026-12-28T06:40:00.000Z",
      "status": "picked_up",
      "mappedStatus": "PICKED_UP",
      "location": "Surat Hub"
    }
  ],
  "nextCursor": null
}
```

### 4.8 Cancel Booking — `POST /bookings/:bookingId/cancel`

Body: `{ "reason": "Customer requested cancellation" }` (non-empty string, max 500 chars). Re-calling after `"rejected"` retries the cancellation.

**Success Response (`200 OK`):**

```json
{
  "bookingId": "6b2e3c440b9410f8355cf436",
  "externalReference": "SD-ORDER-10042",
  "bookingStatus": "cancelled",
  "mappedBookingStatus": "CANCELLED",
  "cancellationStatus": "confirmed",
  "cancellationReference": "SD-6b2e3c440b9410f8355cf436-C",
  "awb": "SF45734054578",
  "shipmentStatus": "cancelled",
  "mappedShipmentStatus": "CANCELLED",
  "financeStatus": "refunded",
  "issue": null,
  "issueMessage": null
}
```

### 4.9 Bulk Cancel Bookings — `POST /bookings/cancel-bulk`

Body: `{ "reason": "...", "bookingIds": ["..."] }` or `{ "bookings": [{ "bookingId": "...", "reason": "..." }] }` (1–50 items).

**Success Response (`200 OK`):**

```json
{
  "total": 2,
  "cancelledCount": 2,
  "failedCount": 0,
  "pendingCount": 0,
  "results": [
    {
      "index": 0,
      "bookingId": "6b2e3c440b9410f8355cf436",
      "httpStatus": 200,
      "bookingStatus": "cancelled",
      "cancellationStatus": "confirmed",
      "financeStatus": "refunded"
    },
    {
      "index": 1,
      "bookingId": "6b2e3e48d911ff9d3be456e8",
      "httpStatus": 200,
      "bookingStatus": "cancelled",
      "cancellationStatus": "confirmed",
      "financeStatus": "refunded"
    }
  ]
}
```

---

## 5. Outbound Tracking Webhook (`tracking.updated`)

- **Trigger:** Background dispatcher runs every **2 minutes** (`SHIPDELIGHT_WEBHOOK_INTERVAL_MS=120000`) for active bookings and pushes `POST` to your `webhookUrl` **only when `mappedShipmentStatus` or `eventAt` changes** (stops after `DELIVERED`, `CANCELLED`, or `RTO_DELIVERED`).
- **Headers:**
  - `Content-Type: application/json`
  - `X-Megaship-Event: tracking.updated` (`tracking.test` for test pings)
  - `X-Megaship-Signature: sha256=<HMAC_SHA256_HEX>`
- **Signature Verification (Node.js):**
  ```js
  import crypto from "node:crypto";
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex");
  const isValid = crypto.timingSafeEqual(
    Buffer.from(signatureHeader),
    Buffer.from(expected),
  );
  ```

---

## 6. Validation Rules & Error Codes

- **`shopifyOrderId`:** Numeric string or `gid://shopify/Order/<digits>`.
- **`warehouseId`:** 24-char MongoDB ObjectId of an active warehouse.
- **`phone`:** Valid 10-digit Indian mobile number (avoid dummy numbers like `9876543210` / `9999999999`).
- **`pincode`:** 6-digit Indian pincode.
- **`paymentMode` / `codAmount`:** `0` for `prepaid`, `> 0` (matching `totalPrice`) for `cod`.
- **`parcel`:** `weight` (kg), `length`/`breadth`/`height` (cm), all `> 0`.

| HTTP  | Code                                                   | Meaning                                                                   |
| ----- | ------------------------------------------------------ | ------------------------------------------------------------------------- |
| `400` | `INVALID_BOOKING_REQUEST`                              | Invalid/missing field or unknown key.                                     |
| `401` | `INVALID_CONNECTOR_CREDENTIAL`                         | Missing, invalid, or revoked `Bearer sd_...` token.                       |
| `403` | `SHIPDELIGHT_ACCESS_DENIED` / `INVALID_IP`             | Connector disabled or IP not whitelisted.                                 |
| `404` | `ORDER_OR_WAREHOUSE_NOT_FOUND` / `BOOKING_NOT_FOUND`   | Missing/cancelled order, inactive warehouse, or invalid bookingId.        |
| `409` | `BOOKING_REFERENCE_CONFLICT` / `INVALID_EXCHANGE_LINK` | Duplicate reference/order with changed details, or invalid exchange link. |
| `422` | `BOOKING_FAILED` / `COURIER_REJECTED_CANCELLATION`     | Courier rejected booking/cancellation (see `issueMessage`).               |
| `429` | `SHIPDELIGHT_RATE_LIMITED`                             | Rate limit exceeded (90/min per token, 300/min per IP).                   |

---

## 7. Request & Response Variable Reference

### Key Request Variables (What to Send & Why)

| Variable                  | Direction | Required      | What It Does                                                                                                     |
| ------------------------- | --------- | ------------- | ---------------------------------------------------------------------------------------------------------------- |
| `externalReference`       | Both      | Yes           | Your unique ShipDelight booking/return ID (used for idempotency & exchange linking).                             |
| `shopifyOrderId`          | Both      | Yes           | Shopify Order ID (`"1234567890"` or `"gid://shopify/Order/1234567890"`).                                         |
| `orderNumber`             | Forward   | No            | Sets MegaShip's visible order number (e.g. `"#10042"`); defaults to `SD-<shopifyOrderId>`.                       |
| `warehouseId`             | Both      | Yes           | 24-char MegaShip warehouse ID (provided by MegaShip during onboarding).                                          |
| `parcel`                  | Both      | Yes           | `{ weight (kg), length (cm), breadth (cm), height (cm) }` — all numbers `> 0`.                                   |
| `paymentMode`             | Forward   | Yes           | `"prepaid"` or `"cod"`.                                                                                          |
| `codAmount`               | Forward   | Yes           | `0` for `"prepaid"`; `> 0` (must match `totalPrice`) for `"cod"`.                                                |
| `customer`                | Forward   | Conditional   | `{ name, phone, email }` — required if the order is not already synced in MegaShip.                              |
| `deliveryAddress`         | Forward   | Conditional   | `{ name, phone, address1, address2, city, state, pincode }`.                                                     |
| `pickupAddress`           | Reverse   | Yes           | Customer doorstep pickup address `{ name, phone, address1, address2, city, state, pincode }`.                    |
| `items[]`                 | Both      | Reverse: Yes  | Forward: `{ lineItemId, title, sku, hsn, quantity, price }`. Reverse: `{ lineItemId, quantity, reason, image }`. |
| `qcRequired`              | Reverse   | Yes           | `true` to enable rider Doorstep Quality Check; `false` for standard pickup.                                      |
| `resolution`              | Reverse   | Yes           | `"refund"` or `"exchange"`.                                                                                      |
| `exchangeReturnReference` | Forward   | Exchange only | Exact `externalReference` of the earlier `"exchange"` reverse booking.                                           |
| `shopifyReturnId`         | Reverse   | No            | Optional Shopify Return ID (`gid://shopify/Return/...`).                                                         |

### Key Response Variables (What MegaShip Returns)

| Variable                                  | Type           | Meaning                                                                                             |
| ----------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| `bookingId`                               | string         | MegaShip's unique booking ID (use for `GET /bookings/:id`, `/tracking`, and `/cancel`).             |
| `bookingStatus`                           | string         | `"booked"`, `"needs_review"`, `"cancelled"`, `"queued"`, `"courier_check_pending"`, etc.            |
| `mappedBookingStatus`                     | string         | Normalized status: `BOOKED`, `BOOKING_FAILED_REVIEW`, `BOOKING_IN_PROGRESS`, `CANCELLED`, etc.      |
| `courier`                                 | object \| null | `{ code, name }` of the assigned courier partner (e.g. `{ code: "shadowfax", name: "Shadowfax" }`). |
| `awb`                                     | string \| null | Assigned courier tracking number / AWB.                                                             |
| `trackingUrl`                             | string \| null | Public MegaShip tracking page URL.                                                                  |
| `labelUrl`                                | null           | Always `null` (not exposed via API).                                                                |
| `shipmentStatus` / `mappedShipmentStatus` | string \| null | Current shipment status (`PICKUP_SCHEDULED`, `IN_TRANSIT`, `DELIVERED`, etc.).                      |
| `financeStatus`                           | string \| null | Wallet state: `"posted"`, `"refunded"`, or `"not_required"`.                                        |
| `cancellationStatus`                      | string \| null | `"confirmed"`, `"rejected"`, `"pending"`, or `null`.                                                |
| `issue` / `issueMessage`                  | string \| null | Machine error code + human-readable courier/validation reason when failed.                          |

---

## 8. Multi-Language Code Examples (cURL · JavaScript · Python)

### Option 1: cURL

```bash
curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/book" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "externalReference": "SD-ORDER-10042",
    "shopifyOrderId": "gid://shopify/Order/1234567890",
    "orderNumber": "#10042",
    "totalPrice": 1499,
    "warehouseId": "<WAREHOUSE_OBJECT_ID>",
    "parcel": { "weight": 1, "length": 12, "breadth": 12, "height": 12 },
    "paymentMode": "prepaid",
    "codAmount": 0,
    "customer": { "name": "Pavan Kumar", "phone": "9712654875", "email": "customer@gmail.com" },
    "deliveryAddress": {
      "name": "Pavan Kumar", "phone": "9712654875",
      "address1": "42 HSR Layout Sector 2", "city": "Bengaluru", "state": "Karnataka", "pincode": "560105"
    },
    "items": [{ "lineItemId": "gid://shopify/LineItem/111222333444", "title": "Cotton T-Shirt (M)", "sku": "TSHIRT-M", "quantity": 1, "price": 1499 }]
  }'
```

### Option 2: JavaScript (`fetch` / Node.js)

```javascript
const BASE_URL =
  "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight";
const HEADERS = {
  Authorization: "Bearer <TOKEN>",
  "Content-Type": "application/json",
};

// 1. Book Forward Shipment
const bookRes = await fetch(`${BASE_URL}/shipments/book`, {
  method: "POST",
  headers: HEADERS,
  signal: AbortSignal.timeout(50000),
  body: JSON.stringify({
    externalReference: "SD-ORDER-10042",
    shopifyOrderId: "gid://shopify/Order/1234567890",
    orderNumber: "#10042",
    totalPrice: 1499,
    warehouseId: "<WAREHOUSE_OBJECT_ID>",
    parcel: { weight: 1, length: 12, breadth: 12, height: 12 },
    paymentMode: "prepaid",
    codAmount: 0,
    customer: {
      name: "Pavan Kumar",
      phone: "9712654875",
      email: "customer@gmail.com",
    },
    deliveryAddress: {
      name: "Pavan Kumar",
      phone: "9712654875",
      address1: "42 HSR Layout Sector 2",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560105",
    },
    items: [
      {
        lineItemId: "gid://shopify/LineItem/111222333444",
        title: "Cotton T-Shirt (M)",
        sku: "TSHIRT-M",
        quantity: 1,
        price: 1499,
      },
    ],
  }),
});
const booking = await bookRes.json();

// 2. Get Tracking Scans
const trackRes = await fetch(
  `${BASE_URL}/bookings/${booking.bookingId}/tracking`,
  { headers: HEADERS },
);
console.log(await trackRes.json());

// 3. Cancel Booking
const cancelRes = await fetch(
  `${BASE_URL}/bookings/${booking.bookingId}/cancel`,
  {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ reason: "Customer requested cancellation" }),
  },
);
console.log(await cancelRes.json());
```

### Option 3: Python (`requests`)

```python
import requests

BASE_URL = "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight"
HEADERS = {
    "Authorization": "Bearer <TOKEN>",
    "Content-Type": "application/json",
}

# 1. Book Forward Shipment
book_res = requests.post(
    f"{BASE_URL}/shipments/book",
    headers=HEADERS,
    timeout=50,
    json={
        "externalReference": "SD-ORDER-10042",
        "shopifyOrderId": "gid://shopify/Order/1234567890",
        "orderNumber": "#10042",
        "totalPrice": 1499,
        "warehouseId": "<WAREHOUSE_OBJECT_ID>",
        "parcel": {"weight": 1, "length": 12, "breadth": 12, "height": 12},
        "paymentMode": "prepaid",
        "codAmount": 0,
        "customer": {"name": "Pavan Kumar", "phone": "9712654875", "email": "customer@gmail.com"},
        "deliveryAddress": {
            "name": "Pavan Kumar", "phone": "9712654875",
            "address1": "42 HSR Layout Sector 2", "city": "Bengaluru", "state": "Karnataka", "pincode": "560105",
        },
        "items": [{"lineItemId": "gid://shopify/LineItem/111222333444", "title": "Cotton T-Shirt (M)", "sku": "TSHIRT-M", "quantity": 1, "price": 1499}],
    },
)
booking = book_res.json()
print(book_res.status_code, booking)

# 2. Get Tracking Scans
track_res = requests.get(f"{BASE_URL}/bookings/{booking['bookingId']}/tracking", headers=HEADERS, timeout=10)
print(track_res.json())

# 3. Cancel Booking
cancel_res = requests.post(
    f"{BASE_URL}/bookings/{booking['bookingId']}/cancel",
    headers=HEADERS,
    timeout=20,
    json={"reason": "Customer requested cancellation"},
)
print(cancel_res.status_code, cancel_res.json())
```

## 9. Status Mapper Reference (MegaShip → ShipDelight)

Use `mappedShipmentStatus` (returned in `GET /bookings/:id`, `GET /bookings/:id/tracking`, and `tracking.updated` webhooks) and `mappedBookingStatus` to sync statuses directly into ShipDelight:

### Shipment Tracking Status Map (`shipmentStatus` → `mappedShipmentStatus`)

| MegaShip `shipmentStatus`                                           | `mappedShipmentStatus` | Description                             |
| ------------------------------------------------------------------- | ---------------------- | --------------------------------------- |
| `created`, `pending`, `processing`, `awb_assigned`, `awb_generated` | **`MANIFESTED`**       | Order manifested / AWB assigned         |
| `ready_for_pickup`, `pickup_pending`, `pickup_scheduled`            | **`PICKUP_SCHEDULED`** | Pickup scheduled with courier           |
| `not_picked`                                                        | **`PICKUP_PENDING`**   | Pickup attempted / pending re-pickup    |
| `picked_up`                                                         | **`PICKED_UP`**        | Shipment picked up from origin          |
| `shipped`, `arrived`, `in_transit`                                  | **`IN_TRANSIT`**       | In transit between hubs                 |
| `out_for_delivery`                                                  | **`OUT_FOR_DELIVERY`** | Out for final delivery                  |
| `delivered`                                                         | **`DELIVERED`**        | Delivered (terminal)                    |
| `undelivered`, `ndr_raised`, `need_attention`, `reattempt_delivery` | **`NDR`**              | Delivery failed / NDR action needed     |
| `rto_initiated`                                                     | **`RTO_INITIATED`**    | Return-to-origin initiated              |
| `rto_in_transit`, `rto_need_attention`                              | **`RTO_IN_TRANSIT`**   | Returning to origin warehouse           |
| `rto_delivered`                                                     | **`RTO_DELIVERED`**    | Returned to origin warehouse (terminal) |
| `cancelled`, `rto_cancelled`, `rejected`                            | **`CANCELLED`**        | Cancelled (terminal)                    |
| `lost`, `damaged`                                                   | **`LOST`**             | Lost or damaged in transit              |

### Booking Status Map (`bookingStatus` → `mappedBookingStatus`)

| MegaShip `bookingStatus`                                    | `mappedBookingStatus`           |
| ----------------------------------------------------------- | ------------------------------- |
| `queued`, `dispatching`, `courier_check_pending`            | **`BOOKING_IN_PROGRESS`**       |
| `booked`                                                    | **`BOOKED`**                    |
| `needs_review`                                              | **`BOOKING_FAILED_REVIEW`**     |
| `cancellation_queued`, `cancelling`, `cancellation_pending` | **`CANCELLATION_PENDING`**      |
| `cancellation_review`                                       | **`CANCELLATION_NEEDS_REVIEW`** |
| `cancelled`                                                 | **`CANCELLED`**                 |
