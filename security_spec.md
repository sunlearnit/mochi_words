# MochiWords Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `users/{userId}`, `decks/{deckId}`, `decks/{deckId}/cards/{cardId}`, and `quizAttempts/{attemptId}` is private to its verified owner (`request.auth.uid`) with `request.auth.token.email_verified == true`.
2. **Master Gate Relational Sync**: A card in `decks/{deckId}/cards/{cardId}` can only be read, created, updated, or deleted if its parent `decks/{deckId}` exists and belongs to `request.auth.uid`, and `card.deckId == deckId`.
3. **Referential Integrity on Quiz Attempts**: A `quizAttempts/{attemptId}` record can only be created for an existing deck owned by `request.auth.uid`, and is immutable after creation (`allow update: if false`).
4. **Immutable Ownership & Temporal Integrity**: `ownerId`, `userId`, `deckId`, and `createdAt` can never be altered after creation. `createdAt` and `updatedAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on updates.
5. **Bounded Sizes & Arrays**: Every string and array enforces strict blueprint `maxLength` / `.size()` limits to prevent storage exhaustion.
6. **Zero PII Exposure**: `users/{userId}` stores no email, phone, or address fields, and is readable only by its owner.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Write**: Authenticated token with `email_verified: false` attempts to create a deck. -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Create**: User A attempts to create a deck with `ownerId: "user-b"`. -> `PERMISSION_DENIED`.
3. **Shadow Field Injection (Create)**: User A creates a deck with an undocumented ghost field `isAdmin: true`. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (Update)**: User A updates a deck with `affectedKeys` including `ownerId` or `isPro: true`. -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: User A creates a deck with a backdated `createdAt` timestamp instead of `request.time`. -> `PERMISSION_DENIED`.
6. **Oversized Document ID Poisoning**: User A tries to create `/decks/<200-char-invalid-id>` with illegal characters. -> `PERMISSION_DENIED`.
7. **Orphaned Card Creation**: User A tries to create a card inside `/decks/nonexistent-deck/cards/card1`. -> `PERMISSION_DENIED`.
8. **Cross-Owner Subcollection Access**: User B tries to read or create a card inside User A's deck. -> `PERMISSION_DENIED`.
9. **Deck ID Mismatch**: User A tries to create a card at `/decks/deckA/cards/c1` whose payload has `deckId: "deckB"`. -> `PERMISSION_DENIED`.
10. **Unbounded Array / Value Poisoning**: User A tries to create a card with 20 synonyms or a 10KB definition string. -> `PERMISSION_DENIED`.
11. **Quiz Attempt Tampering (Terminal State)**: User A attempts to update `score` on an existing `quizAttempts/{id}` document. -> `PERMISSION_DENIED`.
12. **Blanket Collection Scraping**: User B attempts an unscoped `list` query on `/decks` or `/quizAttempts` without matching `ownerId == request.auth.uid`. -> `PERMISSION_DENIED`.
