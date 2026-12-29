/**
 * Security rules verification checklist for Dhanush Tuition Center Firestore rules.
 * Run against Firebase Emulator with @firebase/rules-unit-testing if installed locally:
 *
 * Covered Dirty Dozen invariants from /security_spec.md:
 * 1. Unauthenticated read of /attendance/{id} -> DENY
 * 2. Non-admin Google user reading /attendance/{id} -> DENY
 * 3. Unverified admin email (email_verified: false) writing /attendance/{id} -> DENY
 * 4. Extra field injection on /attendance/{id} -> DENY (hasOnly)
 * 5. Invalid status enum ("Late") on /attendance/{id} -> DENY
 * 6. Malformed date format ("28-12-2026") on /attendance/{id} -> DENY
 * 7. Spoofed markedByUid != request.auth.uid -> DENY
 * 8. Forged updatedAt != request.time -> DENY
 * 9. Update/delete on immutable /attendanceEditHistory/{id} -> DENY
 * 10. Oversized note (> 200 chars) on /attendance/{id} -> DENY
 * 11. Oversized or non-JSON Cloud Storage upload -> DENY (storage.rules)
 * 12. Arbitrary unmatched path /secretCollection/doc1 -> DENY (catch-all)
 */

export const FIRESTORE_RULES_CHECKLIST = [
  'rules_version = 2 enforced',
  'isAdmin verifies email_verified == true OR /admins/{uid} doc',
  'Default deny catch-all at /{document=**}',
  'attendanceEditHistory & attendanceBackups are immutable (no update/delete)',
  'All strings bounded with .size() and dates validated with ISO regex',
  'markedByUid / editedByUid / createdByUid bound to request.auth.uid',
  'updatedAt / editedAt / createdAt bound to request.time',
] as const;
