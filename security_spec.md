# Security Specification — EgeOto Radar

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`settings`, `listings`) belongs strictly to `request.auth.uid == userId`.
2. Users must have `request.auth.token.email_verified == true` for all reads and writes.
3. `ownerId` (or `uid` on `/users/{userId}`) must match `request.auth.uid` on creation and remain immutable on updates.
4. `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on both creation and updates.
5. Every string has strict `.size()` bounds and arrays (`targetCities`, `pros`, `cons`) are strictly bounded (`<= 10` items).
6. Document IDs (`userId`, `settingId`, `listingId`) must pass `^[a-zA-Z0-9_\-]+$` and `<= 128` characters.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1/listings/l1`.
2. Unverified email (`email_verified: false`) attempting write to `/users/u1/listings/l1`.
3. Cross-user read: `u2` attempting `get` or `list` on `/users/u1/listings`.
4. Identity spoofing: `u1` creating `/users/u1/listings/l1` with `ownerId: "u2"`.
5. Shadow field injection: `u1` adding `"isAdmin": true` on create/update of `/users/u1`.
6. Timestamp tampering: `u1` sending client timestamp for `createdAt` instead of `request.time`.
7. Immortality bypass: `u1` modifying `createdAt` or `ownerId` on update.
8. ID poisoning: `u1` targeting a 200-char or symbol-injected document ID.
9. Oversized string DoS: `u1` writing 5000 chars into `personalNote` (max 1500).
10. Unbounded array DoS: `u1` writing 50 items into `pros` (max 10).
11. Invalid enum poisoning: `u1` setting `platform: "hacked"` or `watchStatus: "admin"`.
12. Negative/absurd numeric poisoning: `u1` setting `scoreTotal: 999` or `price: -500`.
