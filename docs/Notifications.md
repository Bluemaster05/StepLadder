# Notifications

The bell in the top bar shows what happened since the user last looked: the newest 8, with a link to the **Notifications** page for the rest. Each one opens the page it is about and is marked as read when clicked. The app checks for new ones every 20 seconds while the tab is visible. One that arrives also pops up at the bottom of the page for a few seconds; several at once share one pop-up. What came in before the app was opened only counts on the bell.

Everyone can turn each notification on or off on the **Settings** page, separately for the app and for email. All of them start on.

**Mute this course**, a switch on each course's page, stops that course's notifications for that user, in the app and by email. Grades, fully graded assignments, due date reminders and course enrollment still come through. Archived courses don't have the switch, as they send nothing.

| Notification | Who gets it | When | Emailed |
|---|---|---|---|
| Due date reminders | Students | Once, within a day of the due date, if they haven't finished | Yes |
| Grades and feedback | Students | A teacher or TA grades, checks off or leaves feedback on their work. In the app only: a teacher sets a step or assignment grade by hand | Yes |
| Assignment fully graded | Students | Once per assignment, when its last step gets a grade | Yes |
| New assignments | Students | An assignment is published, or its open date comes (checked every 15 minutes) | No |
| Due date changes and extensions | Students | The due date moves, or they get their own due date or extra attempts | No |
| Course enrollment | Students and TAs | They are added to a course, join by invite, or their role changes | No |
| Grading summary | Teachers and TAs | Each morning, if submissions are waiting | Yes |
| Autograder errors | Teachers and TAs | A student's work couldn't be autograded, at most once a day per step | No |
| Failed platform jobs | Platform admins | A platform job fails | Yes |
| User feedback | Platform admins | Someone sends feedback, on servers that collect it | No |
| Account security | Everyone | A password reset or email change was asked for. Can't be turned off, so it isn't on the Settings page | Yes |

[Email.md](Email.md) says more about when the emailed ones are sent.

## Emails without a notification

- **Verify email:** the banner at the top of the app says the same until it's done.
- **Choose a first password:** the person can't sign in yet.
- **Confirm new email:** goes to the new address. The account itself gets the Account security notification, without the link, since opening the link from the inbox is what proves the address is theirs.
- **Course invite:** goes to people without an account. They get Course enrollment once they join.
- **Test email:** only checks the mail server.

## How it works

- `notification` holds each user's list. The text is written when it happens (`server/src/notifications/inAppMessages.ts`), so it still reads right after an assignment is renamed. Due dates are stored as dates and written in the reader's time zone.
- `notification_preference` holds each choice as `in_app_enabled` and `email_enabled`. Null means never changed, so the default in `notificationTypes.ts` applies.
- `course_mute` has a row for each user who muted a course. `mutedWithCourse` in `notificationTypes.ts` says which notifications that stops. In-app ones are left out in `saveInAppNotifications`, and the grading summary leaves the course out itself, as it covers several.
- `notification_sent` keeps send-once notifications from going out twice. Emails and in-app ones are recorded apart (`in-app:` keys), so one that fails doesn't hold back the other.
- `assignment.announced_at` is when students were told an assignment opened. Hiding it and publishing it again doesn't announce it twice.
- The **Delete old notifications** job removes ones older than 120 days, read or not.

Unlike emails, in-app notifications also go to accounts that haven't verified their email.

| Service (`server/src/notifications/`) | What it does |
|---|---|
| `InAppNotificationsService` | Adds notifications (`deliver`), and lists and marks them as read |
| `NotificationsService` | Settings, and the ones that are also emailed |
| `EventNotificationsService` | The ones that only show in the app |

## Adding a notification

1. Add it to `NotificationType` and `NOTIFICATION_TYPES` in `notificationTypes.ts`, and add a migration for the check constraints on the three tables.
2. Write its text in `inAppMessages.ts`.
3. Set `mutedWithCourse` if muting a course should stop it. If it's also emailed, the code that sends it has to check `courseMutes` too.
4. If it's only in the app, add a method to `EventNotificationsService` and call it after the change is saved. If it's also emailed, set `hasEmail` and follow "Adding an email" in [Email.md](Email.md).
5. Pass a `onceKey` when it may only go out once, and the `courseId` when it's about a course.
