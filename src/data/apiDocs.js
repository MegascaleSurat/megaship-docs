export const BASE_URL =
  'https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight';

export const SIDEBAR_GROUPS = [
  {
    title: 'Introduction',
    items: [
      { id: 'auth', label: 'Base URL & Authentication', icon: 'shield' },
      { id: 'limits', label: 'Latency & Rate Limits', icon: 'gauge' },
      { id: 'lifecycle', label: 'Idempotency & Lifecycle', icon: 'refresh' },
    ],
  },
  {
    title: 'Endpoints Reference',
    items: [
      { id: 'book-forward', label: 'Book Forward Shipment', icon: 'package' },
      { id: 'book-bulk', label: 'Bulk Book Shipments', icon: 'layers' },
      { id: 'book-return', label: 'Book Reverse Pickup', icon: 'rotate' },
      { id: 'book-exchange', label: 'Exchange Replacement', icon: 'repeat' },
      { id: 'get-booking', label: 'Get Booking Status', icon: 'search' },
      { id: 'get-tracking', label: 'Get Tracking Scans', icon: 'map' },
      { id: 'cancel-booking', label: 'Cancel Booking', icon: 'xcircle' },
      { id: 'cancel-bulk', label: 'Bulk Cancel Bookings', icon: 'ban' },
    ],
  },
  {
    title: 'Appendix',
    items: [
      { id: 'webhook', label: 'Outbound Tracking Webhook', icon: 'webhook' },
      { id: 'errors', label: 'Validation & Error Codes', icon: 'alert' },
      { id: 'variables', label: 'Variable Reference', icon: 'table' },
      { id: 'examples', label: 'Multi-Language Examples', icon: 'code' },
      { id: 'status-mapper', label: 'Status Mapper Reference', icon: 'table' },
    ],
  },
];

function buildSnippets({ method = 'POST', path, body = null, timeoutMs = 50000 }) {
  const fullUrl = `${BASE_URL}${path}`;
  const jsonBody = body ? JSON.stringify(body, null, 2) : null;

  const curl = jsonBody
    ? `curl -X ${method} "${fullUrl}" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -H "Content-Type: application/json" \\\n  -d '${jsonBody}'`
    : `curl -X ${method} "${fullUrl}" \\\n  -H "Authorization: Bearer <TOKEN>" \\\n  -H "Content-Type: application/json"`;

  const js = jsonBody
    ? `const res = await fetch("${fullUrl}", {\n  method: "${method}",\n  headers: {\n    "Authorization": "Bearer <TOKEN>",\n    "Content-Type": "application/json"\n  },\n  signal: AbortSignal.timeout(${timeoutMs}),\n  body: JSON.stringify(${jsonBody})\n});\nconst data = await res.json();\nconsole.log(res.status, data);`
    : `const res = await fetch("${fullUrl}", {\n  method: "${method}",\n  headers: {\n    "Authorization": "Bearer <TOKEN>",\n    "Content-Type": "application/json"\n  },\n  signal: AbortSignal.timeout(${timeoutMs})\n});\nconst data = await res.json();\nconsole.log(res.status, data);`;

  const pyTimeout = Math.round(timeoutMs / 1000);
  const python = jsonBody
    ? `import requests\n\nres = requests.${method.toLowerCase()}(\n    "${fullUrl}",\n    headers={\n        "Authorization": "Bearer <TOKEN>",\n        "Content-Type": "application/json",\n    },\n    timeout=${pyTimeout},\n    json=${jsonBody.replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None')}\n)\nprint(res.status_code, res.json())`
    : `import requests\n\nres = requests.${method.toLowerCase()}(\n    "${fullUrl}",\n    headers={\n        "Authorization": "Bearer <TOKEN>",\n        "Content-Type": "application/json",\n    },\n    timeout=${pyTimeout}\n)\nprint(res.status_code, res.json())`;

  return {
    'shell-curl': curl,
    'javascript-fetch': js,
    'python-requests': python,
  };
}

export const DOC_SECTIONS = {
  auth: {
    id: 'auth',
    group: 'Introduction',
    title: 'Base URL & Authentication',
    subtitle:
      'Everything a developer needs to integrate ShipDelight with MegaShip: endpoints, payloads, responses, latency/timeouts, rate limits, idempotency, webhooks, and error handling.',
    bullets: [
      { label: 'Base URL', text: BASE_URL, mono: true },
      { label: 'Protocol', text: 'HTTPS only (Cache-Control: no-store on all responses).' },
      {
        label: 'IP Allowlisting',
        text: 'Optional per-merchant / global IPv4/IPv6 & IPv4 CIDR whitelist (when enabled, non-whitelisted IPs receive 403 INVALID_IP).',
      },
    ],
    tables: [
      {
        heading: 'Required Headers (Every Request)',
        columns: ['HEADER', 'VALUE', 'DESCRIPTION'],
        rows: [
          [{ param: 'Authorization' }, 'Bearer sd_<24-hex-chars>.<43-char-secret>', 'Required Bearer API token for ShipDelight connector'],
          [{ param: 'Content-Type' }, 'application/json', 'JSON request payload format'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Required HTTP Headers',
        fixedCode: `Authorization: Bearer sd_<24-hex-chars>.<43-char-secret>\nContent-Type: application/json`,
      },
    ],
    urls: [
      {
        title: 'Production Base URL',
        url: BASE_URL,
      },
    ],
  },

  limits: {
    id: 'limits',
    group: 'Introduction',
    title: 'Latency, Timeouts & Rate Limits',
    subtitle: 'Fixed 60s window rate limits with draft-7 RateLimit-* headers and recommended HTTP client timeouts.',
    tables: [
      {
        heading: 'Rate Limits (Fixed 60s Window, draft-7 RateLimit-* Headers)',
        columns: ['SCOPE', 'LIMIT', 'ERROR ON EXCEED'],
        rows: [
          [{ param: 'Per API Token (credentialId)' }, '90 requests / minute', '429 (SHIPDELIGHT_RATE_LIMITED)'],
          [{ param: 'Per Source IP' }, '300 requests / minute', '429 (SHIPDELIGHT_RATE_LIMITED)'],
        ],
      },
      {
        heading: 'Expected Latency & Recommended HTTP Client Timeouts',
        columns: ['ENDPOINT', 'TYPICAL LATENCY', 'RECOMMENDED TIMEOUT', 'NOTES'],
        rows: [
          [{ param: 'POST /shipments/book' }, '1.0s – 4.0s', '>= 50s', 'Executes courier booking inline (internal courier SLA: 45,000 ms).'],
          [{ param: 'POST /returns/book' }, '1.0s – 5.0s', '>= 50s', 'Executes return case + reverse courier booking inline.'],
          [{ param: 'POST /bookings/:id/cancel' }, '0.5s – 3.0s', '>= 20s', 'Executes courier cancellation + wallet refund inline.'],
          [{ param: 'POST /shipments/book-bulk' }, '1s – 3s × N orders', '>= 120s', 'Max 50 orders per call; processes sequentially per batch.'],
          [{ param: 'POST /bookings/cancel-bulk' }, '0.5s – 2s × N items', '>= 90s', 'Max 50 bookings per call.'],
          [{ param: 'GET /bookings/:id' }, '40ms – 150ms', '>= 10s', 'Reads MongoDB + reconciles pending bookings.'],
          [{ param: 'GET /bookings/:id/tracking' }, '40ms – 150ms', '>= 10s', 'Reads saved scans from MongoDB (zero courier API load).'],
        ],
      },
    ],
    urls: [
      {
        title: 'Production Base URL',
        url: BASE_URL,
      },
    ],
  },

  lifecycle: {
    id: 'lifecycle',
    group: 'Introduction',
    title: 'Idempotency, Retries & Status Lifecycle',
    subtitle: 'Safe replay behavior, conflict handling, auto-retry on needs_review, and normalized booking/shipment status enums.',
    bullets: [
      {
        label: 'Idempotent Replay (200 OK)',
        text: 'Re-sending the exact same externalReference and identical JSON payload returns the existing booking without creating a duplicate shipment.',
      },
      {
        label: 'Conflict (409 BOOKING_REFERENCE_CONFLICT)',
        text: 'Re-using an externalReference (or shopifyOrderId for an active/booked forward order) with different details returns 409 — except when the existing booking is in needs_review with a retryable issue (BOOKING_FAILED, NO_ELIGIBLE_FORWARD_COURIER, INSUFFICIENT_WALLET_BALANCE, etc.) and has no AWB yet.',
      },
      {
        label: 'Auto-Retry on 422 needs_review',
        text: 'Fix the invalid field (e.g. customer phone or address) and re-POST to POST /shipments/book (or /returns/book) — MegaShip re-queues and books it immediately.',
      },
      {
        label: 'Timeout Fallback (202 Accepted)',
        text: 'Only if a courier takes longer than 45s, MegaShip returns 202 (queued / courier_check_pending). Poll GET /bookings/:bookingId every 3–5s (max ~2 min) until booked or needs_review.',
      },
    ],
    enumGroups: [
      {
        heading: 'mappedBookingStatus',
        values: [
          'BOOKING_IN_PROGRESS',
          'BOOKED',
          'BOOKING_FAILED_REVIEW',
          'CANCELLATION_PENDING',
          'CANCELLATION_NEEDS_REVIEW',
          'CANCELLED',
        ],
      },
      {
        heading: 'mappedShipmentStatus',
        values: [
          'MANIFESTED',
          'PICKUP_SCHEDULED',
          'PICKED_UP',
          'IN_TRANSIT',
          'OUT_FOR_DELIVERY',
          'DELIVERED',
          'NDR',
          'RTO_INITIATED',
          'RTO_IN_TRANSIT',
          'RTO_DELIVERED',
          'CANCELLED',
          'LOST',
        ],
      },
    ],
    urls: [
      {
        title: 'Status Polling Endpoint',
        url: `${BASE_URL}/bookings/:bookingId`,
      },
    ],
  },

  'book-forward': {
    id: 'book-forward',
    group: 'Endpoints Reference',
    title: 'Book Forward Shipment — POST /shipments/book',
    subtitle:
      'Creates the ShopifyOrder in MegaShip (if not synced), selects courier via merchant priority rules, deducts wallet, and returns the AWB inline.',
    bullets: [
      {
        label: 'Success (201 Created / 200 OK)',
        text: 'bookingStatus: "booked", awb, courier, trackingUrl, financeStatus: "posted", labelUrl: null.',
      },
      {
        label: 'Courier Rejection (422)',
        text: 'bookingStatus: "needs_review", issue, issueMessage (sanitized courier reason).',
      },
    ],
    tables: [
      {
        heading: 'Request Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [{ param: 'externalReference', type: 'string' }, 'True', 'Your unique ShipDelight booking/return ID (used for idempotency & exchange linking).'],
          [{ param: 'shopifyOrderId', type: 'string' }, 'True', 'Shopify Order ID ("1234567890" or "gid://shopify/Order/1234567890").'],
          [{ param: 'orderNumber', type: 'string' }, 'False', 'Visible order number from your store platform (e.g., Shopify, WooCommerce — such as "#10042"); defaults to SD-<shopifyOrderId> if omitted.'],
          [{ param: 'orderDate', type: 'string' }, 'False', 'ISO-8601 order timestamp (e.g. "2026-12-28T10:30:00Z").'],
          [{ param: 'totalPrice', type: 'number' }, 'True', 'Order total price.'],
          [{ param: 'warehouseId', type: 'string' }, 'True', '24-char MegaShip warehouse MongoDB ObjectId (provided by MegaShip during onboarding).'],
          [{ param: 'parcel', type: 'object' }, 'True', '{ weight (kg), length (cm), breadth (cm), height (cm) } — all numbers > 0.'],
          [{ param: 'paymentMode', type: 'string' }, 'True', '"prepaid" or "cod".'],
          [{ param: 'codAmount', type: 'number' }, 'True', '0 for "prepaid"; > 0 (must match totalPrice) for "cod".'],
          [{ param: 'customer', type: 'Conditional' }, 'Conditional', '{ name, phone, email } — required if the order is not already synced in MegaShip.'],
          [{ param: 'deliveryAddress', type: 'Conditional' }, 'Conditional', '{ name, phone, address1, address2, city, state, pincode }.'],
          [{ param: 'items[]', type: 'array' }, 'False', '{ lineItemId, title, sku, hsn, quantity, price }.'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'POST',
          path: '/shipments/book',
          timeoutMs: 50000,
          body: {
            externalReference: 'SD-ORDER-10042',
            shopifyOrderId: 'gid://shopify/Order/1234567890',
            orderNumber: '#10042',
            orderDate: '2026-12-28T10:30:00Z',
            totalPrice: 2498,
            warehouseId: '<WAREHOUSE_OBJECT_ID>',
            parcel: { weight: 1.2, length: 25, breadth: 20, height: 12 },
            paymentMode: 'prepaid',
            codAmount: 0,
            customer: { name: 'Pavan Kumar', phone: '9712654875', email: 'customer@gmail.com' },
            deliveryAddress: {
              name: 'Pavan Kumar',
              phone: '9712654875',
              address1: '42 HSR Layout Sector 2',
              address2: 'Near Agara Lake',
              city: 'Bengaluru',
              state: 'Karnataka',
              pincode: '560105',
            },
            items: [
              {
                lineItemId: 'gid://shopify/LineItem/111222333444',
                title: 'Cotton T-Shirt (M)',
                sku: 'TSHIRT-M',
                hsn: '6109',
                quantity: 1,
                price: 1499,
              },
              {
                lineItemId: 'gid://shopify/LineItem/111222333445',
                title: 'Cap (Black)',
                sku: 'CAP-BLK',
                hsn: '6505',
                quantity: 2,
                price: 499.5,
              },
            ],
          },
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/shipments/book`,
      },
    ],
    response: {
      statusLabel: '201 Created / 200 OK',
      body: {
        bookingId: '6b2e3c440b9410f8355cf436',
        externalReference: 'SD-ORDER-10042',
        direction: 'forward',
        shopifyOrderId: '1234567890',
        shopifyReturnId: null,
        returnCaseId: null,
        replacementFor: null,
        bookingStatus: 'booked',
        mappedBookingStatus: 'BOOKED',
        cancellationStatus: null,
        cancellationReference: null,
        courier: { code: 'shadowfax', name: 'Shadowfax' },
        awb: 'SF45734054578',
        labelUrl: null,
        trackingUrl: 'https://megaship.megascale.co.in/track-orders/SF45734054578',
        shipmentStatus: 'pickup_scheduled',
        mappedShipmentStatus: 'PICKUP_SCHEDULED',
        financeStatus: 'posted',
        issue: null,
        issueMessage: null,
      },
    },
  },

  'book-bulk': {
    id: 'book-bulk',
    group: 'Endpoints Reference',
    title: 'Bulk Book Forward Shipments — POST /shipments/book-bulk',
    subtitle:
      'Accepts { "orders": [...] } (1–50 items, same schema as /shipments/book). Returns 200 OK with { total, bookedCount, failedCount, pendingCount, results }.',
    bullets: [
      { label: 'Batch Size', text: '1–50 orders per call; processes sequentially per batch.' },
      { label: 'Typical Latency', text: '1s – 3s × N orders (Recommended client timeout: >= 120s).' },
      { label: 'Response Fields', text: '200 OK with { total, bookedCount, failedCount, pendingCount, results }.' },
    ],
    tables: [
      {
        heading: 'Request Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [{ param: 'orders', type: 'array' }, 'True', 'Array of 1–50 order objects using the exact same schema as POST /shipments/book.'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'POST',
          path: '/shipments/book-bulk',
          timeoutMs: 120000,
          body: {
            orders: [
              {
                externalReference: 'SD-ORDER-10042',
                shopifyOrderId: 'gid://shopify/Order/1234567890',
                orderNumber: '#10042',
                totalPrice: 2498,
                warehouseId: '<WAREHOUSE_OBJECT_ID>',
                parcel: { weight: 1.2, length: 25, breadth: 20, height: 12 },
                paymentMode: 'prepaid',
                codAmount: 0,
              },
            ],
          },
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/shipments/book-bulk`,
      },
    ],
    response: {
      statusLabel: '200 OK',
      body: {
        total: 2,
        bookedCount: 2,
        failedCount: 0,
        pendingCount: 0,
        results: [
          {
            index: 0,
            externalReference: 'SD-BULK-001',
            httpStatus: 201,
            bookingId: '6b2e3c440b9410f8355cf499',
            bookingStatus: 'booked',
            mappedBookingStatus: 'BOOKED',
            courier: { code: 'shadowfax', name: 'Shadowfax' },
            awb: 'SF45734054999',
            trackingUrl: 'https://megaship.megascale.co.in/track-orders/SF45734054999',
            financeStatus: 'posted',
          },
        ],
      },
    },
  },

  'book-return': {
    id: 'book-return',
    group: 'Endpoints Reference',
    title: 'Book Reverse Pickup (Refund or Exchange) — POST /returns/book',
    subtitle: 'Requires the shopifyOrderId to exist in MegaShip with matching items[].lineItemId.',
    bullets: [
      { label: 'resolution', text: '"refund" or "exchange"' },
      { label: 'qcRequired', text: 'true | false (true enables rider Doorstep Quality Check; false for standard pickup).' },
      { label: 'items[].image', text: 'Optional http:// or https:// image URL per SKU for Doorstep QC.' },
    ],
    tables: [
      {
        heading: 'Request Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [{ param: 'externalReference', type: 'string' }, 'True', 'Your unique ShipDelight return reference ID.'],
          [{ param: 'shopifyOrderId', type: 'string' }, 'True', 'Existing Shopify Order ID in MegaShip.'],
          [{ param: 'shopifyReturnId', type: 'string' }, 'False', 'Optional Shopify Return ID (gid://shopify/Return/...).'],
          [{ param: 'warehouseId', type: 'string' }, 'True', '24-char MegaShip warehouse MongoDB ObjectId.'],
          [{ param: 'qcRequired', type: 'boolean' }, 'True', 'true to enable rider Doorstep Quality Check; false for standard pickup.'],
          [{ param: 'resolution', type: 'string' }, 'True', '"refund" or "exchange".'],
          [{ param: 'parcel', type: 'object' }, 'True', '{ weight (kg), length (cm), breadth (cm), height (cm) } — all > 0.'],
          [{ param: 'pickupAddress', type: 'object' }, 'True', 'Customer doorstep pickup address { name, phone, address1, address2, city, state, pincode }.'],
          [{ param: 'items[]', type: 'array' }, 'True', '{ lineItemId, quantity, reason, image } matching existing order items.'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'POST',
          path: '/returns/book',
          timeoutMs: 50000,
          body: {
            externalReference: 'SD-RET-10042',
            shopifyOrderId: 'gid://shopify/Order/1234567890',
            shopifyReturnId: 'gid://shopify/Return/987654321',
            warehouseId: '<WAREHOUSE_OBJECT_ID>',
            qcRequired: true,
            resolution: 'exchange',
            parcel: { weight: 0.5, length: 15, breadth: 10, height: 8 },
            pickupAddress: {
              name: 'Pavan Kumar',
              phone: '9712654875',
              address1: '42 HSR Layout Sector 2',
              city: 'Bengaluru',
              state: 'Karnataka',
              pincode: '560105',
            },
            items: [
              {
                lineItemId: 'gid://shopify/LineItem/111222333444',
                quantity: 1,
                reason: 'Need size L',
                image: 'https://example.com/tshirt.jpg',
              },
            ],
          },
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/returns/book`,
      },
    ],
    response: {
      statusLabel: '201 Created / 200 OK',
      body: {
        bookingId: '6b2e41001122334455667788',
        externalReference: 'SD-RET-10042',
        direction: 'reverse',
        shopifyOrderId: '1234567890',
        shopifyReturnId: '987654321',
        returnCaseId: '6b2e41001122334455667700',
        replacementFor: null,
        bookingStatus: 'booked',
        mappedBookingStatus: 'BOOKED',
        courier: { code: 'shadowfax', name: 'Shadowfax Reverse QC' },
        awb: 'SFX987654321',
        labelUrl: null,
        trackingUrl: 'https://megaship.megascale.co.in/track-orders/SFX987654321',
        shipmentStatus: 'pickup_scheduled',
        mappedShipmentStatus: 'PICKUP_SCHEDULED',
        financeStatus: 'posted',
      },
    },
  },

  'book-exchange': {
    id: 'book-exchange',
    group: 'Endpoints Reference',
    title: 'Book Exchange Replacement Forward Order — POST /shipments/book',
    subtitle: 'Call POST /shipments/book with exchangeReturnReference linked to the earlier "exchange" reverse booking.',
    bullets: [
      {
        label: 'exchangeReturnReference',
        text: 'Exact externalReference from Step 4.4 ("SD-RET-10042").',
      },
      {
        label: 'shopifyOrderId',
        text: 'Must be a different order ID from the original order (409 INVALID_EXCHANGE_LINK otherwise).',
      },
    ],
    tables: [
      {
        heading: 'Exchange-Specific Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [
            { param: 'exchangeReturnReference', type: 'string' },
            'Exchange only',
            'Exact externalReference of the earlier "exchange" reverse booking.',
          ],
          [
            { param: 'shopifyOrderId', type: 'string' },
            'True',
            'Must be a different order ID from the original order (409 INVALID_EXCHANGE_LINK otherwise).',
          ],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'POST',
          path: '/shipments/book',
          timeoutMs: 50000,
          body: {
            externalReference: 'SD-EXCH-10042',
            exchangeReturnReference: 'SD-RET-10042',
            shopifyOrderId: 'gid://shopify/Order/9999999999',
            warehouseId: '<WAREHOUSE_OBJECT_ID>',
            parcel: { weight: 1.0, length: 20, breadth: 15, height: 10 },
            paymentMode: 'prepaid',
            codAmount: 0,
          },
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/shipments/book`,
      },
    ],
    response: {
      statusLabel: '201 Created',
      body: {
        bookingId: '6b2e42001122334455667799',
        externalReference: 'SD-EXCH-FWD-10042',
        direction: 'forward',
        shopifyOrderId: '1234567999',
        replacementFor: '6b2e41001122334455667788',
        bookingStatus: 'booked',
        mappedBookingStatus: 'BOOKED',
        courier: { code: 'shadowfax', name: 'Shadowfax' },
        awb: 'SF45734055111',
        labelUrl: null,
        trackingUrl: 'https://megaship.megascale.co.in/track-orders/SF45734055111',
        shipmentStatus: 'pickup_scheduled',
        mappedShipmentStatus: 'PICKUP_SCHEDULED',
        financeStatus: 'posted',
      },
    },
  },

  'get-booking': {
    id: 'get-booking',
    group: 'Endpoints Reference',
    title: 'Get Booking Status — GET /bookings/:bookingId',
    subtitle:
      'Returns current bookingStatus, mappedBookingStatus, courier, awb, trackingUrl, mappedShipmentStatus, financeStatus, issue, and issueMessage.',
    bullets: [
      { label: 'Typical Latency', text: '40ms – 150ms (Recommended client timeout: >= 10s).' },
      { label: 'Behavior', text: 'Reads MongoDB + reconciles pending bookings.' },
    ],
    tables: [
      {
        heading: 'Path Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [[{ param: 'bookingId', type: 'string' }, 'True', 'MegaShip\'s unique booking ID returned on booking creation.']],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'GET',
          path: '/bookings/:bookingId',
          timeoutMs: 10000,
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/bookings/:bookingId`,
      },
    ],
    response: {
      statusLabel: '200 OK',
      body: {
        bookingId: '6b2e3c440b9410f8355cf436',
        externalReference: 'SD-ORDER-10042',
        direction: 'forward',
        bookingStatus: 'booked',
        mappedBookingStatus: 'BOOKED',
        courier: { code: 'shadowfax', name: 'Shadowfax' },
        awb: 'SF45734054578',
        labelUrl: null,
        trackingUrl: 'https://megaship.megascale.co.in/track-orders/SF45734054578',
        shipmentStatus: 'in_transit',
        mappedShipmentStatus: 'IN_TRANSIT',
        financeStatus: 'posted',
        issue: null,
        issueMessage: null,
      },
    },
  },

  'get-tracking': {
    id: 'get-tracking',
    group: 'Endpoints Reference',
    title: 'Get Tracking Scans — GET /bookings/:bookingId/tracking',
    subtitle:
      'Returns 25 scan events per page sorted newest-first (events: [{ eventAt, status, mappedStatus, location }], nextCursor).',
    bullets: [
      { label: 'Typical Latency', text: '40ms – 150ms (Recommended client timeout: >= 10s).' },
      { label: 'Behavior', text: 'Reads saved scans from MongoDB (zero courier API load).' },
    ],
    tables: [
      {
        heading: 'Path & Query Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [{ param: 'bookingId', type: 'string' }, 'True', 'MegaShip\'s unique booking ID.'],
          [{ param: 'cursor', type: 'string' }, 'False', 'Pagination cursor (nextCursor) for fetching the next 25 scan events.'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'GET',
          path: '/bookings/:bookingId/tracking?cursor=<nextCursor>',
          timeoutMs: 10000,
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/bookings/:bookingId/tracking?cursor=<nextCursor>`,
      },
    ],
    response: {
      statusLabel: '200 OK',
      body: {
        bookingId: '6b2e3c440b9410f8355cf436',
        awb: 'SF45734054578',
        shipmentStatus: 'in_transit',
        mappedShipmentStatus: 'IN_TRANSIT',
        lastEventAt: '2026-12-28T10:15:00.000Z',
        events: [
          {
            eventAt: '2026-12-28T10:15:00.000Z',
            status: 'in_transit',
            mappedStatus: 'IN_TRANSIT',
            location: 'Bengaluru Hub',
          },
          {
            eventAt: '2026-12-28T06:40:00.000Z',
            status: 'picked_up',
            mappedStatus: 'PICKED_UP',
            location: 'Surat Hub',
          },
        ],
        nextCursor: null,
      },
    },
  },

  'cancel-booking': {
    id: 'cancel-booking',
    group: 'Endpoints Reference',
    title: 'Cancel Booking — POST /bookings/:bookingId/cancel',
    subtitle:
      'Executes courier cancellation and wallet refund inline. Re-calling after "rejected" retries the cancellation.',
    bullets: [
      { label: '200 OK', text: 'bookingStatus: "cancelled", cancellationStatus: "confirmed", financeStatus: "refunded".' },
      { label: '422 Unprocessable', text: 'cancellationStatus: "rejected". Re-calling after "rejected" retries the cancellation.' },
    ],
    tables: [
      {
        heading: 'Request Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [{ param: 'bookingId', type: 'string' }, 'True', 'Path parameter: MegaShip\'s unique booking ID.'],
          [{ param: 'reason', type: 'string' }, 'True', 'Non-empty string, max 500 chars.'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'POST',
          path: '/bookings/:bookingId/cancel',
          timeoutMs: 20000,
          body: { reason: 'Customer requested cancellation' },
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/bookings/:bookingId/cancel`,
      },
    ],
    response: {
      statusLabel: '200 OK',
      body: {
        bookingId: '6b2e3c440b9410f8355cf436',
        externalReference: 'SD-ORDER-10042',
        bookingStatus: 'cancelled',
        mappedBookingStatus: 'CANCELLED',
        cancellationStatus: 'confirmed',
        cancellationReference: 'SD-6b2e3c440b9410f8355cf436-C',
        awb: 'SF45734054578',
        shipmentStatus: 'cancelled',
        mappedShipmentStatus: 'CANCELLED',
        financeStatus: 'refunded',
        issue: null,
        issueMessage: null,
      },
    },
  },

  'cancel-bulk': {
    id: 'cancel-bulk',
    group: 'Endpoints Reference',
    title: 'Bulk Cancel Bookings — POST /bookings/cancel-bulk',
    subtitle:
      'Accepts 1–50 items via { "reason": "...", "bookingIds": ["..."] } or { "bookings": [{ "bookingId": "...", "reason": "..." }] }. Returns { total, cancelledCount, failedCount, pendingCount, results }.',
    bullets: [
      { label: 'Batch Size', text: '1–50 items per call.' },
      { label: 'Typical Latency', text: '0.5s – 2s × N items (Recommended client timeout: >= 90s).' },
    ],
    tables: [
      {
        heading: 'Request Parameters',
        columns: ['PARAMETERS', 'MANDATORY', 'DESCRIPTION'],
        rows: [
          [{ param: 'reason', type: 'string' }, 'Conditional', 'Shared cancellation reason when using bookingIds array.'],
          [{ param: 'bookingIds', type: 'array' }, 'Conditional', 'Array of 1–50 bookingId strings.'],
          [{ param: 'bookings', type: 'array' }, 'Conditional', 'Array of 1–50 { bookingId, reason } objects.'],
        ],
      },
    ],
    codeBoxes: [
      {
        title: 'Request',
        snippets: buildSnippets({
          method: 'POST',
          path: '/bookings/cancel-bulk',
          timeoutMs: 90000,
          body: {
            reason: 'Customer requested cancellation',
            bookingIds: ['<BOOKING_ID_1>', '<BOOKING_ID_2>'],
          },
        }),
      },
    ],
    urls: [
      {
        title: 'Endpoint URL',
        url: `${BASE_URL}/bookings/cancel-bulk`,
      },
    ],
    response: {
      statusLabel: '200 OK',
      body: {
        total: 2,
        cancelledCount: 2,
        failedCount: 0,
        pendingCount: 0,
        results: [
          {
            index: 0,
            bookingId: '6b2e3c440b9410f8355cf436',
            httpStatus: 200,
            bookingStatus: 'cancelled',
            cancellationStatus: 'confirmed',
            financeStatus: 'refunded',
          },
          {
            index: 1,
            bookingId: '6b2e3e48d911ff9d3be456e8',
            httpStatus: 200,
            bookingStatus: 'cancelled',
            cancellationStatus: 'confirmed',
            financeStatus: 'refunded',
          },
        ],
      },
    },
  },

  webhook: {
    id: 'webhook',
    group: 'Appendix',
    title: 'Outbound Tracking Webhook (tracking.updated)',
    subtitle:
      'Background dispatcher runs every 2 minutes (SHIPDELIGHT_WEBHOOK_INTERVAL_MS=120000) for active bookings and pushes POST to your webhookUrl only when mappedShipmentStatus or eventAt changes.',
    bullets: [
      {
        label: 'Stop Condition',
        text: 'Stops after DELIVERED, CANCELLED, or RTO_DELIVERED.',
      },
      {
        label: 'Delivery & Retry',
        text: 'MegaShip waits up to 10s and expects an HTTP 2xx (200–299) response. If your endpoint returns non-2xx or times out, MegaShip logs lastWebhookError and automatically retries on the next 2-minute cycle.',
      },
      {
        label: 'Content-Type',
        text: 'application/json',
      },
      {
        label: 'X-Megaship-Event',
        text: 'tracking.updated (tracking.test for Admin test pings)',
      },
      {
        label: 'X-Megaship-Signature',
        text: 'sha256=<HMAC_SHA256_HEX> (present if a webhook secret is configured)',
      },
    ],
    codeBoxes: [
      {
        title: 'Payload (tracking.updated)',
        fixedCode: JSON.stringify(
          {
            event: 'tracking.updated',
            timestamp: '2026-12-28T10:15:00.000Z',
            bookingId: '6b2e3c440b9410f8355cf436',
            externalReference: 'SD-ORDER-10042',
            direction: 'forward',
            shopifyOrderId: '1234567890',
            shopifyReturnId: null,
            awb: 'SF45734054578',
            courier: { code: 'shadowfax', name: 'Shadowfax' },
            shipmentStatus: 'in_transit',
            mappedShipmentStatus: 'IN_TRANSIT',
            eventAt: '2026-12-28T10:12:00.000Z',
            location: 'Bengaluru Hub',
            description: 'Shipment reached destination hub',
          },
          null,
          2,
        ),
      },
      {
        title: 'Test Ping Payload (tracking.test)',
        fixedCode: JSON.stringify(
          {
            event: 'tracking.test',
            timestamp: '2026-12-28T10:00:00.000Z',
            merchantId: '6a3f876e32d21dcd04898bd8',
            message: 'ShipDelight tracking webhook test from MegaShip.',
          },
          null,
          2,
        ),
      },
      {
        title: 'Signature Verification (Node.js)',
        fixedCode: `import crypto from "node:crypto";\n\nconst expected =\n  "sha256=" +\n  crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex");\n\nconst isValid = crypto.timingSafeEqual(\n  Buffer.from(signatureHeader),\n  Buffer.from(expected)\n);`,
      },
    ],
  },

  errors: {
    id: 'errors',
    group: 'Appendix',
    title: 'Validation Rules & Error Codes',
    subtitle: 'Field-level validation constraints and HTTP status codes returned by the MegaShip × ShipDelight API.',
    bullets: [
      { label: 'shopifyOrderId', text: 'Numeric string or gid://shopify/Order/<digits>.' },
      { label: 'warehouseId', text: '24-char MongoDB ObjectId of an active warehouse.' },
      { label: 'phone', text: 'Valid 10-digit Indian mobile number (avoid dummy numbers like 9876543210 / 9999999999).' },
      { label: 'pincode', text: '6-digit Indian pincode.' },
      { label: 'paymentMode / codAmount', text: '0 for prepaid, > 0 (matching totalPrice) for cod.' },
      { label: 'parcel', text: 'weight (kg), length/breadth/height (cm), all > 0.' },
    ],
    tables: [
      {
        heading: 'HTTP Error Codes',
        columns: ['HTTP', 'CODE', 'MEANING'],
        rows: [
          ['400', { param: 'INVALID_BOOKING_REQUEST' }, 'Invalid/missing field or unknown key.'],
          ['401', { param: 'INVALID_CONNECTOR_CREDENTIAL' }, 'Missing, invalid, or revoked Bearer sd_... token.'],
          ['403', { param: 'SHIPDELIGHT_ACCESS_DENIED / INVALID_IP' }, 'Connector disabled or IP not whitelisted.'],
          ['404', { param: 'ORDER_OR_WAREHOUSE_NOT_FOUND / BOOKING_NOT_FOUND' }, 'Missing/cancelled order, inactive warehouse, or invalid bookingId.'],
          ['409', { param: 'BOOKING_REFERENCE_CONFLICT / INVALID_EXCHANGE_LINK' }, 'Duplicate reference/order with changed details, or invalid exchange link.'],
          ['422', { param: 'BOOKING_FAILED / COURIER_REJECTED_CANCELLATION' }, 'Courier rejected booking/cancellation (see issueMessage).'],
          ['429', { param: 'SHIPDELIGHT_RATE_LIMITED' }, 'Rate limit exceeded (90/min per token, 300/min per IP).'],
        ],
      },
    ],
  },

  variables: {
    id: 'variables',
    group: 'Appendix',
    title: 'Request & Response Variable Reference',
    subtitle: 'Complete reference of request variables (what to send & why) and response variables (what MegaShip returns).',
    tables: [
      {
        heading: 'Key Request Variables (What to Send & Why)',
        columns: ['VARIABLE', 'DIRECTION', 'REQUIRED', 'WHAT IT DOES'],
        rows: [
          [{ param: 'externalReference' }, 'Both', 'Yes', 'Your unique ShipDelight booking/return ID (used for idempotency & exchange linking).'],
          [{ param: 'shopifyOrderId' }, 'Both', 'Yes', 'Shopify Order ID ("1234567890" or "gid://shopify/Order/1234567890").'],
          [{ param: 'orderNumber' }, 'Forward', 'No', 'Visible order number from your store platform (e.g., Shopify, WooCommerce — such as "#10042"); defaults to SD-<shopifyOrderId> if omitted.'],
          [{ param: 'warehouseId' }, 'Both', 'Yes', '24-char MegaShip warehouse ID (provided by MegaShip during onboarding).'],
          [{ param: 'parcel' }, 'Both', 'Yes', '{ weight (kg), length (cm), breadth (cm), height (cm) } — all numbers > 0.'],
          [{ param: 'paymentMode' }, 'Forward', 'Yes', '"prepaid" or "cod".'],
          [{ param: 'codAmount' }, 'Forward', 'Yes', '0 for "prepaid"; > 0 (must match totalPrice) for "cod".'],
          [{ param: 'customer' }, 'Forward', 'Conditional', '{ name, phone, email } — required if the order is not already synced in MegaShip.'],
          [{ param: 'deliveryAddress' }, 'Forward', 'Conditional', '{ name, phone, address1, address2, city, state, pincode }.'],
          [{ param: 'pickupAddress' }, 'Reverse', 'Yes', 'Customer doorstep pickup address { name, phone, address1, address2, city, state, pincode }.'],
          [{ param: 'items[]' }, 'Both', 'Reverse: Yes', 'Forward: { lineItemId, title, sku, hsn, quantity, price }. Reverse: { lineItemId, quantity, reason, image }.'],
          [{ param: 'qcRequired' }, 'Reverse', 'Yes', 'true to enable rider Doorstep Quality Check; false for standard pickup.'],
          [{ param: 'resolution' }, 'Reverse', 'Yes', '"refund" or "exchange".'],
          [{ param: 'exchangeReturnReference' }, 'Forward', 'Exchange only', 'Exact externalReference of the earlier "exchange" reverse booking.'],
          [{ param: 'shopifyReturnId' }, 'Reverse', 'No', 'Optional Shopify Return ID (gid://shopify/Return/...).'],
        ],
      },
      {
        heading: 'Key Response Variables (What MegaShip Returns)',
        columns: ['VARIABLE', 'TYPE', 'MEANING'],
        rows: [
          [{ param: 'bookingId' }, 'string', 'MegaShip\'s unique booking ID (use for GET /bookings/:id, /tracking, and /cancel).'],
          [{ param: 'bookingStatus' }, 'string', '"booked", "needs_review", "cancelled", "queued", "courier_check_pending", etc.'],
          [{ param: 'mappedBookingStatus' }, 'string', 'Normalized status: BOOKED, BOOKING_FAILED_REVIEW, BOOKING_IN_PROGRESS, CANCELLED, etc.'],
          [{ param: 'courier' }, 'object | null', '{ code, name } of the assigned courier partner (e.g. { code: "shadowfax", name: "Shadowfax" }).'],
          [{ param: 'awb' }, 'string | null', 'Assigned courier tracking number / AWB.'],
          [{ param: 'trackingUrl' }, 'string | null', 'Public MegaShip tracking page URL.'],
          [{ param: 'labelUrl' }, 'null', 'Always null (not exposed via API).'],
          [{ param: 'shipmentStatus / mappedShipmentStatus' }, 'string | null', 'Current shipment status (PICKUP_SCHEDULED, IN_TRANSIT, DELIVERED, etc.).'],
          [{ param: 'financeStatus' }, 'string | null', 'Wallet state: "posted", "refunded", or "not_required".'],
          [{ param: 'cancellationStatus' }, 'string | null', '"confirmed", "rejected", "pending", or null.'],
          [{ param: 'issue / issueMessage' }, 'string | null', 'Machine error code + human-readable courier/validation reason when failed.'],
        ],
      },
    ],
  },

  examples: {
    id: 'examples',
    group: 'Appendix',
    title: 'Multi-Language Code Examples (cURL · JavaScript · Python)',
    subtitle: 'End-to-end integration examples for booking a forward shipment, fetching tracking scans, and cancelling a booking.',
    bullets: [
      { label: 'Option 1', text: 'cURL — Book Forward Shipment' },
      { label: 'Option 2', text: 'JavaScript (fetch / Node.js) — Book, Track, and Cancel' },
      { label: 'Option 3', text: 'Python (requests) — Book, Track, and Cancel' },
    ],
    codeBoxes: [
      {
        title: 'End-to-End Integration',
        snippets: {
          'shell-curl': `curl -X POST "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight/shipments/book" \\
  -H "Authorization: Bearer <TOKEN>" \\
  -H "Content-Type: application/json" \\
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
  }'`,
          'javascript-fetch': `const BASE_URL =
  "https://app-megaship.megascale.co.in/backend/api/integrations/shipdelight";
const HEADERS = {
  Authorization: "Bearer <TOKEN>",
  "Content-Type": "application/json",
};

// 1. Book Forward Shipment
const bookRes = await fetch(\`\${BASE_URL}/shipments/book\`, {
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
  \`\${BASE_URL}/bookings/\${booking.bookingId}/tracking\`,
  { headers: HEADERS }
);
console.log(await trackRes.json());

// 3. Cancel Booking
const cancelRes = await fetch(
  \`\${BASE_URL}/bookings/\${booking.bookingId}/cancel\`,
  {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ reason: "Customer requested cancellation" }),
  }
);
console.log(await cancelRes.json());`,
          'python-requests': `import requests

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
print(cancel_res.status_code, cancel_res.json())`,
        },
      },
    ],
    urls: [
      {
        title: 'Production Base URL',
        url: BASE_URL,
      },
    ],
  },

  'status-mapper': {
    id: 'status-mapper',
    group: 'Appendix',
    title: 'Status Mapper Reference (MegaShip → ShipDelight)',
    subtitle:
      'Use mappedShipmentStatus (returned in GET /bookings/:id, GET /bookings/:id/tracking, and tracking.updated webhooks) and mappedBookingStatus to sync statuses directly into ShipDelight.',
    tables: [
      {
        heading: 'Shipment Tracking Status Map (shipmentStatus → mappedShipmentStatus)',
        columns: ['MEGASHIP SHIPMENTSTATUS', 'MAPPEDSHIPMENTSTATUS', 'DESCRIPTION'],
        rows: [
          ['created, pending, processing, awb_assigned, awb_generated', { param: 'MANIFESTED' }, 'Order manifested / AWB assigned'],
          ['ready_for_pickup, pickup_pending, pickup_scheduled', { param: 'PICKUP_SCHEDULED' }, 'Pickup scheduled with courier'],
          ['not_picked', { param: 'PICKUP_PENDING' }, 'Pickup attempted / pending re-pickup'],
          ['picked_up', { param: 'PICKED_UP' }, 'Shipment picked up from origin'],
          ['shipped, arrived, in_transit', { param: 'IN_TRANSIT' }, 'In transit between hubs'],
          ['out_for_delivery', { param: 'OUT_FOR_DELIVERY' }, 'Out for final delivery'],
          ['delivered', { param: 'DELIVERED' }, 'Delivered (terminal)'],
          ['undelivered, ndr_raised, need_attention, reattempt_delivery', { param: 'NDR' }, 'Delivery failed / NDR action needed'],
          ['rto_initiated', { param: 'RTO_INITIATED' }, 'Return-to-origin initiated'],
          ['rto_in_transit, rto_need_attention', { param: 'RTO_IN_TRANSIT' }, 'Returning to origin warehouse'],
          ['rto_delivered', { param: 'RTO_DELIVERED' }, 'Returned to origin warehouse (terminal)'],
          ['cancelled, rto_cancelled, rejected', { param: 'CANCELLED' }, 'Cancelled (terminal)'],
          ['lost, damaged', { param: 'LOST' }, 'Lost or damaged in transit'],
        ],
      },
      {
        heading: 'Booking Status Map (bookingStatus → mappedBookingStatus)',
        columns: ['MEGASHIP BOOKINGSTATUS', 'MAPPEDBOOKINGSTATUS'],
        rows: [
          ['queued, dispatching, courier_check_pending', { param: 'BOOKING_IN_PROGRESS' }],
          ['booked', { param: 'BOOKED' }],
          ['needs_review', { param: 'BOOKING_FAILED_REVIEW' }],
          ['cancellation_queued, cancelling, cancellation_pending', { param: 'CANCELLATION_PENDING' }],
          ['cancellation_review', { param: 'CANCELLATION_NEEDS_REVIEW' }],
          ['cancelled', { param: 'CANCELLED' }],
        ],
      },
    ],
  },
};
