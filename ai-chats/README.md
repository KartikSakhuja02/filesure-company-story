# FileSure · Claude Code prompts

[Read the exported Claude Code conversations](./claude-code-prompts.md)

## Implementation brief for JSON upload, the report and the animated story

This is a prepared prompt. The conversation export records the messages actually exchanged with Claude Code.

```text
Continue from the current FileSure implementation. Build the full journey in one coordinated pass. Start with a JSON upload screen. One valid file should open a concise company report and prepare a playable animated documentary about that company. Verify the whole flow in the browser. Keep the existing product, financial logic and design language. Do not stop at a proposal.

The goal is for a busy owner to understand a company in 30–60 seconds. Give them two ways to do it. The default is a concise professional financial report. An optional “Play the story” button brings those same facts to life in a short, animated story. Someone who never presses Play should still understand the company. Both experiences must work for the sample and for uploaded companies.

Before editing, inspect the current app at 1440 × 900 and 390 × 844. Save before screenshots, record the current Git state and preserve any uncommitted work. Measure the sample report's page height and visible word count in its initial state. Compare that same report before and after, excluding the upload screen. Keep the work local. Leave ai-chats, the source JSON and deployment settings untouched. Do not commit, push or deploy.

1. Start with a file

On a fresh visit to /, show a purposeful, single-screen FileSure upload page. No company is selected. Do not analyse, render or briefly flash Tarangini, the report navigation or sample figures on startup. Keep the original assignment dataset available on demand. A reviewer without a file must be able to open the complete supplied company in one click.

Use the existing green and paper palette, editorial type and an original, understated illustration of a document line becoming the Filing Strip. Keep this screen short enough for the main actions to fit a typical phone. Suggested copy and hierarchy:

  FileSure
  Turn company filings into a story.
  Choose a filings JSON file to see the company’s financial report and watch its story.

  [Choose JSON file]    or drop it here
  One company · up to 1 MB · 500 filings
  Processed in this browser. Your file stays on this device.

  [Explore sample company]    Download sample JSON
  What format does my file need?

Make the sample action clearly visible without scrolling on a 390 × 844 phone. It must open the original Tarangini report and player directly, without a download, second upload or sign-in. Keep “Download sample JSON” separate and byte-identical to the supplied file. Explain the supported schema in a disclosure using the existing field definitions. Support exactly the existing filings format. Avoid marketing sections, fake statistics and a second confirmation step.

2. Connect the upload to both outputs

• Replace the eager analyseText(sampleText) call in src/main.tsx with an explicit no-company state in App. Share the chooser, validation, errors and schema help between the landing page and the existing UploadDialog. Reuse readCompanyFile, MAX_BYTES, MAX_ROWS and the existing pipeline. Keep the sample available through an explicit action, preferably via a lazy import. Never use sample data as fallback for an incomplete upload.
• As soon as a file succeeds, open its report, focus the company heading and prepare the scene list and duration from that very same CompanyReport. “Play the story” starts the in-browser film without a second file selection, AI call, manual editing or rendering wait. The report stays usable even if the player fails to load. Do not autoplay.
• Keep processing in browser memory. Do not send files or derived data to any service, persist a company in storage, embed its contents in the URL or create a public company page. A normal refresh returns to the upload screen. Preserve in-report navigation and anchor links while a company is open. A stale fragment must never select a company by itself.
• Include “Change file” in the report and a clear “Start over” action that returns to the empty upload screen. Keep access to the sample. Cancelled or invalid replacements leave the current report and story intact. On the landing screen, give actionable inline errors and a retry without suggesting a company is already open. Preserve same-file retries and ignore stale asynchronous reads.
• On successful replacement or reset, stop playback and release the previous company’s scene data, evidence, selections, filters, search, open panels, timers and title. Exports must always reflect the active file. A valid empty filings array gets an honest empty state with a way to choose another file. Invalid individual rows retain existing handling.

3. Make the report readable in a minute

Keep the ledger green, Source Serif 4, warm paper, restrained ochre, evidence links and distinctive Filing Strip. Reduce competing labels and repetition. Use the existing layout and components where practical. Avoid shrinking type, adding dashboard cards or hiding the story inside accordions.

• Opening. Show the company, sample or upload status, one plain-English conclusion, latest reported revenue and profit or loss with their own financial years, and a margin only if valid for the same year. Give one meaningful growth comparison. Keep a concise warning about the most important uncertainty and a link to all serious findings. Place “Play the story” near the conclusion with its actual estimated duration. At phone width, prioritize the conclusion, latest results and warning over filing metadata.
• Filing Strip. Keep the years, interactive marks, exception cues and connections to evidence. Reveal secondary IDs and explanations on focus, tap or selection. Move the source-row count explanation into the detail view. Preserve duplicate access, year jumps, keyboard controls and the existing mobile scroll fixes.
• Financials. Keep the tested revenue and profit charts, one useful takeaway, year selection and visible cues for gaps and disputed units. Put the detailed table behind “View yearly figures”. Preserve zero baselines, loss-only scaling and accurate labels.
• Timeline. Give each filing year a short, visible summary of what changed. Include material business events such as director changes and share allotments when supported. Expand a year to see individual records, dates and evidence. Preserve filtering. Distinguish filing dates from event dates and financial years.
• Findings. Keep every serious finding visible as a concise headline with its impact. Expand for the explanation, handling and original records. Make all remaining findings easy to reach. Keep severity, uncertainty and counts accurate.
• Remove repeated prose across the opening, charts and written story. Keep the full account, people and capital details, and register accessible on demand. Prioritize Overview, Financials, Timeline and Findings in navigation. Preserve search, upload, restore, export and existing deep links. Links and search must reveal hidden targets before scrolling or moving focus.

Aim for roughly 40% less default reading on the sample if clarity allows. Keep the important facts even if that means a smaller reduction.

4. Build “Play the story”

Open a user-initiated, full-viewport experience inside the app. Keep it silent. No autoplay on page load, external video, remote AI, new service or stock footage. Lazy-load the player. Prefer original SVG illustrations and lightweight CSS or Web Animations using the existing stack.

For creative direction, consult https://github.com/artemnovitckii/claude-animation-skills if accessible. Study the skills/vox paper layers and highlighter, skills/graph synchronized chart reveal and skills/anthropic fixed visual anchor across scene changes. Adapt those ideas into original responsive FileSure artwork. Use one consistent visual style. Keep this independent of the repo's installation scripts, offline MP4 rendering tools and non-negative graph assumptions. The deliverable is an interactive film that plays locally for each company. A pre-rendered sample movie cannot meet this requirement. No downloadable MP4 is required.

Make it feel like one continuous illustrated financial story. Use a line drawn from the company’s first document as the visual thread. It becomes a financial chart, underlines an unusual figure and finally settles into the Filing Strip. Compose for portrait and landscape separately. Keep the text readable throughout each scene. Use a few meaningful movements, with time to read between them. Avoid generic slides, decorative animation and invented business imagery.

For Tarangini, aim for about 40 seconds. Use this as a storyboard, never as hardcoded content.

• 0–5s. A paper record opens. The company name and earliest supported milestone appear. If only the filing date is known, say when it was filed.
• 5–11s. The line becomes a zero baseline. Reveal the first reported loss of ₹3.1 lakh in FY 2016–17.
• 11–19s. Trace the change from ₹96.4 lakh in FY 2017–18 to ₹6.38 crore in FY 2022–23. Let the reader see setbacks and gaps. Do not imply steady growth or interpolate missing years.
• 19–27s. Pause on FY 2023–24. An ochre stroke circles “₹8.91 lakh” on the filing. Explain that the unit may be wrong. The figure stays as filed and is excluded from trusted growth comparisons. Never depict a confirmed collapse or silently change it to crore.
• 27–35s. Reveal FY 2024–25 revenue of ₹11.25 crore and profit of ₹1.02 crore. Make the period explicit for any growth comparison.
• 35–40s. Resolve into the filing history. Summarize outstanding concerns. Offer “Review findings”, “Explore report” and “Replay”. Keep the ending still until the reader acts.

5. Make every story truthful and interactive

Build a small, pure scene generator from the existing CompanyReport. Reuse existing derived values, claim helpers, INR formatting and trusted-year rules. Each scene should carry a short caption, relevant periods, evidence references, visual type and duration. Keep scene selection separate from rendering. Do not duplicate financial calculations or alter the underlying analysis to suit the animation.

Choose scenes from actual evidence. A declining company, a loss-only company and a profitable company should tell different stories. Use a real milestone or shorten the story if there is no anomaly. If there are no accounts, tell the supported filing history. For empty or insufficient data, omit playback or explain why. Never pad a sparse record to 40 seconds. Handle long names, large datasets, disputed entries, partial figures and different latest years correctly. Do not invent causes, operations, motives or recoveries.

Provide pause/resume, previous/next, replay, progress, a persistent close or skip action and keyboard controls including Escape. Support touch, visible focus and screen readers. With reduced motion, use the same captions and static visuals with manual navigation. Pause playback when the tab is hidden or evidence opens. Make a scene’s sources reachable through the existing evidence experience without losing the place in the story. Clean up timers and animations on close or company change. Restore focus and report position on dismissal. When the reader chooses a destination, take them there instead.

6. Verify before handing back

Test a fresh visit, sample action, download and re-upload of the supplied file, direct upload of a different company, drag and drop, invalid first upload, cancelled and failed replacements, reselecting the same file, replacing company A with B, Start over and refresh. Verify no data from A survives into B’s report, evidence, story or export. Inspect browser network requests to confirm that file contents stay local. Update browser test setup to explicitly choose the sample for report tests and keep separate coverage for the real empty start screen. Do not bypass the landing page with a test-only default.

Test the real app at 1440, 1280, 768, 390 and 360 px widths. Watch a complete sample playback on desktop and phone. Upload a different company through the actual picker and verify its scenes, figures, captions and evidence change. Check declining and loss-only companies, no findings, missing or partial accounts, malformed and empty inputs, long names and large datasets. Reuse existing fixtures.

Check search, deep links into collapsed content, keyboard and touch navigation, reduced motion, dismissal mid-scene, replay, evidence, restoring the sample, export and absence of stale company data. Verify that report and player agree. Check for clipping, page overflow, focus problems and console errors.

Add targeted tests for scene selection, accuracy, disclosures and playback cleanup. Run the full suite, typecheck and production build. The previous baseline was 479 passing tests. Preserve behavioral coverage. Explain any intentional changes to assertions. Avoid repeated stress runs for tiny visual differences.

Return before/after desktop and phone screenshots, representative animation frames, the measured change in default word count and page height, actual story duration, test results and remaining limitations. Distinguish measured playback time from an estimated reading time. The 30–60 second goal still needs a first-time reader to validate it.
```
