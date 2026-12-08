# trip-planner (מסלול)

Hebrew RTL trip-planner PWA for iPhone home screen. See README.md for structure.

- Talk to the user in Hebrew. UI text is Hebrew.
- `src/domain/schema.ts` is the data contract. Any field change must update the edit forms (`src/views/editors.ts`), `docs/sample-trip.json` and the tests together.
- Domain code (`src/domain`) stays pure (no DOM) and tested. Run `npm test` and `npm run build` before saying something works.
- Never store or trust unverified coordinates as accurate. Pins have `verified`.
- Trip text goes into innerHTML only through `esc()`.
- Preview: launch config "trip-planner" (port 5185) in the parent folder's `.claude/launch.json`.
- Sharing writes to the REAL travel-wallet Firebase project. Test sync logic with the fake transport in tests/sync.test.ts; a live test leaves undeletable (encrypted) docs.
- "My devices" (src/sync/library.ts) holds every trip's keys; a device link (`#link=`) is full access: only ever offered to the user for their own devices.
- Never weaken signing/encryption in src/sync/keys.ts; a view link must never carry the private key (d).
