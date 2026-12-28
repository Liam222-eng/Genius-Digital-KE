# Genius Digital Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Master Admin Authority**: Bootstrapped verified owner emails `bonfacenyakundi222@gmail.com`, `geniusdigitalcreatives@gmail.com`, and `geniusdigitalke1@gmail.com` (with `email_verified == true`) or verified active membership in `/admins/{uid}` controls all administrative reads and mutations.
2. **PII Isolation**: `/quotes`, `/enquiries`, `/chatHandoffs`, `/clients`, and `/projects` contain customer personal data (names, emails, phones) or internal admin notes. Only verified admins may `get`, `list`, `update`, or `delete` them.
3. **Passwordless Capability Access (`/portalSpaces/{tokenHash}`)**:
   - No client registration, login, or passwords exist.
   - Each project link uses a 256-bit cryptographically random token (`crypto.getRandomValues`). Only its 64-char lowercase hex SHA-256 digest is stored as the document ID (`^[a-f0-9]{64}$`).
   - `allow list: if false` on `/portalSpaces` prevents enumeration of any client or project.
   - Revocation flips `active: false` on `/portalSpaces/{tokenHash}`, synchronously denying reads and writes across the parent doc and ALL subcollections via `portalIsActive(tokenHash)`.
4. **Least-Privilege Client Actions**:
   - Clients CANNOT modify project status, progress percentage, milestones, updates, invoices, payments, or files.
   - On `quotations`, active token holders may ONLY transition `status` from `'Sent to Customer'` to `'Accepted'` or `'Declined'` (recording `clientDecisionAt == request.time` and optional `clientDecisionNote`).
   - On `files` and `fileContents`, clients may ONLY read records where `approvedForClient == true`.
   - On `messages`, clients may ONLY `create` messages with `sender == 'client'` and `createdAt == request.time` (no admin impersonation, editing, or deletion).
5. **Payment Verification Integrity**: Only verified admins (or future server-verified M-Pesa webhooks) can create or update `/payments` or mark an invoice `'Paid'`.
6. **Immutable Audit Trail**: `/auditLogs` is append-only by admins (`actorUid == request.auth.uid`, `createdAt == request.time`). No update or delete is permitted.
7. **Strict Key Allowlists & Volumetric Guards**: Every `create` checks `hasAll` + `hasOnly`, every `update` checks `affectedKeys().hasOnly(...)` and calls `isValid[Entity](incoming())`, and every string/list/number checks bounds.

## 2. Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Quote Shadow Field Injection**: Creating `/quotes/q1` with extra key `"isPaid": true`.
2. **Quote Status Escalation on Create**: Creating `/quotes/q2` with `"status": "Accepted"`.
3. **Unauthenticated Quote/Client/Project Read or List**: Calling `get`/`list` on `/quotes`, `/clients`, or `/projects` without admin auth.
4. **Portal Space Enumeration**: Calling `list` on `/portalSpaces` to discover client links.
5. **Revoked Link Reuse**: Reading `/portalSpaces/{revokedHash}` or any subcollection (`milestones`, `invoices`, `files`, `messages`).
6. **Quotation Price Tampering via Portal Link**: Updating `totalKes` or `selectedServices` on `/portalSpaces/{hash}/quotations/{id}` as a client.
7. **Quotation Re-decision Forgery**: Changing a quotation from `'Accepted'` back to `'Declined'` or modifying a `'Draft'` quote as a client.
8. **Fake Payment Marking**: Creating `/portalSpaces/{hash}/payments/{id}` with `status: 'Verified'` or updating invoice `paymentStatus: 'Paid'` as a client.
9. **Unapproved File Exfiltration**: Reading `/portalSpaces/{hash}/files/{id}` or `fileContents/{id}` where `approvedForClient == false`.
10. **Admin Message Spoofing**: Creating `/portalSpaces/{hash}/messages/{id}` with `sender: 'admin'` as a client.
11. **Project Status Tampering**: Updating `/portalSpaces/{hash}` `progressPct` or `status` as a client.
12. **Audit Log Mutation / Deletion**: Calling `update` or `delete` on `/auditLogs/log1` even as an admin.
13. **Oversized String / Payload Poisoning**: Sending messages > 2500 chars or file payloads > 850000 base64 chars.
14. **ID Poisoning**: Creating docs with invalid IDs or non-64-hex `tokenHash`.
