# Desktop grader app

An Electron app teachers will run on their own PC to build and test autograders before
uploading them to the website. Not started yet.

It will grade with `@stepladder/grading-core` (in `packages/grading-core`), the same code the
website's grading worker runs, so a grader that passes here behaves the same once uploaded:

- `gradeRun` to grade a sample submission in Docker
- `validateGraderConfig` and `parseGraderConfigExport` to check configs exactly as the site does
- `planImages` and `buildLayerImage` to build setup and grader images with the same recipes
- `GRADING_CORE_VERSION`, compared with the site's `GET /api/grading-core/version`, to warn
  when this app grades with an older pipeline than the site

Teachers will need Docker Desktop installed. When the app is created, add a `package.json`
here with `"@stepladder/grading-core": "workspace:*"` and it becomes part of the workspace.
