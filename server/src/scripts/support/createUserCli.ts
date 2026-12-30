import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { MikroORM, RequestContext } from '@mikro-orm/core';
import { AppModule } from '../../app.module';
import { UsersService } from '../../users/users.service';
import { Role } from '../../users/enums/role.enum';
import {
  isCommonPassword,
  MIN_PASSWORD_LENGTH,
} from '../../common/validation/newPassword';
import { readPassword } from './readPassword';

/** Creates one account from the command line; shared by the create:* scripts. */
export async function createUserFromCli(
  args: string[],
  roles: Role[],
  usage: string,
) {
  // Not the password: spaces in it are part of it
  const [email, typedPassword, firstName, lastName] = args.map((arg, i) =>
    i === 1 ? arg : arg.trim(),
  );
  if (!email || !typedPassword || !firstName || !lastName) {
    console.error(`Usage: ${usage}
Give - as the password to be asked for it.`);
    process.exitCode = 1;
    return;
  }
  const password =
    typedPassword === '-' ? await readPassword('Password: ') : typedPassword;
  if (password.length < MIN_PASSWORD_LENGTH || isCommonPassword(password)) {
    console.error(
      `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters that is hard to guess.`,
    );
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

      const user = await usersService.create(
        {
          email,
          password,
          firstName,
          lastName,
          roles,
        },
        // Whoever runs the script typed the email, so it needs no link
        { emailVerified: true },
      );
      console.log(`Created ${user.email} with roles ${user.roles.join(', ')}.`);
    });
  } catch (error) {
    console.error('Failed to create user:', error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}
