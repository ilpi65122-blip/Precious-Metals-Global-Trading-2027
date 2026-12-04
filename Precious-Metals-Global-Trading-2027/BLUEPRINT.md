# 1. Decision record

## Confirmed by the user

Create an English Claude package for Precious Metals Global Trading 2027, a marketplace with JARVIS AI. Cover the business, architecture, permissions, workflows, database, MVP, monetization, roadmap and design. Preserve available materials and keep assumptions visible.

The user wants realistic, clean precious metals imagery without text or advertising. Explore sunset, water reflections, city settings and other contexts. The ship was a style reference only. Several sets of four were requested. Those requests do not establish how many images were delivered.

## Earlier assistant outline

The handoff mentions eight workspaces, an orchestrator with 16 specialist agents, memberships, commissions, VPS hosting, KYB, KYC, AML and custody controls. Retain these as planning targets. The accessible record does not confirm their names, responsibilities or implementation.

## Evidence boundary

Source is the linked ChatGPT conversation ending in 0910f08a4597 and the current package request. The available history starts with an image request that refers to earlier discussion. No earlier specification, original PDF or generated metals files were exposed. The PDFs here are new reference editions.

## How to read this blueprint

Chapters 2 onward are proposed defaults unless explicitly attributed to the user. They are suitable for a synthetic prototype. No legal status, market price, fee, vendor, deployment date or production authorization is established. The year is part of the project name.

Record new decisions with ID, owner, date, source, scope and superseded choice. If recovered material conflicts, preserve both versions and pause only the affected work.

---

# 2. Market and revenue

## First transaction to support

Test whether verified wholesale buyers can obtain comparable indicative quotes from invited suppliers for physical bullion. Start with a simulated gold bar lot, one currency and one delivery region. Silver, platinum and palladium require separate product specifications and approval.

Buyers specify product, gross mass, fineness, delivery window and destination. Suppliers return a price basis, validity window, available quantity, delivery terms and evidence references. Participants negotiate and contract independently outside the prototype.

## Proposed service boundary

The platform organizes introductions, document exchange and progress reporting. Exclude order execution, investment advice, pooling, escrow, wallets, custody, title transfer and movement of funds. A narrower scope does not establish exemption from regulation.

## Commercial hypotheses

- Pilot access is invitation-only with billing disabled. Measure time to first eligible quote, RFQs with two comparable quotes and repeat buyer activity.

- Test an organization membership for additional seats, saved searches and reporting. Keep safety checks identical across tiers. Enterprise integrations could carry a separate service fee.

- Defer commissions. Define payer, attribution period, evidence of completion, exclusions, cancellation, refunds, tax and disputes before enabling them. Never rank suppliers by fee.

## Economics to validate

Monthly contribution = earned membership and service revenue plus recognized fees less verification, support, infrastructure and provider costs. Track costs per active organization. Trade value is separate from platform revenue.

No amounts or rates are approved. Store unset fees as null. Block invoicing until a versioned schedule, currency, effective date and customer agreement exist.

---

# 3. Eight workspaces and permissions

## Navigation by responsibility

A workspace groups screens. Authority comes from active membership, scoped grants, case assignment, resource ownership and current state. Deny by default. Recheck on every read, write, export, search and background job.

- Buyer desk. Draft own requests, invite eligible sellers, compare replies and shortlist. Cannot inspect supplier verification files.

- Supplier desk. View invited requests and submit or withdraw own quotes. Cannot see competitors, their prices or the invitation list.

- Deal room. Named participants read shared versions and add milestones. Private notes stay within the author organization. No implicit access through organization membership.

- Organization console. Admins invite and revoke members inside their organization. Cannot grant platform roles or approve their own verification.

- Review queue. Assigned reviewers inspect restricted evidence and recommend a decision. A different authorized reviewer records approval or rejection.

- Operations desk. Assigned staff triage stalled cases and disputes using minimal metadata. No unrestricted file browsing or override of holds.

- Billing desk. Finance sees approved fee records and invoice references only. Disabled during the pilot.

- Platform console. Operators manage service settings and role templates. No default deal access. Sensitive changes require a second approver and an audit reason.

## Revocation and conflicts

Check active organization and role on each request. A person with multiple roles cannot review their own organization or act on both sides of a case. Revocation stops queued work and future downloads. Previously downloaded copies cannot be recalled.

---

# 4. Workflow and exceptions

## Organization review

Draft > Submitted > In review > Approved, Needs evidence or Rejected. Resubmission creates a new evidence revision. Approval has a review date. Suspension or expiry immediately blocks new commercial actions and opens a review task. Preserve authorized access for dispute resolution.

## Request for quotation

Buyer saves a draft, validates units and deadline, then publishes to named approved sellers. Open requests can expire or be cancelled. A material change closes the old version and requires fresh invitations and quotes. Notify participants without including confidential terms in email.

## Quote and shortlist

Supplier submits an immutable revision before the deadline. Replacement supersedes the previous revision. Withdrawal or expiry removes eligibility. Buyer compares like terms and selects one revision for discussion. This creates a room and closes the request to further quotes.

In one database transaction lock the request, check both organizations, invitation, current revision, hold flags and server time. Reject stale selection. Enforce one room per request and return the same result on an identical retry.

## External milestones

Discussion > External agreement reported > Delivery reported > Closed. Record actor, time and supporting references. Require both parties to acknowledge closure. Reports do not prove authenticity, payment, possession or title. Shortlisting has no intended contractual effect pending legal review.

## Disputes and holds

Either party can raise a dispute. Preserve history and freeze progression. Assigned operations staff document resolution. Only authorized reviewers can release compliance holds. Recheck eligibility before resuming. Allow abandoned discussions to close with a reason and no fee.

---

# 5. Architecture and API

## Proposed deployment

Use a modular TypeScript web application with a server API, PostgreSQL, private object storage and a worker. Keep identity, verification, marketplace, rooms, audit and AI as separate modules. A VPS is a hosting candidate pending residency, recovery and operating-cost review.

Serve HTTPS through a reverse proxy. Keep database and worker private. Separate development, staging and production credentials. Use managed identity with multifactor authentication for privileged actions. Keep secrets out of source, prompts and logs.

## Contract sketch

- POST /organizations/{id}/reviews submits a versioned evidence set. POST /reviews/{id}/decisions requires assignment and independent approval.

- POST /rfqs creates a draft. POST /rfqs/{id}/publish takes invitation IDs and expected version. GET /rfqs returns only visible records.

- POST /rfqs/{id}/quotes creates a revision. POST /rfqs/{id}/shortlist takes quote revision ID, expected version and idempotency key.

- POST /rooms/{id}/events records a milestone. GET /documents/{id}/content streams through a fresh authorization check. POST /ai/runs accepts a scoped task and resource IDs.

## Reliability

Derive actor and active membership server-side. Validate input, paginate lists, limit requests and use opaque IDs. Return 404 for hidden records, 409 for stale versions and 422 for invalid terms. Bind retry keys to actor, action and payload hash.

Commit state, audit and outbox event together. Workers deduplicate deliveries, retry transient failures and surface exhausted jobs. Monitor queue age, failed scans and access denials. Encrypt backups and demonstrate restoration before any pilot.

---

# 6. Database and price semantics

## Relational core

Use UUID primary keys, UTC timestamps and integer revisions. Names below describe logical tables. Tenant-owned rows carry org_id. Shared rows require explicit relationships. Use foreign keys and row policies alongside server checks.

- users, organizations, memberships and grants. Unique membership per user and organization. Grants carry scope, expiry and revocation.

- review_cases, evidence_versions, decisions and holds. Link decisions to exact evidence revision, reviewer and approver. Keep personal identifiers in restricted storage.

- rfqs, invitations, quotes and quote_revisions. Unique invitation per request and seller. A quote references that invitation. Unique revision number per quote.

- rooms, participants, milestones, disputes and acknowledgements. Unique room per request. Constrain the selected revision to the same request. Record both organizations separately.

- documents, versions and access_grants. Store private object key, hash, classification, scan status, owner and retention rule. Never publish raw storage keys.

- audit_events, outbox, ai_runs and approvals. Record actor, resource, action, version and correlation ID. Later add plans, agreements, fee_events and invoice references.

## Comparison rules

Store mass in decimal grams and fineness in parts per thousand. Fine grams = gross grams x fineness / 1000. A synthetic 1,000 g lot at 999 fineness contains 999 fine grams. Require positive mass and fineness above zero through 1,000.

Record currency, decimal price, unit, gross or fine basis, freight, tax status and expiry. Compare all-in totals only when bases and delivery terms match and costs are known. Unknown costs stay unknown. Never silently convert currencies or use a stale benchmark.

Index tenant and status, invitation seller and deadline, and room participant IDs. Test cross-tenant joins and migrations with synthetic fixtures.

---

# 7. JARVIS and 16 specialist tasks

## Orchestrator

Use one permission-aware service with named skills. Separate model deployments are optional. Start with read-only summaries. Each run carries actor, organization, purpose, authorized resource versions, budget and expiry.

## Proposed specialist roster

- 01 Intake extracts request fields. 02 Specification checks missing units. 03 Discovery lists eligible invited suppliers. 04 Comparison explains deterministic quote calculations.

- 05 Organization review lists missing evidence. 06 Identity review flags inconsistent fields. 07 Screening summarizes provider alerts. 08 Provenance maps gaps in submitted records. Restrict these four to assigned reviewers.

- 09 Room summary cites shared milestones. 10 Translation drafts parallel text. 11 Logistics lists outstanding delivery evidence. 12 Disputes assembles a chronology for authorized case staff.

- 13 Membership explains approved entitlements. 14 Billing reconciles draft fee events. 15 Analytics summarizes permitted aggregates. 16 Support drafts replies from approved guidance.

## Run lifecycle

Authorize > retrieve minimum evidence > run an allowlisted skill > validate structured output and citations > show draft > log outcome. Treat files and messages as untrusted data. Recheck access before display. Withhold unsupported claims and identify missing evidence.

For a comparison, the server calculates totals. JARVIS explains differences and links each figure to its quote revision. If a quote changes, invalidate the draft.

## Limits

No autonomous approval, screening clearance, external message, contract, transfer or commercial commitment. Future draft actions require human approval bound to the exact payload and version. Stop on timeout, revoked access or budget exhaustion. Keep manual workflows available.

---

# 8. Website and dashboard design

## Public site

Lead with the sunset photograph-style illustration and a short description of the proposed wholesale quotation service. Keep text in the page layout. Offer Request access and Sign in. Follow with How it works, Eligibility, Service boundaries, Contact and reviewed legal notices.

Never imply the image shows inventory, a verified supplier, an office location or a regulated service. Avoid invented transaction volumes, partner logos, live tickers and trust badges.

## Working screens

Use a persistent organization switcher, role-specific navigation, deadlines and a task list. Show the active organization beside every consequential action. Clear cached results when switching organizations.

- Request editor groups lot specification, delivery and invitations. Preview exactly what recipients see before publishing.

- Comparison table keeps units, currency, expiry and missing charges visible. On mobile use stacked cards with identical field order. Label the action Open discussion.

- Room shows participants, shared files, milestones and a separate private notes panel. Preview file audience before sharing.

- Review screens show evidence revision, reviewer assignment, next review date and hold reason. Limit customer-facing explanations to approved language.

## Visual system

Propose charcoal #17222A, ivory #FAF8F3 and brass #AA7834 for accents. Use tabular numerals, visible focus, labeled fields and text alongside status colors. Test keyboard navigation, contrast, zoom, narrow screens and error recovery.

Use the image on the public site only. On mobile preserve the bars and place copy below the image. Label AI drafts and link their evidence.

---

# 9. MVP and delivery sequence

## Phase 0 / Product owner

Resolve the target customer, product, jurisdiction and platform role. Document unresolved decisions. A local demo can proceed with synthetic organizations, mock review outcomes and no external services.

## Phase 1 / Engineering

Build identity, scoped memberships, audit and review states. Seed buyer A, sellers B and C, outsider D and two independent reviewers. Prove D cannot discover private records and an organization admin cannot approve their own case.

## Phase 2 / Marketplace MVP

Deliver invitations, immutable quotes, comparison, one discussion room, scanned file sharing, milestones and disputes. Simulate notifications. Use the following release tests.

- B and C reply. A sees both. B cannot see C through search, downloads, exports or notifications.

- Race two shortlists. Exactly one room exists. Retry the winner and get the same room. Reject expired, withdrawn or superseded revisions.

- Revoke a participant with a queued export. No data is delivered. A pending or failed file scan blocks download.

- Apply a hold after discussion opens. Block progression. One acknowledgement cannot close the room. Check audit entries for denied and successful actions.

## Phase 3 / Assisted pilot

Add cited room summaries and comparison explanations. Test missing evidence, revoked access, malicious document instructions and provider outage. Disable AI independently. Require the launch checklist before real participant data.

## Phase 4 / Expansion

Evaluate pilot metrics before adding paid memberships, further specialists, regions or metals. Commissions and any settlement service require separate approval. No fixed calendar or budget is assumed.

---

# 10. Launch review checklist

## Status and decision rule

All items below are open. This is a review agenda. It establishes no legal conclusion, tariff or permission to launch. Record owner, jurisdiction, evidence link, approval date, expiry and residual risk for each decision. Missing approval blocks the affected feature.

## Before live onboarding

- Product owner and qualified counsel define operating entity, participant countries, permitted products, intermediary role, contract formation, licensing questions and dispute forum.

- Compliance lead defines business verification (KYB), identity checks (KYC), beneficial ownership, anti-money laundering (AML), sanctions review, monitoring, escalation and reporting responsibilities. Document who can suspend and release cases.

- Privacy lead maps personal data, purpose, lawful handling, vendors, transfers, access requests, retention, deletion and legal holds. Review AI processing separately.

## Before commercial use

- Operations defines provenance evidence, assay disputes, serial or lot tracking, responsible sourcing, transport, insurance and cross-border documentation. Record who bears loss at each external milestone.

- Counsel reviews custody, title, client money and payment boundaries. Keep related services disabled. Validate disclosures and external agreements.

- Finance approves pricing evidence, benchmark rights and freshness, fee basis, tax, invoicing, cancellations and refunds. No live pricing or charges until approved.

## Before release

Security lead signs off access tests, file isolation, recovery drill, incident response and rollback. Product owner records go or no-go for the specific pilot scope. Rollback stops new activity while preserving evidence and audit history.
