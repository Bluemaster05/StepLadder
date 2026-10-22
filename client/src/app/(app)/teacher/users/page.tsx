'use client';

import { UsersView } from '@/app/components/users';
import { useAdminUsersPage } from '@/lib/hooks/useAdminUsersPage';
import { CreateUserModalContainer } from './CreateUserModalContainer';

export default function AdminUsersPage() {
  const page = useAdminUsersPage();

  return (
    <UsersView
      users={page.users}
      counts={page.counts}
      loading={page.loading}
      page={page.page}
      totalPages={page.totalPages}
      pageSize={page.pageSize}
      onPreviousPage={page.onPreviousPage}
      onNextPage={page.onNextPage}
      searchQuery={page.searchQuery}
      onSearchChange={page.onSearchChange}
      roleFilter={page.roleFilter}
      onRoleFilterChange={page.onRoleFilterChange}
      message={page.message}
      busyUserId={page.busyUserId}
      onOpenCreate={page.onOpenCreate}
      onSetAccountType={page.onSetAccountType}
      onDeleteUser={page.onDeleteUser}
      createUserModal={
        <CreateUserModalContainer
          isOpen={page.isCreateOpen}
          onClose={page.onCloseCreate}
          onCreated={page.onUserCreated}
        />
      }
    />
  );
}
