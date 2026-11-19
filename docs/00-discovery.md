# 00 — Discovery (Pre-PRD)

**Stage:** 0 · **Status:** Complete · **Date:** 2026-11-19

Evidence labels:
- **[U]** stated by the user in the bootstrap conversation
- **[R]** observed in this repository
- **[A]** an assumption or inference that has to be validated

---

## 1. Problem

- Customers send requests through the **email inbox** and the **SMS inbox**. Examples are address changes, do-not-contact (DNC) requests, and evidence the customer wants attached to their profile. [U]
- Call-center agents don't have full system access. They pick up each request and post it in a **Teams group chat**, and someone with the right CRM access makes the change. [U]
- Requests are likely to get missed, and nobody can tell whether a given request was handled. [U]
- Asking the person to reply "yes/no" in the chat has been tried and doesn't work. [U]

**Why it matters**
- Missed DNC or address changes mean customers are contacted against their wishes, or at the wrong address. There is also no record that we acted on the request. [A]
- The user cited compliance as the reason requests must be tracked on the Lead in CRM. [U]

## 2. Users and roles

| Role | What they do | Source |
|---|---|---|
| Call-center agent | Receives the customer request and **raises a service request** in the new app | [U] |
| Team leader | Gets the request, checks it and **completes** it | [U] |
| Team leader | Has the Zoho CRM permissions needed to apply the change | [A] (inferred from "the one who has the appropriate CRM access does the changes") |
| AI agent (Phase 2) | Resolves requests; the team leader reviews whether it was right or wrong | [U] |
| Admin | Confirms roles (pre-filled from the Zoho profile) and manages request types and their Zoho mapping | [U] (PRD review) |
| Customer | Affected by the system but never uses it | [U] (implied by the request flow) |

## 3. Current process

```
Customer ──email/SMS──► Inbox ──► Agent reads it ──► posts in Teams group chat
                                                         │
                                       someone with CRM access (maybe) makes the change in Zoho
                                                         │
                                                (no tracking, no confirmation)
```

- Tools used today: the email inbox, the SMS inbox, a Teams group chat and Zoho CRM. [U]
- Weak points: the handoff through chat, no owner, no status and no audit trail. [U]

## 4. Desired outcome

- **Phase 1:** agents raise service requests in the app, team leaders review and complete them, and every request is tracked. [U]
- **Phase 2:** an agentic workflow does what team leaders do today, and the team leader reviews the AI agent's performance. [U]

**Success criteria (proposed)** [A]
- 100% of requests have a status, an owner and a linked Zoho Task.
- Median time from request raised to completed is measured and reported.
- No request sits in New/In Review past an agreed SLA without being flagged.
- Phase 2: the share of AI resolutions the team leader approves without changes is measured.

## 5. Initial scope

**In scope**
- Request types: address change, DNC, and evidence/attachment upload to the profile. [U]
- Agents raise requests and team leaders review and complete them. [U]
- Each request is stored in our app's database **and** creates a Task in the Zoho CRM **Tasks** module, linked to that **Lead**, for compliance and so the history is tracked on the Lead. [U]
- Phase 1 reads from and writes to Zoho CRM. [U]
- Phase 2 is the agentic resolution and team-leader review. [U]
- **Admin-configurable request types:** the admin adds new types (for example name change, phone change, unsubscribe) from a dashboard and maps form answers to Zoho Lead fields. [U] (added in PRD review)

**Exclusions and clarifications**
- "Ticket" means an **internal service request**, not a Zoho Desk ticket. [U]
- Phase 1 has no automatic ingestion from the email or SMS inboxes. Agents enter requests by hand. [A]

**Dependencies**
- Zoho CRM API access, Zoho OAuth client registration, and a Zoho sandbox org for development. [A]

## 6. Existing systems and integrations

| System | Use | Source |
|---|---|---|
| Zoho CRM | System of record, where the changes are made | [U] |
| Zoho CRM — Leads module | The record each request is about | [U] |
| Zoho CRM — Tasks module | One Task per request, linked to the Lead | [U] |
| Zoho Accounts (OAuth) | Sign-in for agents and team leaders | [U] |
| Email inbox / SMS inbox | Where requests arrive (not integrated in Phase 1) | [U] / [A] |
| Microsoft Teams | Current handoff channel, which the app replaces | [U] |

## 7. Data and security

- **Personal data:** names, addresses, phone numbers, email addresses and contact preferences. [A]
- **Evidence files** uploaded by customers may contain sensitive personal or legal documents. [A]
- **DNC requests** likely carry regulatory obligations, so the record of when a DNC was received and applied has to be reliable. [A]
- **Credentials:** each user's Zoho OAuth tokens are stored server-side and encrypted. [A]
- **Access control:**
  - Agents can only raise and view requests. Team leaders resolve them. [U]
  - Zoho permissions are enforced because writes use each person's own login. [U]
- **Audit:** an append-only log of every status change and every Zoho write. [A] (supports the compliance goal [U])
- **Retention** of evidence files and request data: unknown. [A — open item]

## 8. Technical constraints

| Area | Constraint | Source |
|---|---|---|
| CRM | Zoho CRM | [U] |
| Backend | FastAPI | [U] |
| Frontend | React | [U] |
| Sign-in | Zoho accounts | [U] |
| Zoho write identity | Each person's own Zoho login/token | [U] |
| Agents' Zoho users | Every agent has a Zoho CRM user, with limited access | [U] |
| Database | PostgreSQL | [A] (recommended) |
| Hosting | Not decided | [A] |
| Process | Pre-PRD, then SDLC/AI-DLC with Claude Code best practices; the owner learns while building | [U] |

## 9. Assumptions (to validate)

| # | Assumption | Impact if wrong |
|---|---|---|
| A1 | Agents' Zoho profiles can **create Tasks** and **upload Attachments** on Leads | **High.** Agents couldn't create the Zoho Task under their own login. We'd need a profile change, or the Task would be created when the team leader picks the request up. *Status: owner researching.* |
| A2 | Team leaders' profiles can edit Lead address and DNC fields | **High.** The Phase 1 resolve flow fails. *Status: owner researching.* |
| A3 | ~~Requests are always about a **Lead**~~ | *Confirmed [U] in PRD review: always Leads.* |
| A4 | ~~Phase 1 intake is manual~~ | *Confirmed [U] in PRD review: automatic inbox intake is out of scope.* |
| A5 | PostgreSQL is acceptable as the app database | Low. |
| A6 | Tens of users and low volume | Low to medium. Zoho API limits could matter at scale. |
| A7 | A Zoho sandbox org is available for development | **High.** Without one, dev and test would touch production data. *Status: owner researching.* |
| A8 | ~~Which Lead field DNC maps to~~ | *Confirmed [U] in PRD review: the **Lead Status** field, a single field. The admin picks the DNC value.* |
| A9 | The Phase 2 AI agent writes to Zoho as a dedicated integration user | Medium. An ADR is needed before Phase 2. |

**High architectural impact:** A1, A2 and A7. Validate them before Stage 3.

## 10. Blocking questions

None remain. The blocking items (where tickets are stored, sign-in, Zoho integration depth, write identity, project location) were answered during bootstrap. Open items are tracked as assumptions above.

## Evidence check

- Each [U] statement was re-checked against the bootstrap conversation.
- "Team leader has CRM permissions" was downgraded from [U] to [A], because it is inferred rather than stated.
- No [R] statements: the repository was empty at discovery.
