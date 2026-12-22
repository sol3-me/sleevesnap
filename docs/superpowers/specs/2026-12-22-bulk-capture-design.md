# Bulk capture and review tray

**Status:** approved by Ben 2026-12-22. Depends on live scan limits.

## Why

SleeveSnap is a field guide for records: stand in a shop, look at a sleeve, know whether you own it. That only works once your collection is in the app, and today each record means reopening the camera and waiting. Ben's collection isn't catalogued anywhere, so the camera has to do the work.

**Goals**
- Photograph a crate back to back without waiting for results.
- Approve most of it with one tap.
- Never lose a photo or a paid result once uploaded, even on a new device.

**Not goals:** identifying pressings, adding albums MusicBrainz doesn't have, importing from other services.
**Must not happen:** paying twice to identify one photo; silently adding a wrong album; silently dropping a record.

## Decisions

- **Ben's:** albums, not pressings. MusicBrainz is the only source of truth; Discogs is an outbound link. The tray is saved on the server. Rapid-fire first; spines and floor photos feed the same tray later.
- **Album = MusicBrainz release group.** The app already stores `release_group_id`.
- **Live lookup comes after this.** It can only recognise albums that already have a fingerprint, and bulk capture is what creates them.
- **Special editions:** later, and only where MusicBrainz lists them. Picking a specific release by hand in Discover keeps working.

## Approaches

| Option | For | Against |
|---|---|---|
| **Rapid-fire, one sleeve per photo (chosen)** | Clearest image; handle each record once | One AI call per record |
| Floor layout | Fewer calls | Lay out and pick up everything; smaller sleeves in frame |
| Shelf spines | No handling | Unproven; thin or worn spines |

Where the queue lives: **on the server (chosen)**, because browser storage loses the tray on a wiped or switched device.

## Flow

```
SCAN    [ Check one | Add many ]
        camera stays open · 12 taken · 3 uploading · [Review]

REVIEW  41 ready               [Add all 41]
        ☑ cover  Rated R — Queens of the Stone Age
        6 need a choice        tap the right album, or search
        2 may be owned         [Same album] [Not this one]
        1 not recognised       [Search] [Retake] [Discard]
        20 waiting for scans   photos are safe, scans reset at midnight UTC
```

1. "Check one" is today's scanner. "Add many" keeps the camera open and replaces the 1.4-second snap animation with a short flash.
2. Each photo uploads straight away. The server saves it, then replies. From then on it survives a refresh, wipe or device change.
3. The server identifies photos in the background. You can leave the page.
4. The tray looks the same on any device. A badge on Scan shows what's waiting.
5. "Add all" adds everything ready and still ticked. Items stay until added or discarded.

## Data

New table `capture_items`, one row per **album found**:

`id, user_id, photo_id, photo_url, created_at, updated_at, status, guesses, matched_groups, chosen_group, possible_owned_id, phash, attempts, error`

One row per photo in this version. `photo_id` lets a later floor or shelf photo produce many rows without a schema change. `scan_history` isn't reused because it deletes everything past the newest 50.

| Status | Meaning |
|---|---|
| `queued` | Saved, not yet identified |
| `waiting_for_scans` | Daily limit reached; photo kept |
| `identified` | AI result saved, MusicBrainz lookup still to do |
| `ready` | Confident match |
| `needs_choice` | Matches found, none confident |
| `possibly_owned` | Photo resembles one in the collection |
| `unrecognised` | No usable guess, no match, or not a sleeve |
| `failed` | Technical failure after 3 attempts; can be retried |

Added and discarded rows are deleted.

## Processing

- One in-process worker, one photo at a time, sharing work fairly between users. MusicBrainz allows about one request a second and Discover uses the same queue, so a backlog can delay a search by one lookup, not hundreds.
- Order: photo match (free), limit check, AI, **save the AI result**, MusicBrainz lookup, set status.
- Saving the AI result first means a MusicBrainz failure or restart retries only the free part. A crash during the AI call itself can still cost one repeat.
- On startup, unfinished rows resume.
- Look up the top guess first; try the next two only if it finds nothing.
- **Ready** needs AI confidence of at least 0.85 (the existing "high" tier) **and** a MusicBrainz result whose artist and title match the guess after ignoring case, punctuation and a leading "The". Everything else needs a choice.
- A photo match never adds or drops anything by itself. Different sleeves can look alike to it, so you confirm. "Not this one" sends the photo on to AI.
- `waiting_for_scans` rows resume after a reset, a raised limit or midnight UTC.

## API

All routes need sign-in and only touch the caller's rows.

- `POST /api/captures` — photo plus a client-made id, so a retried upload doesn't create a duplicate. Returns 202. Allows 60 a minute; the current scan route's 30 is too tight for rapid-fire. At most 500 items in the tray per person.
- `GET /api/captures` — the tray. The app polls every 2 seconds while work is running, otherwise only when opened.
- `PATCH /api/captures/:id` — choose an album, reject a possible match, or retry.
- `POST /api/captures/add` — add a list of ids in one transaction. Returns added, already owned and skipped.
- `DELETE /api/captures/:id` — discard the row and its photo.

## Adding to the collection

- Saves artist, title, year, cover and release group, with no pressing.
- An album counts as owned if any record in the collection has the same release group. Adding it again reports "already owned".
- The cover is the official artwork, with your photo as the fallback. Your photo's fingerprint is stored so later scans recognise your copy for free. The photo itself is kept too, so fingerprints can be recalculated if live lookup needs a better one, without rescanning.

## Known limit

Photos not yet uploaded live only on the phone. The screen shows how many are still uploading and warns before you leave. They haven't used any scans.

## Tests first

Tray survives a restart; the AI is called once when MusicBrainz fails then recovers; the limit pauses and resumes; duplicate uploads; one user can't see or change another's items; confident and unsure matching; a possible photo match is never auto-added; adding skips owned albums; discarding removes the photo. The camera flow is checked by hand on a phone.

## How we'll know it works

Ben captures 20 or more real records and we record the share that were ready, needed a choice, were wrong, or weren't recognised. **Any wrong album marked ready is a bug**: raise the bar before the full import.

## Left to the builder

Components, file layout, flash style, copy, badge design.
