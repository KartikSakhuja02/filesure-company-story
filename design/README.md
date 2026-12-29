# Design reference

The look comes from two screens made in Google Stitch: desktop (1440 px) and mobile (390 px). This page records the design without the generated code, which contains altered copies of the filing records. That code belongs in `design/stitch/`, which Git ignores.

## Colours

| Role | Value | Used for |
|---|---|---|
| Primary | `#0f2342` | Headings, buttons, filed revenue |
| Secondary | `#006a63` | Profit, rows in use |
| Tertiary | `#9b4500` | Revised or duplicate filings, unverified readings |
| Error | `#b91c1c` | Losses, serious points, values in doubt |
| Surface | `#fbf9f4` | Page background |
| Card | `#ffffff` | Cards and tables |

All tokens are in `src/index.css`.

## Type and layout

- Inter for text, Spline Sans Mono for filing IDs and source records
- Section heading on the left and content on the right from 1024 px, stacked below that
- Sticky header with search, export and section links
- Light theme only

## Screenshots

These show this app reading the supplied `filings.json`, not the Stitch mock-ups.

| Desktop, 1440 px | Tablet, 768 px | Mobile, 390 px |
|---|---|---|
| ![Desktop](screenshots/desktop-1440.png) | ![Tablet](screenshots/tablet-768.png) | ![Mobile](screenshots/mobile-390.png) |
