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

The summary band uses the same meanings on ledger green, `#0c3a35`: text `#f1f5f1`, supporting text `#b9cec8`, evidence `#a9ded4`, doubt `#f2b25c`, loss `#ffb3a7`. All are at least 4.5 to 1 against the green, checked by a test. Green is the brand. It says nothing about the company's finances.

A fall in revenue stays in ink, because it is not a loss. Doubt also has a hollow marker or a written label, so it never depends on colour alone.

## Type

| Font | Used for |
|---|---|
| Source Serif 4 | Company name, headline figures, the two sentences, section and item headings |
| Inter | Body text, figures and tables |
| Spline Sans Mono | Filing IDs and source records |

All three are bundled locally. The summary sets the serif in its display cut, and the sections below in its text cut.

## The summary

- A band of ledger green holds the name, three figures, two sentences and the story button. Paper starts below it, with the attention list beside the chart.
- The three figures share one size. Nothing else on the page competes with them. Ochre marks the issue count only when there is something to review.
- At 1440 by 900 the first screen reaches the chart. At 390 by 844 it reaches the title of the main warning.
- The parts of the full report are one row of choices, not a stack of accordions.

## The filing strip

It opens with the register.

- One mark for each filing ID, one stroke for each source row, one point under the line for each filing date. So the three counts can be seen.
- Marks are evenly spaced in filing order, not placed on a time scale. Tall marks are accounts and short ones are other filings. Height is never an amount, and the page says so.
- Only filings that differ carry a word: repeated rows, replaced, revised, or a unit in doubt. A bracket joins two filings that are out of order.
- With too little room, the strip scrolls sideways instead of shrinking. It opens at the latest filings and stops at whole marks. The note on a bracket then sits below it, outside the part that scrolls.
- The line above the marks keeps its height whatever it says, so describing or opening a filing never moves them.
- Each calendar year leads to the same year in the timeline. It does not change the marked financial year.
- `src/ui/filings.ts` holds what each mark means.
- An ID over 16 characters takes more lines, not a wider mark.

## The first page

One sheet of paper on ledger green takes the file. The sheet ends with the privacy note. The filing marks along the bottom of the page are decorative and stand for no company.

## The story

- One line runs from scene to scene and is never redrawn as something separate. The zero line stays at the same height in every scene except those that need room for losses.
- Paper is a filed document, with its own fields. Green is the record. Ochre is only ever doubt, and red only ever a loss.
- Words are whole from their first frame. Figures appear once and never count up.
- One amount has one length: revenue, profit and loss share a scale. A year with no usable figure is a hatched gap that no line crosses.
- While narrated, the caption is the line being heard. What the voice leaves out is written smaller below it.
- Phones held upright have their own arrangement, not a smaller copy of the wide one.

## Layout

- From 1200 px, evidence sits in a margin on the right. Below that it moves under the text it supports.
- Selecting a filing opens its evidence beside the claim, on whichever side leaves the claim clear, or in a bottom sheet below 1200 px. It never covers the page header, and the page never moves sideways.
- Lines and space separate content. A filled box means a source record or something to select.
- On small screens, wide tables scroll sideways with the first column fixed.
- Revenue and profit are one figure: the same years, two scales, one hatched band for missing accounts. A doubtful value is drawn as filed, in ochre, and never joins the line.
- Year labels thin out when they would touch. They count back from the latest, and the chosen year always shows.
- The years under the charts are their axis and a picker. A chosen year is marked in both charts, the table, timeline and register. A solid tag means the filing is labelled with that year. An outlined tag means it has no year label and was filed during it.
- Charts are drawn once, when first seen. Only the line and columns move. Points, values and axes are there from the start.
- Lines and shapes are drawn once, when first seen: the rule above the headline figures (under 600ms), the rule above each section, the timeline and the charts. Text and values never fade in, and figures never move.
- Other motion answers the reader: hover and focus (120ms), opening a finding (220ms), the evidence panel (360ms), and a brief tint on a point reached by a link. One easing curve is used throughout.
- All of it is off when the device asks for reduced motion.
- Light theme only.

## Earlier design

The first interface followed two Google Stitch screens. Their generated code contains altered filing records, so it belongs in `design/stitch/`, which Git ignores.

## Screenshots

Taken from the production build with the sample open.

| Desktop, 1440 px | Tablet, 768 px | Mobile, 390 px |
|---|---|---|
| ![Desktop](screenshots/desktop-1440.png) | ![Tablet](screenshots/tablet-768.png) | ![Mobile](screenshots/mobile-390.png) |

The first page, and three moments of the story:

![First page](screenshots/start-1440.png)

![The first loss](screenshots/story-loss-1440.png)

![A figure in doubt, with its evidence open](screenshots/evidence-1440.png)

![The latest accounts](screenshots/story-latest-1440.png)
