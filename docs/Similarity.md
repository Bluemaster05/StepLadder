# Similarity Checks

StepLadder compares students' submissions on each step and shows course staff the ones that
look alike. It gives a person something to look at. It never decides anything, never changes a
grade, and is never shown to students.

## For teachers and TAs

- **Where:** the Similarity panel on an assignment opens its similarity page. The grader also
  shows who the open submission is similar to, and has **Flag similarity**.
- **Groups:** five students with the same solution are one group, not ten pairs. One student can
  be dismissed and the rest of the group stays.
- **Flags by hand:** staff can link two students, or flag one submission with a note.
- **Who can confirm and dismiss:** the teacher, and TAs when the assignment's settings allow it.
  TAs can always see flags and add their own.
- **Decisions stay** for as long as the same attempts are compared. When a student's newer attempt
  matches again, the flag opens again.

Step settings (**Points and attempts** tab):

| Setting | Default | What it does |
|---|---|---|
| Check for similar submissions | On | Off removes the step's open automatic flags |
| Custom match threshold | 70% | How much of the shorter submission must be in the other |
| Custom starter code cutoff | 30% | Code shared by more of the class than this is left out |

## How it works

The code is in `server/src/similarity/`; `engine/` has no database or Nest in it.

1. **Trigger.** Submitting, grading, deleting a submission or saving a step queues a scan
   (`similarity-queue.service.ts`). Everything on a step within the same 30 seconds shares one
   scan, which runs in the worker process. If Redis is down the submission still goes through and the
   next one queues a scan.
2. **Which attempt.** One per student now in the course: the one whose grade counts, or the latest
   while none is graded. Work by course staff is left out. When these and the settings are the same as last
   time, the scan stops here.
3. **Reading.** Zips are read without unpacking them to disk. Installed packages, build output,
   lockfiles, minified files, data and binaries are left out.
4. **Fingerprints.** Code becomes tokens: comments and spacing are dropped, and every name, number
   and string is the same as any other. Prose becomes words. Winnowing (the algorithm behind MOSS)
   picks about one hash in 4.5 tokens. They are stored, so an attempt is only read once.
5. **Comparing.** Students are compared through the fingerprints they share, so students with nothing
   in common cost nothing. PDFs, images and Office files only match when they are the same file.
6. **Saving.** At most the 10 strongest matches per student are kept, grouped by who is connected.

### What a score means

`score` is how much of the shorter submission is in the other, with starter code left out. For
eight independent solutions to the same small assignment, scores were 0 to 20%. The same solution
with everything renamed, reordered and reformatted scored 90% (`engine/scoreStep.spec.ts`).

### When a step says something about its check

- **The threshold was raised.** Over 60% of the class ended up in one group, so the step is too
  short or too uniform for its threshold. It goes up 5 points at a time until groups mean something.
- **Submissions were not compared** because nearly all of their code is shared by much of the
  class. Either it's starter code handed in as it was, or one solution went around. Raise the cutoff
  to see which.

### Known limits

- In the first few submissions on a step, starter code can't be told from copied code yet, so there
  may be flags that go away once a fourth student submits.
- Code rewritten line by line, or in another language, isn't found.
- Only submissions on the same step are compared.

## Limits and cost

All limits are in `engine/limits.ts`. Whatever comes in, one scan does a bounded amount of work, and
gives other work in the process a turn about every 15 ms.

| Limit | Value | Above it |
|---|---|---|
| Text read per submission | 300 files, 1 MB each, 5 MB in all | The rest is left out, and staff are told |
| Fingerprints per submission | 20,000 (about 90,000 tokens) | Sampled |
| Fingerprints per scan | 4 million | Sampled |
| Comparisons per scan | 600 million | Sampled |
| Matches stored | 10 per student | The weakest are dropped |

Sampling keeps the smallest hashes. That is the same choice for every student, so scores stay right.

Measured on a development machine, in the worker, from reading the uploads to saving the flags:

| Step | First scan | Again |
|---|---|---|
| 250 students, 300 lines of starter code each | 2.6 s | 0.09 s |
| 250 students, all different | 2.3 s | 0.05 s |
| 80 students, 8,000 lines each | 2.7 s | 0.4 s |
| 12 students, 12 MB of code each (5 MB read) | 2.4 s | 0.1 s |

Comparing alone took 0.4 s for 3,000 different programs and 2.8 s for 3,000 identical ones
with the starter code filter off, which is the worst case.

## Trying it

`yarn mikro-orm seeder:run --class=SimilaritySeeder` adds a **Similarity Lab** course for
`dakota@example.com` with a step for each kind of class: shared starter code, rings of students,
a solution that went around, very large projects, damaged and hostile zips. Start the worker and
press **Check now** on an assignment's similarity page.

To time the comparison for bigger classes (takes about 20 seconds):

```bash
SIMILARITY_BENCH=1 yarn vitest run src/similarity/engine/scale.bench.spec.ts --reporter=default
```

After changing how tokens or fingerprints are made, raise `ENGINE_VERSION` so stored ones are made
again.
