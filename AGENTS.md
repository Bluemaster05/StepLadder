# Project Breakdown Description

This is a full-stack web application that allows students to submit and view assignments for their classes. It uses a RESTful API with authentication and authorization to secure the application.

## Architecture

- Frontend: React + TypeScript + Next.js
- Backend: Node.js + TypeScript + Nest.js + MikroORM

## Notable Libraries used

### Frontend


### Backend

# TypeScript Rules
- Never use `as any` for type assertions. Always use proper type casting or type guards.

# Common Issues
- Api client gives error for url string. Or type errors on data from the api client: make sure that the schema.d.ts files is up to date from the server. Run `yarn openapi:generate` in the client project to update the schema. This requires the backend project to be running.