'use client';

import { useParams } from 'next/navigation';
import { DeleteUserModal, UserDetailView } from '@/app/components/users';
import { useAdminUserDetail } from '@/lib/hooks/useAdminUserDetail';
import { UserFieldEditorContainer } from './UserFieldEditorContainer';

export default function AdminUserPage() {
  const params = useParams<{ userId: string }>();
  const detail = useAdminUserDetail(Number(params?.userId));
  const { user, editing } = detail;

  return (
    <UserDetailView
      user={user}
      loading={detail.loading}
      error={detail.error}
      onRetry={detail.onRetry}
      editing={editing}
      onEdit={detail.onEdit}
      fieldEditor={
        user &&
        editing && (
          <UserFieldEditorContainer
            key={editing}
            user={user}
            field={editing}
            accountTypeOptions={detail.accountTypeOptions}
            onCancel={detail.onCancelEdit}
            onSaved={detail.onFieldSaved}
          />
        )
      }
      onOpenDelete={detail.onOpenDelete}
      deleteUserModal={
        user &&
        detail.isDeleteOpen && (
          <DeleteUserModal
            name={user.name}
            email={user.email}
            deleting={detail.deleting}
            error={detail.deleteError}
            onConfirm={detail.onConfirmDelete}
            onClose={detail.onCloseDelete}
          />
        )
      }
      backHref={detail.backHref}
    />
  );
}
