import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import {
  Agent,
  csrf,
  guest,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers/auth';
import { seedUser } from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

interface UserBody {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
}

describe('User names (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let admin: Agent;
  let teacher: Agent;
  let student: Agent;
  let studentUser: User;

  const write = async (
    agent: Agent,
    method: 'patch' | 'post',
    url: string,
    body: object,
    status: number,
  ) =>
    agent[method](url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'names.admin');
    const teacherUser = await seedUser(em, Role.TEACHER, 'names.teacher');
    studentUser = await seedUser(em, Role.STUDENT, 'names.student');

    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('POST /api/auth/register', () => {
    const register = (body: object) =>
      request(app.getHttpServer()).post('/api/auth/register').send(body);

    it('stores the trimmed name and returns it on the profile', async () => {
      const email = uniqueEmail('names.register');
      const res = await register({
        email,
        password: TEST_PASSWORD,
        firstName: '  Ada ',
        lastName: ' Lovelace  ',
      }).expect(201);
      expect(res.body).toMatchObject({
        firstName: 'Ada',
        lastName: 'Lovelace',
      });

      const agent = await loginAs(app, email);
      const profile = await agent.get('/api/auth/profile').expect(200);
      expect(profile.body).toMatchObject({
        firstName: 'Ada',
        lastName: 'Lovelace',
      });
    });

    it.each([
      ['a missing first name', { lastName: 'Lovelace' }],
      ['a missing last name', { firstName: 'Ada' }],
      ['a blank first name', { firstName: '   ', lastName: 'Lovelace' }],
      [
        'a name over 100 characters',
        { firstName: 'A'.repeat(101), lastName: 'L' },
      ],
    ])('refuses %s', async (_, name) => {
      await register({
        email: uniqueEmail('names.bad'),
        password: TEST_PASSWORD,
        ...name,
      }).expect(400);
    });
  });

  describe('PATCH /api/auth/profile', () => {
    it('changes the signed-in user’s own name', async () => {
      const res = await write(
        student,
        'patch',
        '/api/auth/profile',
        { firstName: 'Grace', lastName: 'Hopper' },
        200,
      );
      expect(res.body).toMatchObject({
        id: studentUser.id,
        firstName: 'Grace',
        lastName: 'Hopper',
      });
      const profile = await student.get('/api/auth/profile').expect(200);
      expect(profile.body).toMatchObject({
        firstName: 'Grace',
        lastName: 'Hopper',
      });
    });

    it('refuses a blank name', async () => {
      await write(
        student,
        'patch',
        '/api/auth/profile',
        { firstName: 'Grace', lastName: ' ' },
        400,
      );
    });

    it('needs a signed-in user', async () => {
      await write(
        await guest(app),
        'patch',
        '/api/auth/profile',
        { firstName: 'Grace', lastName: 'Hopper' },
        401,
      );
    });
  });

  describe('PATCH /api/users/:id/name', () => {
    it('lets a platform admin change anyone’s name', async () => {
      const res = await write(
        admin,
        'patch',
        `/api/users/${studentUser.id}/name`,
        { firstName: 'Katherine', lastName: 'Johnson' },
        200,
      );
      expect(res.body).toMatchObject({
        firstName: 'Katherine',
        lastName: 'Johnson',
      });
    });

    it('is for platform admins only', async () => {
      const body = { firstName: 'Nope', lastName: 'Nope' };
      const url = `/api/users/${studentUser.id}/name`;
      await write(teacher, 'patch', url, body, 403);
      await write(student, 'patch', url, body, 403);
    });

    it('returns 404 for a user that does not exist', async () => {
      await write(
        admin,
        'patch',
        '/api/users/999999/name',
        { firstName: 'Ada', lastName: 'Lovelace' },
        404,
      );
    });
  });

  describe('GET /api/users/search', () => {
    // Last names only this test uses, so other tests' users don't match
    const tag = `Zq${Date.now()}`;
    beforeAll(async () => {
      const em = ctx.orm.em.fork();
      await seedUser(em, Role.STUDENT, 'names.s1', {
        firstName: 'Brooke',
        lastName: `${tag}b`,
      });
      await seedUser(em, Role.STUDENT, 'names.s2', {
        firstName: 'Alma',
        lastName: `${tag}a`,
      });
      // Made before names were stored: no last name
      await seedUser(em, Role.STUDENT, 'names.s3', {
        firstName: `${tag}ab`,
        lastName: '',
      });
    });

    const names = async (search: string) => {
      const res = await admin
        .get('/api/users/search')
        .query({ search })
        .expect(200);
      return (res.body as { items: UserBody[] }).items.map(
        (u) => `${u.firstName} ${u.lastName}`,
      );
    };

    it('lists by last name, with no last name sorting by the first name', async () => {
      expect(await names(tag)).toEqual([
        `Alma ${tag}a`,
        `${tag}ab `,
        `Brooke ${tag}b`,
      ]);
    });

    it('matches across first and last name', async () => {
      expect(await names(`brooke ${tag}`)).toEqual([`Brooke ${tag}b`]);
    });
  });
});
