# Finding out why the app is slow

Platform admins and platform viewers have a **Performance** page (Manage > Performance, `/teacher/performance`).
It shows how long API requests take, which endpoints are slow, and how busy the server was.

## Where to look

1. **Did everything get slow at once?** Compare the response time chart with the Server charts
   below it.
   - *CPU* or *Memory* rose, often with *Grading runs*: the machine was overloaded.
   - *Database round trip* rose: the database was busy, or every connection was in use.
   - *API stalls* rose: code in the API process was holding up every other request.
2. **Is it one endpoint?** Sort the Endpoints table. Endpoints are in a section per controller,
   and a section's p50, p95 and p99 are those of its slowest endpoint.
   - *p99* finds what is slow for someone. *Total time* finds what costs the server most.
   - *In database* and *Queries* say where the time goes. Many queries usually means one per
     row in a loop.
3. **Why?** Pick the endpoint, then open one of its slowest requests. It lists the database
   queries that took the most time and how often each ran.

If Redis is down, the page says so at the top. Requests that need it wait about 2 seconds for it
(`FailFastQueue`), then fail or carry on without it.

If the page says requests are fast but the site feels slow, the time is going to the network or
the browser, which this doesn't measure.

## What is recorded

| Table | Rows | Contents |
|---|---|---|
| `request_timing` | One per request, in either request log mode | Route, status, duration, database time, query count. No users or bodies |
| `server_sample` | One per API process per minute | CPU, memory, event loop delay, database round trip, grading runs |
| `request_log` | Failed and slow requests (or all, by setting) | Everything the Logs page shows, plus the slowest queries without their values |

A request is slow from 1000 ms. Change that under Logs > Settings. An endpoint can have its own
limits (`endpoint_limit`): pick it on the Performance page, then **Set limits**.

- *Slow from* replaces the usual limit, for endpoints that are normally much quicker or slower.
- *Flag from* (off by default) also marks requests that take at least that long. They are always
  recorded, and the Logs page can show only those. It applies to new requests, not past ones.

"Worth a look" means an endpoint's p95 reaches its slow limit, or its requests average 20 or more
database queries (`endpointHint` in `client/src/app/components/admin-performance/types.ts`).

All three tables are cleared by the
"Delete old logs" job after the log retention set there.

Good to know:

- Database time includes waiting for a free connection. Queries running at the same time count once.
- Durations include uploading and downloading, so big files over slow connections look slow.
- Not timed: health checks, reading the logs or this page, the live output stream, and requests the
  browser abandoned before they became slow.
- Agents' tool calls all go through `POST /api/mcp`, so they show as one endpoint.
- Grading itself runs in the worker. Its times are on the grading runs page.

## In the code

`RequestLoggingMiddleware` (`server/src/logging/`) times each request. `QueryTimingLogger`
(`server/src/performance/`) is MikroORM's logger and adds every query to the request it ran for, so
new endpoints are measured without doing anything.
