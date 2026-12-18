# Security Specification & Invariants

## Data Invariants
1. Users can only create and update their own `/users/{userId}` preferences and `/users/{userId}/private/info` with `role == 'user'` unless they are a verified admin.
2. Users cannot escalate their own role in `/users/{userId}/private/info` or create documents in `/admins/{uid}`.
3. Provider API keys are never stored in Firestore; `/providers/{providerId}` stores only non-secret enable/disable state writable exclusively by verified administrators.
4. Video metadata in `/videos/{videoId}` and history logs in `/generationHistory/{entryId}` must bind `ownerId == request.auth.uid`, enforce server timestamp `createdAt == request.time`, and restrict `list` queries to `resource.data.ownerId == request.auth.uid || isAdmin()`.
5. Terminal statuses (`completed`, `failed`, `cancelled`) in `/generationHistory/{entryId}` cannot be mutated by non-admin users after creation.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/u1/private/info` -> `PERMISSION_DENIED`
2. Authenticated non-owner `get` on `/users/otherUser/private/info` -> `PERMISSION_DENIED`
3. Privilege escalation creating `/users/u1/private/info` with `{ role: "admin" }` by non-admin -> `PERMISSION_DENIED`
4. Shadow field injection adding `{ isVerified: true }` on `/videos/v1` create -> `PERMISSION_DENIED`
5. Spoofed `email_verified: false` claiming admin email `dsmanthai26@gmail.com` -> `PERMISSION_DENIED`
6. Oversized document ID (`> 128` chars) in `/videos/{videoId}` -> `PERMISSION_DENIED`
7. Forged `ownerId` (`ownerId: "victim"`) on `/videos/v1` create -> `PERMISSION_DENIED`
8. Client-supplied fake timestamp (`createdAt != request.time`) on `/videos/v1` create -> `PERMISSION_DENIED`
9. Non-admin toggling `/providers/kling` -> `PERMISSION_DENIED`
10. Non-admin mutating `status` on `/generationHistory/h1` -> `PERMISSION_DENIED`
11. Unbounded string (`prompt.size() > 4000`) on `/videos/v1` -> `PERMISSION_DENIED`
12. Blanket list query on `/videos` by unauthenticated caller -> `PERMISSION_DENIED`
