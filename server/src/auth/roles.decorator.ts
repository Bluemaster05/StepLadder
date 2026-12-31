import { SetMetadata } from '@nestjs/common';
import { PLATFORM_VIEW_ROLES, Role } from '../users/enums/role.enum';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Opens one read-only route of a platform admin controller to platform viewers too. Put it on
 * each route rather than the controller, so a new route is for admins until someone decides.
 */
export const PlatformViewers = () => Roles(...PLATFORM_VIEW_ROLES);
