import { Role } from '../users/enums/role.enum';
import { createUserFromCli } from './support/createUserCli';

void createUserFromCli(
  process.argv.slice(2),
  [Role.TEACHER],
  'yarn create:teacher <email> <password> <first name> <last name>',
);
