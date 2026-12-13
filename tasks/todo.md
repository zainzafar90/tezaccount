# Medusa v2 interface and entry workflows

## Plan
- [x] Read domain rules, Medusa source and current branch history. Confirm isolated database and enumerate SECTION_PATHS.
- [x] Capture the existing registers and Overview. Adopt Medusa surfaces, shadows, Inter, navigation, fields, badges and Overview cards with accessible emerald accents.
- [x] Give tables stable, legible headers and local scrolling. Move row operations to one keyboard-accessible ellipsis menu while preserving permissions and document actions.
- [x] Move grouped Settings links into the shell, preserve full return URLs and verify dialog focus and palette scrolling.
- [x] Expose paged tenant-scoped Warranty Claims, distinguish terminal outcomes, invalidate affected queries, link and highlight Customer Ledger and Supplier RMA.
- [x] Share keyboard entry rules for Sales Invoices, Quotations, Purchase Orders and Supplier Bills. Add POS Rapid Entry with guarded edits, current results, exact pricing and existing checkout.
- [x] Exercise keyboard, sort, navigation, claim and overlay regressions. Review all 45 routes at 1440x900 and 390x844 in both themes, checking overflow, text contrast and console errors.
- [x] Run pnpm check and real PostgreSQL API suite on tezaccount_medusa_astra. Review diff, stop local servers and commit locally.

## Trace
- app/section-paths.ts:3 → section-router.tsx:117 → sales-invoices-table.tsx:60 → views/register-columns.tsx. TableContainer:10 has two different scrolling paths since 316e68f. Custom widths and hidden cost fields are covered in e2e/register-columns.spec.ts.
- app/app-shell.tsx:49 → command-palette.tsx:55 updates an index without moving the viewport. url-state.ts:46 discards history state. SettingsHubPage:64 has a second navigation tree.
- claims.routes.ts:12 only registers writes. claim.machine.ts:28 names both terminal states. khata-paginated.query.ts:75 counts rejected claims as open. Preserve transition guards and role checks.
- pos-page.tsx:65 → use-pos-customer-prices → computePosCartTotals → usePosCheckout. use-pos-cart.ts:20 drops late additions. Keep the same pricing and retry path. Preserve the focus behavior introduced by 2979625.

## Review

- Compared 180 baseline captures with 200 final captures, including five extra views in each size and theme. The tallest mobile header went from 213px to 48px. Oversized headers affected Customer Receipts, Returns & Claims, Supplier Bills and Supplier Payments. Wide tables scroll inside the card. The page remains within the viewport.
- The final audit found no overflowing pages, clipped headers or browser errors. The minimum sampled contrast of enabled HTML text was 4.527 to 1. This measures the captured states. It excludes disabled controls and does not certify every interaction state.
- Across targeted Playwright runs, 106 distinct tests passed. The four workspace tests visit all 45 routes and Warranty Claims and compare column widths before and after sorting where available. Focus, action menus, partial dispatch, exact rate overrides, stale results, offline review, and both claim links have additional coverage.
- Verified that changing the Sales Order register during invoice review blocks a stale submission. Checked that an uncached default price list suppresses the offline Rapid Entry rate preview. Both regression tests failed on the previous builds and passed after the fixes.
- `pnpm check` passed, including 11 operations tests, structure, lint, types, statecharts, 75 accounting-core tests, 393 web tests and production build. Vite still reports a large chunk warning.
- `RUN_PG_TESTS=1 pnpm --filter @tezaccount/api test` on `tezaccount_medusa_astra` passed 683 tests across 237 files. Demo and owner review routing each skip one test without a separate `REVIEW_TEST_TEMPLATE`. The server on 4020 was stopped. Both 4020 and 4021 were checked.

### API impact

| Layer | Target | Verdict | Required action |
| --- | --- | --- | --- |
| Compiled callers | claims.routes.ts:29, entity-crud.routes.ts:90 | SAFE | Keep the existing write contracts. Product search includes services only on request. |
| Database and SQL | claims.query.ts:27, masters-search.query.ts:136, khata-paginated.query.ts:75 | SAFE | No schema migration. Tenant-scoped reads use the claim machine's terminal states. Real PostgreSQL tests cover isolation and rejected claims. |
| Wire formats | claims.routes.ts:15, pos-checkout-payload.ts:75 | SAFE | GET requires customer_claims view permission. Existing checkout lines support optional unitPriceMinor. |
| UI and caches | masters-search.api.ts:89, pos-queue-review.ts:15, warranty-claims-table.tsx:37 | SAFE | Separate search keys by service eligibility. Preserve rate overrides on queue review and omit absent overrides. |
| Rollout | API and web bundles | SAFE | Deploy the additive API before the web bundle. Previous clients can keep using the existing endpoints. |
| Operations | packages/db, ops, .github | SAFE | No migrations, job changes or environment changes. |
| External clients | Independently deployed integrations and offline devices | UNVERIFIED | Check deployed clients separately. Local verification covered repository callers and test queues. |

Search and verification commands included the following.

```sh
rg -l 'includeServices|manualRateMinor|/api/claims|/api/masters/search|claimStatus|claim_status|customer_claims'
rg -l 'includeServices|manualRateMinor' apps packages e2e
git diff --name-only -- packages/db ops .github
git diff --check
pnpm check
RUN_PG_TESTS=1 pnpm --filter @tezaccount/api test
```
