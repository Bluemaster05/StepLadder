import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UsersService } from '../users/users.service';
import { Role } from '../users/enums/role.enum';
import { MikroORM, RequestContext } from '@mikro-orm/core';

async function bootstrap() {
  const [email, password] = process.argv.slice(2);

  if (!email || !password) {
    console.error('Usage: yarn create:teacher <email> <password>');
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const usersService = app.get(UsersService);
    const orm = app.get(MikroORM);

    await RequestContext.create(orm.em, async () => {
      const existingUser = await usersService.findByEmail(email);
      if (existingUser) {
        console.error(`User with email ${email} already exists.`);
        process.exitCode = 1;
        return;
      }

      const user = await usersService.create(email, password, Role.TEACHER);
    });
  } catch (error) {
    console.error('Failed to create teacher user:', error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void bootstrap();
