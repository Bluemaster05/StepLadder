import { Role } from '../users/enums/role.enum';
import { createUserFromCli } from './support/createUserCli';

// --teacher makes the admin a teacher too, the one allowed combination of roles
const args = process.argv.slice(2);
const teacher = args.includes('--teacher');

void createUserFromCli(
  args.filter((arg) => arg !== '--teacher'),
  teacher ? [Role.TEACHER, Role.PLATFORM_ADMIN] : [Role.PLATFORM_ADMIN],
  'yarn create:admin <email> <password> <first name> <last name> [--teacher]',
);
