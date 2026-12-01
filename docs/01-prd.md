# 01 — Product Requirements (PRD)

**Stage:** 1 · **Status:** v2, **APPROVED** by the owner on 2026-11-19 · **Date:** 2026-11-19
**Inputs:** [00-discovery.md](00-discovery.md)

Evidence labels:
- **[U]** confirmed by the user
- **[A]** proposed or assumed and still to be validated

**Changelog**
- **v2 (2026-11-19):** applied your review answers.
  - Agents can see all requests.
  - Roles are pre-filled from Zoho and confirmed by an admin.
  - DNC is set through the Lead Status field.
  - Request types are admin-configurable, with Zoho Lead field mapping (new Epic E).
  - The SLA is 1 business day.
  - Leads only.
  - No email or Teams notifications.
- **v1:** initial draft.

> The `[ ]` boxes are acceptance criteria. They get ticked during build and testing (Stages 4–5), when each one is shown working, so you don't need to tick anything now.

---

## 1. Goal

Replace the Teams-chat handoff with a tracked service-request workflow. Every customer request an agent receives should have an owner and a status, be linked to the Lead in Zoho CRM, and be completed (or explicitly rejected) by a team leader. [U]

## 2. Phases

| Phase | Who resolves | Team leader's role |
|---|---|---|
| **Phase 1 (this PRD)** | Team leader, manually inside the app | Reviews the request and applies the change |
| **Phase 2 (outline only, §9)** | AI agent | Reviews whether the AI was right or wrong |

## 3. Roles and permissions

| Capability | Agent | Team leader | Admin |
|---|---|---|---|
| Sign in with Zoho account | ✅ [U] | ✅ [U] | ✅ [U] |
| Search / select a Lead | ✅ | ✅ | ✅ |
| Raise a service request | ✅ [U] | ✅ [A] | — |
| View **all** requests (own and other agents') | ✅ [U] | ✅ | ✅ |
| Pick up / assign a request | ❌ | ✅ | ✅ |
| Apply change to Zoho Lead | ❌ | ✅ [U] | — |
| Complete / reject / ask for more info | ❌ | ✅ [U] | — |
| Manage users and roles | ❌ | ❌ | ✅ [U] |
| Manage request types and Zoho field mapping | ❌ | ❌ | ✅ [U] |
| Propose SLA and request-type changes for approval | ❌ | ✅ (ADR-0006) | — |
| Approve or reject proposed changes | ❌ | ❌ | ✅ (ADR-0006) |

**Role assignment** [U]
- The first time someone signs in, the app reads their Zoho profile and **pre-fills a suggested role**, using a profile-to-role mapping the admin maintains.
- The **admin confirms or changes** the role. The admin's choice is final, and the person has no access until a role is confirmed.

## 4. Request types

Common fields on every request, whatever its type: [A]
- Lead (selected from Zoho)
- Source channel: Email or SMS
- Date and time the customer request was received
- The customer's original message (pasted)
- Agent notes
- Priority: Normal or Urgent

### 4.1 Built-in types (available at launch)

| Type | Form fields | What "Apply & Complete" does in Zoho | Source |
|---|---|---|---|
| **Address change** | New street, city, state, ZIP (country [A]) | Updates the Lead's address fields | [U] type / [A] fields |
| **Do Not Contact** | None beyond the common fields | Sets the Lead's **Lead Status** field to the DNC value the admin configured | [U] |
| **Evidence upload** | One or more files (PDF, JPG, PNG, max 25 MB each) [A] | Uploads the files as Attachments on the Lead | [U] type / [A] limits |

- DNC is a single field, **Lead Status**, not one field per channel. [U]
- The exact picklist value is chosen by the admin from the live Lead Status picklist. [U]

### 4.2 Admin-defined types [U]

The admin can add new request types from the admin dashboard without code changes. Expected examples are name change, phone change and unsubscribe. [U]

A request type definition contains:
- **Name, description and active flag.**
- **Form fields:** label, input type (text, number, date, select, file), whether it's required, help text. [A, input types]
- **Zoho action per field:** [U, mapping / A, action kinds]
  - *Update Lead field:* the answer is written to the Lead field the admin picked. Fields are chosen from Zoho's **live Lead field list**, not typed by hand.
  - *Set fixed value:* when completed, a Lead field is set to a value the admin chose. DNC uses this.
  - *Attach files:* uploaded files become Attachments on the Lead.
- **Zoho Task:** every type creates the Lead-linked Zoho Task, whatever its mappings. [U]

The built-in types are pre-configured examples of the same mechanism, so the admin can adjust them as well. [A]

## 5. Request lifecycle

```
           ┌────────── Needs Info ◄──────────┐
           ▼                                 │
  New ──► In Review ──► Completed            │
   │          │                              │
   │          └──► Rejected (reason required)│
   └──────────────────────────────── (TL asks agent)
```

| Status | Meaning | Zoho Task status [A] |
|---|---|---|
| New | Raised by an agent, not picked up | Not Started |
| In Review | A team leader has picked it up | In Progress |
| Needs Info | The team leader needs more from the agent or customer | Waiting for input |
| Completed | The change was applied in Zoho | Completed |
| Rejected | Not actioned, with a reason recorded | Completed, with the reason in the description [A] |

The lifecycle is confirmed. [U]

## 6. User stories and acceptance criteria

Epics A–D were confirmed in review. [U] Epic E was added in v2.

### Epic A — Sign-in

**A1. As an agent, team leader or admin, I sign in with my Zoho account.** [U]
- [ ] "Sign in with Zoho" redirects to Zoho and returns me to the app signed in.
- [ ] If I'm a new user, I'm shown "Waiting for admin approval" until an admin confirms my role.
- [ ] Sessions expire after inactivity, and signing out clears the session.
- [ ] When my Zoho token expires, it refreshes silently. If the refresh fails, I'm asked to sign in again.

### Epic B — Raise a request (agent)

**B1. As an agent, I search for and select the Lead the request is about.** [U]
- [ ] I can search by name, phone or email, and results come live from Zoho. [A]
- [ ] Each result shows enough to tell similar Leads apart: name, phone, email, current address and Lead Status. [A]
- [ ] The selected Lead's Zoho ID is stored on the request.

**B2. As an agent, I raise a request of any active type.** [U]
- [ ] I pick from the **active** request types. The form is generated from that type's definition (§4), and required fields are validated before I can submit.
- [ ] Submitting saves the request in our DB with status **New** and gives me a request number (for example SR-000123).
- [ ] Submitting creates a **Task in Zoho CRM, linked to that Lead**, using my own Zoho login. [U]
  - Subject: `[SR-000123] <type name>`
  - Description: summary plus a link back to the app [A]
- [ ] The Zoho Task ID is stored on the request.
- [ ] If the Zoho Task can't be created, the request is still saved, it's flagged "Zoho sync failed", and it is retried. **The request is never lost.**
- [ ] Evidence files are stored by our app, and are only pushed to Zoho when the team leader completes the request. [A]
- [ ] Before I submit, I see any open request of the same type for the same Lead, so I can avoid raising a duplicate. [A, possible because agents can see all requests]

**B3. As an agent, I see requests and their status.** [U]
- [ ] **My Requests** lists my requests with number, type, Lead, status, created date and last update.
- [ ] **All Requests** lets me search and view requests raised by any agent. [U]
- [ ] I can open a request and see its full history and comments.

**B4. As an agent, I respond when a team leader marks my request Needs Info.**
- [ ] My Requests shows the requests that need my input at the top. This is an in-app indicator only, with no email or Teams message. [U]
- [ ] I can add a comment or files, which moves the request back to **In Review**.

### Epic C — Review and resolve (team leader)

**C1. As a team leader, I see a queue of open requests.** [U]
- [ ] The queue shows New, In Review and Needs Info requests, sorted by priority and then age.
- [ ] I can filter by type, status, assignee and agent.
- [ ] Requests open longer than **1 business day** (the SLA) are highlighted. [U]

**C2. As a team leader, I pick up a request.**
- [ ] Picking it up assigns it to me and sets **In Review**, and the Zoho Task is updated.
- [ ] Two team leaders can't work on the same request: the second one sees who already has it.

**C3. As a team leader, I check and apply the change.** [U]
- [ ] I see the request alongside the **current** values from Zoho for each mapped Lead field, as a before/after comparison.
- [ ] "Apply & Complete" runs the request type's configured Zoho actions using **my own Zoho login**. [U] The actions are: update fields, set fixed values (for example Lead Status for DNC) and upload attachments.
- [ ] On success, the request becomes **Completed** and the Zoho Task is marked Completed.
- [ ] If any Zoho write fails (for example I lack permission or a value is invalid):
  - the request stays **In Review**;
  - I see a plain-language error that says which actions succeeded and which failed;
  - retrying runs only the failed actions.

**C4. As a team leader, I reject a request or ask for more info.** [U]
- [ ] Rejecting requires a reason, and the reason is written to the Zoho Task.
- [ ] Needs Info requires a comment, and the request then appears as "needs input" for the agent who raised it.

### Epic D — Audit and reporting [U]

**D1. Every action is audited.**
- [ ] Every status change, comment, file upload, Zoho write and admin configuration change is logged with who, when, what, and the before/after values.
- [ ] The audit log is append-only: no one can edit or delete entries through the app.

**D2. As a team leader, I see basic metrics.**
- [ ] Counts by status and type.
- [ ] Median time to complete.
- [ ] Requests breaching the 1-business-day SLA.

### Epic E — Administration (new in v2) [U]

**E1. As an admin, I manage users and roles.**
- [ ] I see users waiting for approval, each with the role suggested from their Zoho profile.
- [ ] I can confirm or change a role (agent, team leader, admin) and deactivate a user.
- [ ] I can maintain the mapping from Zoho profile to suggested role.

**E2. As an admin, I create and edit request types.**
- [ ] I can create a type with a name, a description and a list of form fields (label, input type, required, help text).
- [ ] For each field I choose a Zoho action:
  - update a Lead field, picked from Zoho's **live Lead field list**;
  - set a fixed value, picked from that field's picklist values where it has them;
  - attach files.
- [ ] Publishing a type is blocked unless every mapping points to an existing, writable Lead field, and every value is valid for that field's type and picklist.
- [ ] Editing a type affects only new requests. Existing requests keep the definition they were raised with. [A]
- [ ] I can preview the form an agent will see before publishing.

**E3. As an admin, I deactivate a request type.**
- [ ] A deactivated type no longer appears for new requests.
- [ ] Existing requests of that type remain visible and can still be resolved.

**E4. As an admin, I configure SLA settings.**
- [ ] I can set the SLA (default **1 business day** [U]), the business hours, the timezone and holidays. [A, the holidays and default hours]

**E5. As a team leader, I propose a Settings change, and the admin approves it.** (ADR-0006)
- [ ] I can submit an SLA or request-type change as a proposal instead of applying it.
- [ ] An admin sees pending proposals, and approves them (the change is applied) or rejects them with a reason.
- [ ] Approving fails clearly if the item changed after the proposal was made.
- [ ] Every proposal, approval and rejection is in the audit log.

**E6. As an admin, I invite a person with a role.** (ADR-0006)
- [ ] I can invite an email with a role. The invite lasts 7 days [A] and I can revoke it while pending.
- [ ] When the person first signs in with that email, they get that role and are active.

## 7. Non-functional requirements (confirmed in review [U])

| Area | Requirement |
|---|---|
| Reliability | A request is never lost. It's saved before any Zoho call, and failed Zoho syncs are retried and visible. |
| Security | Zoho tokens are encrypted at rest; cookies are httpOnly, secure and SameSite; no PII in logs; there are role checks on every API endpoint. |
| Privacy | Evidence files are only accessible to signed-in users with an approved role. |
| Performance | Pages load in under 2 s, and Lead search returns in under 3 s (bounded by Zoho). |
| Availability | Business hours. Planned downtime is acceptable. |
| Scale | Tens of users and hundreds of requests per day. Must stay within Zoho API limits. |
| Environments | Local development and staging use a **Zoho sandbox org**. Production uses production Zoho. |
| Browser | Current Chrome and Edge on desktop. |
| Accessibility | Keyboard navigable, with labels on all form fields. |

## 8. Out of scope for Phase 1 [U]

- Automatic intake from the email or SMS inboxes.
- Customer-facing portal.
- Email or Teams notifications. Phase 1 uses in-app indicators only.
- Requests about Contacts or Accounts. Requests are **always about Leads**.
- AI or agentic resolution (Phase 2).

## 9. Phase 2 outline (AI-DLC, not committed)

1. **Data:** use the Phase 1 completed and rejected requests as a labelled dataset (request → correct action).
2. **Agent:** a Claude-based agent with tools that call the same Zoho service layer and run the same request-type mappings.
3. **Shadow mode:** the agent proposes a resolution and the team leader still decides. We measure agreement.
4. **Supervised mode:** the agent applies the change, and the team leader reviews afterwards (correct / incorrect plus a reason). High-risk types such as DNC can stay in "approve before apply". [A]
5. **Review dashboard:** accuracy by request type, override rate, and time saved.
6. **Open:** which Zoho identity the AI writes as (assumption A9). Needs an ADR.

## 10. Decisions and remaining items

### Resolved in review

| # | Question | Decision [U] |
|---|---|---|
| Q1 | Can agents see other agents' requests? | Yes, all requests. |
| Q2 | How are roles assigned? | Pre-filled from the Zoho profile and confirmed by the admin. The admin's choice is final. |
| Q3 | What is DNC in Zoho? | The **Lead Status** field, a single field. The admin picks the DNC value. |
| Q4 | Other request types? | None fixed now (name change, phone change and unsubscribe are likely). The admin adds types from the dashboard, with Zoho field mapping. |
| Q5 | SLA | 1 business day. |
| Q6 | Notifications | No email or Teams notifications; in-app indicators only. *(This is my reading of your answer "not needed, that's fine". Please correct me if you meant something else.)* |
| Q7 | Leads, Contacts or Accounts? | Always Leads. |

### Still open (being researched by the owner; must close before the Stage 3 gate)

| # | Item | Why it matters |
|---|---|---|
| A1 | Can agents' Zoho profiles create **Tasks** linked to Leads and upload **Attachments**? | B2 creates the Task under the agent's own login. If the profile can't do this, we need a profile change or a different flow. |
| A2 | Can team leaders' profiles edit the Lead fields we map (address, Lead Status, …)? | C3's "Apply & Complete" depends on it. |
| A7 | Is a **Zoho sandbox org** available for development? | Without one, dev and testing would touch production data. |
| T1 | What are the default business hours and timezone for the SLA? | It's configurable (E4), but we need a sensible default. |
