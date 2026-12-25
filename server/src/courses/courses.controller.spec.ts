import { vi, describe, it, expect, beforeEach } from 'vitest';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { Role } from '../users/enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { stub } from '../test-utils/stub';

describe('CoursesController', () => {
  const user: JwtPayload = {
    id: 5,
    email: 'teacher@test.local',
    roles: [Role.TEACHER],
  };
  const result = { ok: true };

  let service: {
    [
      K in
        | 'create'
        | 'findAll'
        | 'findAllMembers'
        | 'addMember'
        | 'updateMember'
        | 'findOneMember'
        | 'findOne'
        | 'update'
        | 'remove'
        | 'removeMember'
        | 'setArchived'
        | 'recordVisit'
        | 'getPlatformTotals'
    ]: ReturnType<typeof vi.fn>;
  };
  let controller: CoursesController;

  beforeEach(() => {
    const fn = () => vi.fn().mockResolvedValue(result);
    service = {
      create: fn(),
      findAll: fn(),
      findAllMembers: fn(),
      addMember: fn(),
      updateMember: fn(),
      findOneMember: fn(),
      findOne: fn(),
      update: fn(),
      remove: fn(),
      removeMember: fn(),
      setArchived: fn(),
      recordVisit: fn(),
      getPlatformTotals: fn(),
    };
    controller = new CoursesController(stub<CoursesService>(service));
  });

  it('create', async () => {
    const dto = { title: 'Web Services' };
    await expect(controller.create(dto, user)).resolves.toBe(result);
    expect(service.create).toHaveBeenCalledWith(dto, user);
  });

  it('findAll', async () => {
    await expect(controller.findAll(user)).resolves.toBe(result);
    expect(service.findAll).toHaveBeenCalledWith(user, false);
  });

  it('platformTotals', async () => {
    await expect(controller.platformTotals()).resolves.toBe(result);
  });

  it('findAll archived', async () => {
    await expect(controller.findAll(user, true)).resolves.toBe(result);
    expect(service.findAll).toHaveBeenCalledWith(user, true);
  });

  it('findAllMembers', async () => {
    await expect(controller.findAllMembers(3, user)).resolves.toBe(result);
    expect(service.findAllMembers).toHaveBeenCalledWith(3, user);
  });

  it('addMember', async () => {
    const dto = { userId: 7, role: CourseMembershipRole.STUDENT };
    await expect(controller.addMember(3, dto, user)).resolves.toBe(result);
    expect(service.addMember).toHaveBeenCalledWith(3, dto, user);
  });

  it('updateMember passes just the role', async () => {
    await expect(
      controller.updateMember(
        40,
        { role: CourseMembershipRole.TEACHING_ASSISTANT },
        user,
      ),
    ).resolves.toBe(result);
    expect(service.updateMember).toHaveBeenCalledWith(
      40,
      CourseMembershipRole.TEACHING_ASSISTANT,
      user,
    );
  });

  it('findOneMember', async () => {
    await expect(controller.findOneMember(40, user)).resolves.toBe(result);
    expect(service.findOneMember).toHaveBeenCalledWith(40, user);
  });

  it('removeMember', async () => {
    await expect(controller.removeMember(40, user)).resolves.toBe(result);
    expect(service.removeMember).toHaveBeenCalledWith(40, user);
  });

  it('findOne', async () => {
    await expect(controller.findOne(3, user)).resolves.toBe(result);
    expect(service.findOne).toHaveBeenCalledWith(3, user);
  });

  it('update', async () => {
    const dto = { title: 'Renamed' };
    await expect(controller.update(3, dto, user)).resolves.toBe(result);
    expect(service.update).toHaveBeenCalledWith(3, dto, user);
  });

  it('remove', async () => {
    await expect(controller.remove(3, user)).resolves.toBe(result);
    expect(service.remove).toHaveBeenCalledWith(3, user);
  });

  it('recordVisit', async () => {
    await controller.recordVisit(3, user);
    expect(service.recordVisit).toHaveBeenCalledWith(3, user);
  });

  it('archive', async () => {
    await expect(controller.archive(3, user)).resolves.toBe(result);
    expect(service.setArchived).toHaveBeenCalledWith(3, true, user);
  });

  it('unarchive', async () => {
    await expect(controller.unarchive(3, user)).resolves.toBe(result);
    expect(service.setArchived).toHaveBeenCalledWith(3, false, user);
  });
});
