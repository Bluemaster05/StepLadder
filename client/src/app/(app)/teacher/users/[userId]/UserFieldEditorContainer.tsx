"use client";

import { useCallback } from "react";
import { useEditRoleForm } from "@/lib/hooks/useEditRoleForm";
import { useEditUserForm } from "@/lib/hooks/useEditUserForm";
import { useEditNameForm } from "@/lib/hooks/useEditNameForm";
import {
  UserFieldEditor,
  type AccountTypeOption,
  type UserField,
  type UserItem,
} from "@/app/components/users";
import { updateUserName, type UserResponseDto } from "@/lib/api/users.api";

interface UserFieldEditorContainerProps {
  user: UserItem;
  field: UserField;
  accountTypeOptions: AccountTypeOption[];
  onCancel: () => void;
  onSaved: (user: UserResponseDto, field: UserField) => void;
}

type EditorProps = Omit<UserFieldEditorContainerProps, "field" | "accountTypeOptions">;

/** Owns the open field's form state; it mounts per edit, so each one starts fresh. */
export function UserFieldEditorContainer({
  field,
  accountTypeOptions,
  ...props
}: UserFieldEditorContainerProps) {
  if (field === "role") return <RoleEditor {...props} options={accountTypeOptions} />;
  if (field === "name") return <NameEditor {...props} />;
  return <SignInEditor {...props} mode={field} />;
}

function RoleEditor({ user, options, onCancel, onSaved }: EditorProps & { options: AccountTypeOption[] }) {
  const handleSaved = useCallback((saved: UserResponseDto) => onSaved(saved, "role"), [onSaved]);
  const form = useEditRoleForm({ user, options, onSaved: handleSaved });
  return <UserFieldEditor form={form} onCancel={onCancel} />;
}

function NameEditor({ user, onCancel, onSaved }: EditorProps) {
  const save = useCallback(
    (name: { firstName: string; lastName: string }) => updateUserName(user.id, name),
    [user.id]
  );
  const handleSaved = useCallback((saved: UserResponseDto) => onSaved(saved, "name"), [onSaved]);
  const form = useEditNameForm({
    user,
    isCurrentUser: user.isCurrentUser,
    save,
    onSaved: handleSaved,
  });
  return <UserFieldEditor form={form} onCancel={onCancel} />;
}

function SignInEditor({
  user,
  mode,
  onCancel,
  onSaved,
}: EditorProps & { mode: "email" | "password" }) {
  const form = useEditUserForm({ user, mode, onSaved });
  return <UserFieldEditor form={form} onCancel={onCancel} />;
}
