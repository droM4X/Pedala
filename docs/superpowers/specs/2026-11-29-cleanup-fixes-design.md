# 2026-11-29 cleanup batch: six small fixes

## Intent
The owner listed six concrete defects/wishes against the current tree (v0.6.1 tag, one commit after v0.6.0). Each is small; they are collected here so the calls are in one place and correctable.

## Tasks and calls

1. **Default gear.** Add `settings.defaultGear` (default **15**) as a `Free-ride gear` number input in Settings → Basic. It seeds `S.gear` at load and in `resetRide()`, so the next ride starts at 15 until the rider shifts. The SSE relay's initial gear becomes 15 too (the server has no access to a device setting). Existing Click-calibration tests set the gear explicitly and are unaffected.
2. **Settings header.** `lang/hu.js` maps the English source key `Basic` to **`Alapbeállítások`**. The English source stays `Basic`.
3. **Coach API language.** Every field name handed to the coach becomes English, in both the app payload (`index.html`) and the prompt sections / system prompts (`api/coach.js`): `po_minutama` → `per_minute`, `stanje` → `status`, `naziv` → `name`, `datum` → `date`, etc. Athlete-written notes stay verbatim; only Pedala's own keys change.
4. **Backup filename.** `pedala-kopija-…` → `pedala-backup-…`.
5. **Progress spacing.** `#coach-box` gets a bottom margin so the last coach note stops touching the `Last 30 days` box (`#pg-totals`) below it.
6. **Phone page rename.** `gear.html` → `remote.html` everywhere in live code, docs and tests — including the links the QR generator encodes. `/remote.html` goes through the regular login middleware on **both** Docker and Vercel; the old Docker exemption is removed. The `/__remote/*` relay stays unauthenticated because it only carries gear/control state (the phone page is what is gated).

## Constraints / non-goals
- The session cookie is `Secure`, so plain-HTTP LAN access will ask for the login on every load; behind the documented TLS reverse proxy it persists for a year. This is accepted rather than weakening the cookie.
- No compatibility redirect from `/gear.html`: all generated links (QR and copy button) are updated. Historical specs/plans and `.superpowers` diffs are left as records.
- No change to the relay protocol, FIT/ICS metadata, or the coach model/capabilities logic.

## Approaches
In-place edits in the file that already owns each concern; no new modules or shared dictionaries. A shared key dictionary for the coach payload was considered and rejected: there is only one consumer, so it would add indirection without value.
