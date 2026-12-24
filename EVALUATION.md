# Nexora AI release checks
24 December 2026 · Private browser edition and local server edition

## Repeatable tests

| Suite | Observed | Coverage |
| --- | --- | --- |
| npm test | 31 passed | Parsing limits, numeric edge cases, duplicates, grouping, text export, totals, cross-source period matching, graph paths, unrelated questions, task separation and unsupported operations, INR grouping, order decomposition, owner isolation, schema, consent, mobile file handling and PDF saving |
| python -m pytest -q | 13 passed | Request validation, typed numeric summaries, held-out regression, missing configuration, model opt-in, simulated rate limits, timeouts, bad citations and fallback |
| npm run build | Passed | TypeScript and browser build |
| npm run build:api | Passed | TypeScript and server UI |
| npm run build:site | Passed | Hosted browser assets and worker build |
| FastAPI TestClient | Passed | UI root, health and sample CSV served with HTTP 200 |

Python 3.12 and Node 24 were used. Pytest showed a dependency deprecation warning. Vite reported large bundles for LangGraph and the word vectors. The vector dictionary loads separately on document requests. An initial tsx command failed in this environment because it requested a local IPC listener. The checked-in test command uses the Node test runner with the tsx loader.

## Retrieval experiment

Run node --import tsx tests/benchmark.ts. There are ten synthetic handbook snippets, twelve English questions and one expected top page per question. The scores count matches to the label at rank one. This development set was used to tune alias coverage. It is too small for a claim of real-world accuracy. A question about cancellation was replaced during development because the evidence covered refunds only.

| Method | Correct first passage |
| --- | --- |
| BM25 | 9 / 12 |
| Mean GloVe vectors | 8 / 12 |
| Hybrid rank fusion, coverage and aliases | 12 / 12 |

The latest alias changes retrieved the expected result for “home office schedule” and all other questions on this development set. The overlap gate can miss related terminology. The benchmark measures retrieval only. No claim of LLM accuracy, faithfulness, inference latency or production availability follows.

## Browser walkthrough and fixes

- Confirmed missing-file feedback, sample loading, document page references, report navigation, follow-up review state and a PDF download. Extracted the PDF text to check its totals and source pages.
- Checked the two PDFs with carry-forward values of 4 and 7 days. Checked the combined example against the CSV total of 681,600 and mean of 56,800. A first draft showed the campaign but omitted the stock passage from the summary. The corrected browser run included both.
- Loaded independent synthetic DOCX and XLSX fixtures. The engine found the inventory delay, summed 50, 70 and 40 to 160 and calculated the 20% first-to-last decrease. All seven roles appeared in Activity.
- A question about an unrelated mission budget returned insufficient evidence and a review flag. Table summaries are still available for inspection.
- Final unit tests also cover grouped sales and references connecting high and low periods to the matching passages.

## 1.1 browser checks

- Chrome preview frames at 1440 × 900, 1280 × 720 and 390 × 844. After a second layout pass the laptop fits all three examples. Dark mode, the mobile drawer, focus return, report and export dialog were checked. The dev server logged a CSS hot-reload failure during formatting. A fresh page loaded the new styles and logged no application errors.
- axe-core checks with WCAG A and AA tags returned no violations for the tested workspace, report and mobile export views. This automated check does not establish conformance for every state.
- Saved a fictional report to an isolated development database and reopened it in a mobile layout. The standalone tab completed a PDF download. The test iframe did not signal a download event. Inspected the PDF and its extracted amounts, excerpt citations and pagination.
- The hosted gateway tests use in-memory SQLite and a simulated Groq response. No production model credentials were used.

## 1.1.1 attachment and save regression checks

A 390 × 844 Chrome iframe without permission for browser prompts, popups or downloads reproduced the blocked confirmation and local download. The direct file input accepted a CSV and a PDF together. The in-page confirmation saved to the preview database. A standalone preview session retrieved that report and downloaded the private PDF and local PDF. The three rendered pages matched. Pasting two spreadsheet rows produced the expected 26,500 sum. Tests check owner-only PDF access, attachment headers and invalidation on deletion. Actual Android WebView policies may still block system pickers and file downloads.

## 1.2 mobile checks

A 390 × 844 Chrome preview exercised the single and multiple file inputs, analysis with CSV and PDF attachments, private preview storage and the saved PDF link. A separate browser form simulated the installed app's multipart share request. Both file names appeared as removable attachments. The built worker returned a PDF for a simulated signed-in owner. These checks exclude physical Android installation, native share-sheet behavior and live account data.

## Remaining validation window

| Date in India | Focus |
| --- | --- |
| 24 December | Core workflows, browser edition, builds, synthetic tests, release package |
| 25 December | Recommended checks on a physical Android device, confidential-data policy, representative non-sensitive files and a configured inference endpoint |
| 26 December | Recommended regression pass, signed-in storage checks, Docker smoke test and release review |

Only the measurements above are recorded as complete. A physical phone, real external LLM requests, an installed on-device model, remote GitHub Actions and a Docker engine were not exercised. Requests to model providers in the test suite are mocked. There is no scheduled background work implied by these dates.
