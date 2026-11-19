# 05 — UI Wireframes

**Stage:** 2 · **Status:** APPROVED 2026-11-19

These are low-fidelity layouts. They show **what is on each screen and where**, not the colours or fonts. Mantine components supply the actual styling ([ADR-0001](adr/0001-tech-stack.md)).

## Navigation by role

| Agent | Team leader | Admin |
|---|---|---|
| New request · My requests · All requests | Queue · All requests · New request · Metrics | Users · Request types · Settings · Sync issues · Audit |

---

## W1. Sign-in / waiting for approval (A1)

```
┌──────────────────────────────────────────┐
│            LK Ticket Hub                 │
│                                          │
│       [  Sign in with Zoho  ]            │
└──────────────────────────────────────────┘

┌──────────────────────────────────────────┐
│  You're signed in as jane@…              │
│  ⏳ Waiting for an admin to approve your  │
│     access. Suggested role: Agent        │
│                              [Sign out]  │
└──────────────────────────────────────────┘
```

## W2. New request (B1, B2)

```
┌─ New request ───────────────────────────────────────────────────────────┐
│ 1. Lead      [ search name / phone / email…            🔍 ]              │
│              ┌───────────────────────────────────────────────────────┐   │
│              │ Jane Doe · (555) 010-2000 · jane@x.com · 12 Oak St    │   │
│              │ Status: Contacted                              [Pick] │   │
│              └───────────────────────────────────────────────────────┘   │
│                                                                          │
│ 2. Type      ( Address change ▾ )                                        │
│   ⚠ An open "Address change" request already exists for this Lead:       │
│     SR-000118 · In Review · raised by Sam — [View]                       │
│                                                                          │
│ 3. Details   Channel ( Email | SMS )   Received [ 2026-11-19 09:40 ]     │
│              Priority ( Normal | Urgent )                                │
│              Customer message  [ paste original message …            ]   │
│                                                                          │
│ 4. Type fields   ← generated from the request-type definition            │
│              Street* [            ]  City* [        ]                    │
│              State*  [   ]  ZIP* [      ]                                │
│              Evidence [ Drop files or browse ]  PDF/JPG/PNG ≤ 25 MB      │
│                                                                          │
│              Agent notes [                                            ]  │
│                                          [Cancel]  [ Submit request ]    │
└──────────────────────────────────────────────────────────────────────────┘
```

After submitting: "✓ SR-000123 created". The Zoho Task badge shows *Syncing…*, then *Synced*.

## W3. Requests list: My / All (B3, B4)

```
┌─ My requests ─────────────── [My | All]  Status ▾  Type ▾  [search SR / lead] ┐
│ ● NEEDS YOUR INPUT (1)                                                        │
│  SR-000120  Evidence upload  John Roe     Needs Info   "Need clearer photo"   │
│ ───────────────────────────────────────────────────────────────────────────── │
│  #          Type             Lead         Status      Raised      Updated  Zoho│
│  SR-000123  Address change   Jane Doe     New         09:42       09:42    ✓  │
│  SR-000119  Do Not Contact   Ann Lee      Completed   Yesterday   10:05    ✓  │
│  SR-000117  Address change   Bo Kim       In Review   Mon         Mon      ⟳  │
└──────────────────────────────────────────────────────────────────────────────┘
```

## W4. Team-leader queue (C1, C2)

```
┌─ Queue ────────── Status ▾ Type ▾ Assignee ▾ Agent ▾  [☐ Overdue only] ───────┐
│  Pri  #          Type            Lead       Agent  Status     Age    Assignee │
│  🔴   SR-000101  Do Not Contact  M. Cruz    Sam    New        1d 3h  —   [Pick up]│  ← overdue (red row)
│  ●    SR-000123  Address change  Jane Doe   Priya  New        12m    —   [Pick up]│
│       SR-000117  Address change  Bo Kim     Sam    In Review  2h     Me  [Open]   │
│       SR-000120  Evidence        John Roe   Priya  Needs Info 5h     Alex [Open]  │
└──────────────────────────────────────────────────────────────────────────────┘
```

## W5. Request detail + resolve (C3, C4; the History panel comes from the audit log, D1; agents see the left column only)

```
┌─ SR-000123 · Address change · In Review · Assigned to you ── Zoho Task ✓ ─────┐
│ LEFT: request                       │ RIGHT: resolve (team leader)            │
│ Lead: Jane Doe  [open in Zoho ↗]    │ Changes to apply in Zoho                │
│ Channel: Email · Received 09:40     │ ┌────────────┬────────────┬───────────┐ │
│ Customer message:                   │ │ Field      │ Current    │ New       │ │
│  "I moved to 48 Pine Ave…"          │ │ Street     │ 12 Oak St  │ 48 Pine Av│ │
│ Answers: Street 48 Pine Ave …       │ │ City       │ Austin     │ Austin    │ │
│ Evidence: lease.pdf (1.2 MB) ⬇      │ │ ZIP        │ 78701      │ 78704     │ │
│                                     │ └────────────┴────────────┴───────────┘ │
│ History                             │ Attachments to upload: lease.pdf        │
│  09:42 Priya raised                 │                                         │
│  09:42 Zoho Task created            │ [ Apply & Complete ]                    │
│  10:15 Alex picked up               │ [ Needs info… ]   [ Reject… ]           │
│ Comments                            │                                         │
│  [ add a comment…        ] [Send]   │ If a step fails:                        │
│                                     │ ✓ Lead updated  ✗ lease.pdf upload:     │
│                                     │   "Zoho: file too large"  [Retry failed]│
└─────────────────────────────────────┴─────────────────────────────────────────┘
```

## W6. Admin: Users (E1)

```
┌─ Users ─────────── [Pending (2) | Active | Deactivated] ──── [Profile→role map]┐
│  Name        Email           Zoho profile     Suggested   Role        Action   │
│  Kim Lo      kim@…           Call Center      Agent       (Agent ▾)  [Approve] │
│  Raj P       raj@…           Team Lead        Team leader (TL ▾)     [Approve] │
└───────────────────────────────────────────────────────────────────────────────┘
```

## W7. Admin: Request-type builder (E2, E3)

```
┌─ Request type: Name change ──── v2 published · draft has changes ── [Active ●] ┐
│ Name [ Name change ]   Description [ Customer legal name change ]             │
│                                                                                │
│ FORM FIELDS                                   [+ Add field]                    │
│  ≡ First name   text   required   → Update Lead field ( First_Name ▾ )         │
│  ≡ Last name    text   required   → Update Lead field ( Last_Name ▾ )          │
│  ≡ Proof        file   optional   → Attach files to Lead                       │
│                                                                                │
│ FIXED VALUES ON COMPLETE                      [+ Add fixed value]              │
│  (none)                                                                        │
│                                                                                │
│ Zoho Task is always created on the Lead ✓                                      │
│                                                                                │
│ Validation: ✓ all fields exist in Zoho  ✓ all writable  ✓ types compatible     │
│                          [Preview agent form]  [Save draft]  [ Publish v3 ]    │
└────────────────────────────────────────────────────────────────────────────────┘
```

The Lead-field dropdown shows Zoho labels (with API names in grey) from the live field list. For a fixed value on a picklist field such as Lead Status, the value is chosen from that field's own picklist.

## W8. Admin: Settings (E4) and Sync issues

```
┌─ Settings ──────────────────────────────────┐  ┌─ Zoho sync issues ─────────────────────┐
│ SLA            [ 1 ] business day(s)         │  │ SR-000098 Task create  failed ×6       │
│ Business hours Mon–Fri [09:00]–[18:00]       │  │  "Token revoked for Sam" [Retry] [View]│
│ Timezone       ( America/New_York ▾ ) [A]    │  └────────────────────────────────────────┘
│ Holidays       [+ add date]                  │
│                                   [Save]     │
└──────────────────────────────────────────────┘
```

## W9. Metrics (D2)

Tiles: Open by status · Completed this week · Median time to complete · Overdue now. Below them is a table of counts by request type.
