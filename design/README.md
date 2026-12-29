# Design: the annotated file

The page reads like an annotated company file. Each statement has the filings that support it beside it, in the margin. All tokens are in `src/index.css`.

## Colours

Each colour has one meaning. Contrast is measured against the page background.

| Role | Value | Only used for | Contrast |
|---|---|---|---|
| Ink | `#14213d` | Text and filed figures, including profit | 15.2 |
| Muted | `#4a5568` | Supporting text | 7.2 |
| Evidence | `#00625b` | Filing IDs and links to records | 6.9 |
| Doubt | `#8a4b00` | Anything uncertain or worth checking | 6.5 |
| Loss | `#b42318` | Losses and the negative margins they cause | 6.2 |

A fall in revenue stays in ink, because it is not a loss. Doubt also has a hollow marker or a written label, so it never depends on colour alone.

## Type

| Font | Used for |
|---|---|
| Source Serif 4 | Company name, conclusions, section and item headings |
| Inter | Body text, figures and tables |
| Spline Sans Mono | Filing IDs and source records |

All three are bundled locally.

## Layout

- From 1200 px, evidence sits in a margin on the right. Below that it moves under the text it supports.
- Lines and space separate content. A filled box means a source record or something to select.
- On small screens, wide tables scroll sideways with the first column fixed.
- Motion is limited to hover, opening a row or window, and a brief tint on a point reached by a link. It is off when the device asks for reduced motion.
- Light theme only.

## Earlier design

The first interface followed two Google Stitch screens. Their generated code contains altered filing records, so it belongs in `design/stitch/`, which Git ignores.

## Screenshots

These show this app reading the supplied `filings.json`.

| Desktop, 1440 px | Tablet, 768 px | Mobile, 390 px |
|---|---|---|
| ![Desktop](screenshots/desktop-1440.png) | ![Tablet](screenshots/tablet-768.png) | ![Mobile](screenshots/mobile-390.png) |
