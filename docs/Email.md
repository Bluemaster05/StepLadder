# Email

StepLadder sends two kinds of email:

- **Account emails** always go out: verify your email, reset a forgotten password, choose a first password (accounts an admin makes), confirm a new email, and course invites.
- **Notifications** each user can turn off on the **Settings** page (user menu → Settings):

  | Notification | Who gets it | When |
  |---|---|---|
  | Due date reminders | Students | Once, within a day of an assignment's due date, if it has opened and they haven't finished it |
  | Grades and feedback | Students | When a teacher or TA grades, checks off or leaves feedback on their work |
  | Assignment fully graded | Students | Once per assignment, when its last step gets a grade from a teacher, a TA or the autograder |
  | Grading summary | Teachers and TAs | Each morning at 7 AM, if submissions are waiting for them to grade |
  | Failed platform jobs | Platform admins | When a scheduled platform job fails |

  Notification emails only go to verified addresses. Everyone starts with all of theirs on. Each of these also shows in the app, with a switch of its own; [Notifications.md](Notifications.md) lists those and the ones that aren't emailed.

### When an assignment counts as fully graded

Every published step has a grade: the student's newest attempt is graded, or a teacher set the step's grade. A step whose newest attempt is waiting, or whose grading failed, still needs one. Steps with no grading don't hold it up. Graded doesn't mean passed, so a low score counts.

The email lists each step's grade and the total. It takes the place of the "Grades and feedback" email for that last step, so the student gets one email instead of two. Later attempts and regrades don't send it again (`notification_sent` keeps track). It isn't sent for hidden assignments or archived courses, or to teachers and TAs trying a step.

`NotificationsService.notifyAssignmentGraded` runs after every saved grade and does this check. Autogrades are saved in the worker process, which only queues the email; the API process still sends it.

## How sending works

```
request ──► MailService.send() ──► Redis queue "email" ──► EmailWorker ──► SMTP server ──► inbox
            (returns at once)                              (renders the
                                                            template, retries)
```

1. Code calls `MailService.send({ template, to, data })` (`server/src/mail/mail.service.ts`). That only adds the message to a BullMQ queue in Redis, so a slow or broken mail server never slows down or fails a request.
2. `EmailWorker` (`server/src/mail/email.worker.ts`) runs in the API process. It renders the template to HTML and plain text, and hands it to the SMTP server with [Nodemailer](https://nodemailer.com/).
3. If sending fails, BullMQ tries again 6 times over about half an hour.

The backend never delivers mail itself. It hands each message to an SMTP server (Mailpit in development, your provider in production) or to Microsoft Graph, which delivers it.

## The Email page (where the mail server is set)

Platform admins set the mail server at **Manage → Email** (`/teacher/email`). Nothing about the mail server goes in `.env`. The page has:

- **Mail server:** SMTP or Microsoft 365 (Graph), then the SMTP host, port, security (STARTTLS or TLS), username, password, the From address, and the time zone for dates in emails. Saving takes effect with the next email, with no restart. The settings are one row in the `mail_settings` table.
- **Send a test email:** sends one right away with the saved settings, and shows the mail server's own error if it fails.
- **Emails StepLadder sends:** every email the app can send, grouped as Account, Notifications and Admin. Each shows who gets it, when, whether people can turn it off, and a preview (as the email or as plain text) made from sample data.

Until a host is saved (or Microsoft Graph is set up), nothing is sent: each email is written to the API log instead, links included (outside production). Tests run this way.

With a username and password set, the server must support encryption (STARTTLS or TLS), or sending fails: otherwise the password and every link would cross the network readable. Changing the SMTP host means entering the password again.

The password and the Microsoft client secret are never sent back to the browser. They're stored encrypted (AES-256-GCM) with a key made from `JWT_SECRET`, so a copy of the database alone doesn't reveal it. If `JWT_SECRET` changes, the page says the saved one can't be read; type it in again.

Links in emails point to `PUBLIC_APP_URL`, which stays in `.env` because the server needs it for other links too.

## Development: Mailpit

Mailpit is a fake mail server. It accepts every email and shows it in a web inbox, so nothing reaches a real person.

```sh
cd server
docker compose up -d mailpit
```

Then on the Email page set **SMTP host** `127.0.0.1`, **Port** `1025`, security STARTTLS, no username or password, and Save. Open **http://localhost:8025** to read what the app sends. Use "Send test email", sign up, use "Forgot password", or invite an email to a course to try it.

`yarn db:seed:fresh` empties the database, including these settings, so enter them again after reseeding.

## Production

Pick a provider and verify your sending domain with it. Then on the Email page enter its SMTP host, port (usually 587 with STARTTLS), username and password, and a From address on that domain, such as `StepLadder <noreply@your-domain.edu>`. Set the time zone to the school's, e.g. `America/New_York`, then use "Send test email". Also set `PUBLIC_APP_URL` in the server's `.env` so links point at the real site.

Every provider below accepts SMTP, so switching between them only changes these settings:

- **The school's Microsoft 365:** ask IT for a sending mailbox. Microsoft is phasing out plain SMTP passwords, so use Microsoft Graph (below) unless IT allows SMTP AUTH for that mailbox.
- **Resend**, **Postmark**, **SendGrid**, **Mailgun**, **Amazon SES:** sign up, add the DNS records they give you (SPF, DKIM, DMARC) to your domain, and use their SMTP settings.

### Sending through Microsoft Graph

This works when Microsoft 365 blocks SMTP passwords. It needs an app registration, which IT sets up once:

1. In the Entra admin center, register an app (single tenant) and add a client secret. Note when the secret expires: email stops then until a new one is saved.
2. Let it send mail, in one of two ways:
   - **Only from the StepLadder mailbox (better):** in Exchange Online PowerShell, give the app the `Application Mail.Send` role with a scope that covers just that mailbox ([RBAC for Applications](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)). Don't also grant Mail.Send in Entra, since that would allow every mailbox again. Changes can take up to 2 hours.
   - **From any mailbox:** add the Microsoft Graph application permission `Mail.Send` in Entra and grant admin consent.
3. On the Email page choose **Microsoft 365 (Graph)**, enter the tenant ID (or the school's domain), client ID and client secret, and set From to the mailbox's address. Save, then use "Send test email", which shows Microsoft's own error if it's refused.

Sent emails also show up in that mailbox's Sent Items. The code is `server/src/mail/graphTransport.ts`, a Nodemailer transport, so templates, the queue and retries work the same as with SMTP. The server needs outbound HTTPS to `login.microsoftonline.com` and `graph.microsoft.com`.

**Why the DNS records matter:** they prove you're allowed to send for your domain. Without them, mail lands in spam or is rejected.

## Email verification

- New sign-ups get a verification link (48 hours). The app shows a banner until it's used, with a button to send another (at most once a minute).
- **Course invites are only claimed once the email is verified.** Before, anyone who signed up with an invited student's email got into the course (issue #16).
- Using a password reset or welcome link also verifies the email, since the link came to that inbox.
- When an admin changes someone's email, the account is unverified again, and the new address gets a link.
- Accounts that existed before this feature were marked verified by the migration. Seeded accounts and ones made with `yarn create:teacher` / `create:admin` start verified.

## One-time links

Links are stored in `email_token`, which holds only a SHA-256 hash of each token, like refresh tokens. Each link works once and expires:

| Link | Page | Expires |
|---|---|---|
| Verify email | `/verify-email?token=` | 48 hours |
| Reset password | `/reset-password?token=` | 1 hour |
| Choose a first password | `/reset-password?token=&welcome=1` | 7 days |
| Confirm new email | `/confirm-email?token=` | 24 hours |

In production, nobody can log in until their email is verified. Logging in with the right password sends a new link, up to five an hour.

Sending a new link of the same kind cancels the older one. Changing the password or the email cancels every unused link that sets a password or changes the email. "Forgot password" answers the same way whether or not the email has an account, so it can't be used to find out who has one.

## Adding an email

1. Add its template name and data to `EmailTemplateData` in `server/src/mail/emailMessage.ts`.
2. Write the template as a React component in `server/src/mail/templates/` (see `accountEmails.tsx`), using `EmailLayout` and `ActionButton`. Notifications pass `settingsLink` so the footer links to the settings page.
3. List it in `server/src/mail/templates/index.ts` (TypeScript tells you if it's missing), and add it with sample data to `server/src/mail/templates/catalog.ts` so it shows on the Email page (a test fails if it's missing).
4. Send it with `mailService.send({ template: 'your-email', to, data })`.

For a new notification users can turn off, also follow [Notifications.md](Notifications.md#adding-a-notification), and send the email only to `notificationsService.recipients(...)`. A scheduled one is a platform job (see `server/src/notifications/jobs/`) registered in `JobsModule`, and uses `claimSend` so it goes out once.

## Scheduled notifications

These two run as platform jobs, so admins can see their runs and change their schedule on the Jobs page:

- **Send due date reminders** (`send-due-reminders`): every hour.
- **Send grading summary** (`send-grading-digest`): 7 AM daily, in the server's time zone to start with. Change the schedule or its time zone on the Jobs page.

`notification_sent` records each one sent, so a job that runs again sends nothing twice.
