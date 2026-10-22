import { Role } from '../users/enums/role.enum';
import { createUserFromCli } from './support/createUserCli';

const [email, password] = process.argv.slice(2);

void createUserFromCli(
  email,
  password,
  [Role.TEACHER],
  'yarn create:teacher <email> <password>',
);
