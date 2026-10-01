import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';

export type Agent = ReturnType<typeof request.agent>;

export const TEST_PASSWORD = 'e2ePassword123';

let emailCounter = 0;

// Unique per run so files never collide on the email unique constraint
export function uniqueEmail(label: string) {
  emailCounter++;
  return `${label}.${Date.now()}.${emailCounter}@test.local`;
}

export async function csrf(agent: Agent) {
  const res = await agent.get('/api/auth/csrf-token').expect(200);
  return res.body.token as string;
}

export async function loginAs(
  app: INestApplication<App>,
  email: string,
  password = TEST_PASSWORD,
) {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/api/auth/login').send({ email, password }).expect(201);
  // The agent attaches cookies when a request is created, so set the CSRF cookie now;
  // later `.set('X-CSRF-Token', await csrf(agent))` calls then match it
  await csrf(agent);
  return agent;
}

export function anonymous(app: INestApplication<App>) {
  return request(app.getHttpServer());
}

// Not logged in, but holding a CSRF cookie, so writes reach the auth check (401)
// instead of stopping at the CSRF check (403)
export async function guest(app: INestApplication<App>) {
  const agent = request.agent(app.getHttpServer());
  await csrf(agent);
  return agent;
}
