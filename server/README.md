<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ yarn install
```

## Compile and run the project

```bash
# development
$ yarn run start

# watch mode
$ yarn run start:dev

# production mode
$ yarn run start:prod
```

### Grading worker

Autograding runs in its own process, separate from the API. The API only adds jobs to the
Redis queue; the worker runs them in Docker containers and writes grades back to the database.
Run it next to the API (it needs the same `.env`, Redis, Postgres and Docker):

```bash
# watch mode (builds to dist-worker/ so it doesn't clash with the API's dist/)
$ yarn run start:worker:dev

# production mode (after yarn build)
$ yarn run start:worker:prod
```

Without a worker running, submissions stay `QUEUED` until one starts. Both processes read and
write uploads under `STORAGE_DIR` (default `./storage`), so point them at the same folder.

Graders run in a platform image: an approved public image (Node.js, Python, Java, .NET, C/C++
or a minimal Ubuntu, listed with their details in `src/grader-configs/graderImageCatalog.ts`)
plus what grading needs (`python3`, `strace` and a `node` user with uid 1000), defined in
`src/submissions/graderImages.ts`. The worker builds any missing ones on startup, which needs
internet access and several GB of downloads the first time; changing a Dockerfile there makes
the next run build a new image. To check every image can really grade, run
`GRADER_IMAGE_SMOKE=1 yarn test:run docker.spec` (needs Docker). Saved activity logs (for grader configs with the activity log
on) are kept under `STORAGE_DIR/activity-logs` and deleted with their runs.

Each run uses two containers: one for the grader and one for the submission. Submissions wait until
their step's grader has passed the grader check. If the teacher turned on `single_container` for the step,
there is one container, no check, and nothing stops a submission from changing its score. The two run at once, so a run needs the config's memory limit plus its student memory limit.
See [docs/GradingIsolation.md](../docs/GradingIsolation.md). Graders reach the submission through the
`submission` command and imports in `grader-tools/`. After changing the Java or .NET import's source,
run `yarn imports:build` (needs Docker) and commit the result.

Grader configs can allow Docker inside grading runs ("Allow Docker in grading runs" on the
Setup tab). That needs [Sysbox](https://github.com/nestybox/sysbox) installed on the Docker host
the worker uses, and `GRADER_DOCKER_ENABLED=true` for both the API and the worker. Images
those configs list are downloaded once (each at most the platform's image size limit) and
kept under `STORAGE_DIR/docker-images`; the "Remove unused Docker images for runs" job deletes
ones no config or lab lists any more. Each Docker run may use `GRADER_DOCKER_DISK_MB`
(default 10240) of host disk before the worker stops it.

## Collect feedback about StepLadder

Set `USER_FEEDBACK_ENABLED=true` in `.env` and restart the API. Everyone signed in gets a
"Send feedback" page, and platform admins get a Feedback page (Manage > Feedback) to read
what was sent and delete it. It's meant for people developing StepLadder, so it's off by
default and the production setup in `deploy/` doesn't offer it. While it's off there are no links
to the pages, and sending, reading or deleting feedback answers 404.

## Create staff accounts

Students sign up themselves. Teachers and platform admins are created from the command line
(a platform admin can also create teachers through `POST /api/users/teacher`):

```bash
# teacher
$ yarn create:teacher <email> <password> "<first name>" "<last name>"

# platform admin
$ yarn create:admin <email> <password> "<first name>" "<last name>"

# teacher who is also a platform admin
$ yarn create:admin <email> <password> "<first name>" "<last name>" --teacher
```

Give `-` as the password to be asked for it instead, so it isn't kept in your shell's history.

A platform admin can also make a student or teacher a **platform viewer** (Manage > Users, then
the account type). Viewers can read Grader configs, Jobs, Logs, Performance, Storage and Feedback
for the whole platform, but can't change anything there. A new admin route is closed to them until
it is marked `@PlatformViewers()`.

## Run tests

```bash
# unit tests
$ yarn run test

# e2e tests
$ yarn run test:e2e

# test coverage
$ yarn run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ yarn install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
