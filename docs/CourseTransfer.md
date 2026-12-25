# Moving courses and labs between servers

Teachers can move their own work to another StepLadder server, such as from staging to
production, on **Manage > Import and export**. It exports to one `.stepladder` file, which they
import on the other server.

To move a whole server with everyone's accounts and submissions instead, see
[Deployment.md](Deployment.md#moving-from-an-install-without-docker).

## For teachers

1. On the old server, open **Import and export**, choose courses, labs and grader configs, and
   click **Export**.
2. Create an account on the new server. An admin has to make it a teacher account.
3. On the new server, open the same page and choose the file.
4. Read the list of things to check, then run a lab or submit to a step to see that it grades.

| Moves | Stays behind |
| --- | --- |
| Courses, assignments and steps, including drafts, open and due dates, what's published and what's closed | Students, TAs and invites |
| Attachments, grading files and grading notes | Submissions, grades and grading runs |
| Playground labs with their grader and samples | Lab runs and shell sessions |
| Your grader configs. Those used by a course or lab you choose are added for you | The app default config |
| | Accounts, passwords and agent access tokens |

- Importing only adds. Importing the same file twice makes a second copy of its courses and labs,
  but reuses grader configs that are identical.
- If any part of a file can't be imported, nothing is added.
- Links inside instructions are kept as written, so one to a page on the old server still goes
  there.
- Lab samples are exported as they are. Leave a lab out if its samples are real student work that
  shouldn't leave the server.

## What the import changes to fit

The two servers may have different limits. The import lists each change it makes:

| On the new server | The import |
| --- | --- |
| Lower time, memory or upload limits | Lowers the value to the limit |
| Docker in grading runs isn't available | Turns off **Allow Docker** |
| A grader image isn't offered | Switches to the default image |
| The app default config is different | Keeps the step on the app default, and says which settings differ |
| An autograded step has no grading file | Imports it as a draft |

## For admins

- **Both servers need a version with this page.** The new server must be the same version or newer.
- A file can be as large as the platform's upload limit (**Grader configs > Platform limits**). Raise
  it on the new server if a teacher's export is refused, or have them export fewer courses at a
  time.
- Grader images build again on the new server after an import, so the first runs may wait.

## File format

A gzipped tar: `manifest.json` first, then the files it mentions as `files/0`, `files/1` and so on.
The manifest's fields are the classes in
[`transferFormat.ts`](../server/src/transfer/transferFormat.ts), and an import checks every one the
way saving in the app does, because the file may have been edited.

When changing it, keep files from older versions importing: add only optional fields, and raise
`TRANSFER_VERSION` for a change that an older server would get wrong. A new column on a course,
assignment, step, lab or grader config has to be added to the export and import by hand.
