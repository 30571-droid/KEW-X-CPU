# KEW X CPU Security Specification (Phase 0)

## 1. Data Invariants
1. **Global Default Deny**: Any path not explicitly permitted is denied by default (`match /{document=**} { allow read, write: if false; }`).
2. **Product Catalog Integrity**: Public visitors may browse `/products`, while only verified Administrators (`isAdmin()`) may create, update, or delete products. All string lengths, integers (`price >= 1`, `stock >= 0`), and `updatedAt == request.time` are enforced.
3. **Order Ownership & PII Isolation**: An Order (`/orders/{orderId}`) contains customer PII (`customerName`, `customerPhone`, `shippingAddress`, `postalCode`) and can only be read (`get`/`list`) by its authenticated creator (`customerUid == request.auth.uid`) or an Administrator. On creation, `status` must equal `'Pending'`, `total == subtotal + shippingFee`, and `createdAt == request.time`.
4. **Line-Item Subcollection Sync**: Line items under `/orders/{orderId}/items/{itemId}` validate parent ownership via `get(...)` / `getAfter(...)` and cannot exist without a parent Order owned by the caller.
5. **User Profile PII Split**: `/users/{userId}` holds non-PII display data with immutable `role: 'customer'` (`diff().affectedKeys().hasOnly(['displayName'])`), while PII (`email`, `phone`, `defaultAddress`, `postalCode`) is strictly isolated in `/users/{userId}/private/info`.
6. **Admin Escalation Prevention**: `/admins/{adminId}` is never writable from client SDKs, and `request.auth.token.email_verified == true` is required for all authenticated writes and admin email checks.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: Caller sets email claim without `email_verified: true` to write `/products/gpu-1` -> **DENIED**.
2. **Product Ghost Field Injection**: Caller includes `isDiscountedByHacker: true` in `/products/{id}` -> **DENIED** (`hasOnly` check rejects extra keys).
3. **Negative Product Price / Stock Poisoning**: Caller submits `price: -500` or `stock: -1` -> **DENIED**.
4. **Order Identity Spoofing**: Authenticated user A submits Order with `customerUid: "user_B"` -> **DENIED**.
5. **Order Status Shortcutting**: Customer creates an Order directly with `status: "Paid"` or `"Completed"` -> **DENIED** (`status == 'Pending'` on create).
6. **Order Total Arithmetic Tampering**: Customer submits `subtotal: 15000, shippingFee: 0, total: 1` -> **DENIED** (`total == subtotal + shippingFee`).
7. **Timestamp Forgery**: Client passes a backdated `createdAt` or `updatedAt` instead of `request.time` -> **DENIED**.
8. **ID Poisoning (Denial of Wallet)**: Caller targets `/products/` with a 1,500-character ID or invalid characters (`../etc`) -> **DENIED** (`isValidId()` regex + `size() <= 128`).
9. **Blanket Order List Scraping**: Non-admin authenticated user runs `list` on `/orders` without `where('customerUid', '==', uid)` -> **DENIED** (`allow list` checks `existing().customerUid == request.auth.uid || isAdmin()`).
10. **Customer Self-Escalation to Admin**: Normal user writes `/users/{uid}` with `role: "admin"` or writes `/admins/{uid}` -> **DENIED**.
11. **Terminal Order Mutation by Non-Admin**: Non-admin tries to update an Order after creation -> **DENIED**.
12. **Orphaned Order Line-Item**: Caller creates `/orders/fake-order/items/item-1` without an atomic parent order owned by caller -> **DENIED** (`getAfter` parent verification fails).
