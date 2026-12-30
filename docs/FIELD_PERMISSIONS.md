# Who can read and change which fields

The server checks every rule below. A form or script that sends extra fields
(`role`, `status`, someone else's `employeeId`, an `id`) gets them ignored: every
action parses input with a zod schema that drops unknown keys, then builds the
row from named fields. Nothing saves a raw request body.

Roles: **admin**, **hr** (People team), **manager**, **recruiter**, **employee**.
"Pay access" = admin, or HR with compensation access switched on.

## A person's profile (`updateEmployee`, `saveMyDetails`)

| Field                                                    | Read                                                 | Change                                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Name, title, department, office, manager, photo, skills  | Everyone in the company                              | Title, department, office, manager: People team. Skills, bio, phone: the person or the People team |
| Work email                                               | Everyone                                             | People team (must be unique)                                                            |
| Role                                                     | Everyone                                             | People team; only admins make admins or change an admin; nobody changes their own role  |
| Compensation access, confidential pay                    | People team                                          | Admins                                                                                  |
| Personal email, address, emergency contact               | The person, the People team                          | The person, straight away                                                               |
| Bank details, tax and statutory ids                      | The person, people with pay access                   | The person proposes; the People team approves. Only these four fields leave a stored proposal |
| Salary, payslips, raises                                 | The person, people with pay access (managers only if the company allows it, never confidential pay) | People with pay access                                     |
| Password hash, sessions, two-step seed, invite, email and calendar tokens | Nobody (not in pages, not in the admin export) | The person, through account settings                                        |

## Requests (leave, expenses, regularisations, time sheets)

| Field                       | Change                                                                 |
| --------------------------- | ---------------------------------------------------------------------- |
| Owner (`employeeId`)        | Always the person signed in; never taken from the form                 |
| Status, step, decided by    | Only through `decide`, by the approver; never your own request         |
| Amount, dates, reason       | The owner, when filing; the owner can cancel while pending             |

## Company records

| Record                                      | Change                                      |
| ------------------------------------------- | ------------------------------------------- |
| Company settings, plan, API keys, webhooks  | Admins                                      |
| Policies, templates, leave types, holidays  | People team                                 |
| Payroll runs, pay rules, bands              | People with pay access                      |
| Tickets                                     | Requester may only resolve their own; the helpdesk team and the assignee change status, priority, category and assignee |

## Proof

`scripts/security/attack.cjs` (run on a local build) sends hand-made forms with
extra fields and checks the database afterwards:

- own profile with `role=admin`, a new title, pay access, manager and email → only the phone changes
- "my details" with role, pay access and manager → none change
- an expense with someone else's id, `status=approved` and a chosen id → filed as mine, pending
- leave with someone else's id and `status=approved` → mine and pending
- no secret field names in any page payload; no other person's bank number on their profile page
- the admin export leaves out two-step seeds, tokens, key hashes and webhook secrets
