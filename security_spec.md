# Security Specification — Dhanush Tuition Center Smart Attendance

## 1. Access Control Model & Roles
- **Primary Admin / Teacher**: Verified Firebase Auth user with `email_verified == true` and `email` in `['tanmoydeka2026@gmail.com', 'dekatanmoy2007@gmail.com']`, OR whose UID exists in `/admins/{uid}`.
- **Students & Unauthenticated Users**:
  - Students authenticate through the PostgreSQL session API (`/api/student/attendance`), which strictly scopes queries to `req.student.id` and rejects `POST`/`PUT`/`DELETE` with `403 Forbidden`.
  - Students and anonymous clients have **zero** direct Firestore or Cloud Storage access to prevent cross-student enumeration or unauthorized edits.

## 2. Core Invariants
1. **Default Deny**: Any unmatched Firestore or Storage path denies `read` and `write`.
2. **Verified Admin Only**: Direct Firestore writes to `attendance`, `attendanceEditHistory`, and `attendanceBackups` require `isAdmin()`, enforcing `email_verified == true` for email-based checks.
3. **Immutable Audit Logs**: `attendanceEditHistory` and `attendanceBackups` forbid `update` and `delete` (`allow update, delete: if false;`) so historical edit records cannot be tampered with.
4. **Strict Field Schemas**: Every create/update validates `hasAll`, `hasOnly`, primitive types, string length caps (`.size()`), regex date format (`^\d{4}-\d{2}-\d{2}$`), allowed enums (`Present|Absent`, `marked|edited|deleted`), and server timestamp (`request.time`).
5. **UID Binding**: Writers must stamp their own `request.auth.uid` into `markedByUid`, `editedByUid`, or `createdByUid` and cannot spoof another teacher UID.
6. **Bounded Queries**: Client `onSnapshot` and `getDocs` queries enforce `limit(300)` / `limit(20)`.

## 3. Dirty Dozen Attack Payloads (Must Deny)
1. Unauthenticated read of `/attendance/{id}` -> DENY
2. Signed-in non-admin Google user reading `/attendance/{id}` -> DENY
3. Non-admin with unverified email `tanmoydeka2026@gmail.com` (`email_verified: false`) writing `/attendance/{id}` -> DENY
4. Admin writing `/attendance/{id}` with extra unknown field `isSuper: true` -> DENY (`hasOnly`)
5. Admin writing `/attendance/{id}` with invalid status `"Late"` -> DENY (enum)
6. Admin writing `/attendance/{id}` with malformed date `"28-12-2026"` -> DENY (regex)
7. Admin writing `/attendance/{id}` with spoofed `markedByUid: "other-uid"` -> DENY
8. Admin writing `/attendance/{id}` with forged past `updatedAt` timestamp -> DENY (`request.time`)
9. Admin attempting to `update` or `delete` `/attendanceEditHistory/{id}` -> DENY (immutable)
10. Admin writing oversized `note` (> 200 chars) -> DENY (`.size()`)
11. Admin uploading non-JSON file or > 10MB file to Cloud Storage `/attendance-backups/{uid}/{file}` -> DENY
12. Any read/write to arbitrary collection `/secretCollection/doc1` -> DENY (default catch-all)
