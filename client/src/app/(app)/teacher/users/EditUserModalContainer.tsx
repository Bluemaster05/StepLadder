"use client";

import { useCallback } from "react";
import { useEditUserForm } from "@/lib/hooks/useEditUserForm";
import { useEditNameForm } from "@/lib/hooks/useEditNameForm";
import { EditUserModal, type EditUserMode, type UserItem } from "@/app/components/users";
import { updateUserName, type UserResponseDto } from "@/lib/api/users.api";

interface EditUserModalContainerProps {
  user: UserItem;
  mode: EditUserMode;
  onClose: () => void;
  onSaved: (user: UserResponseDto, mode: EditUserMode) => void;
}

/** Owns the form state so typing in the dialog doesn't re-render the users list. */
export function EditUserModalContainer({ mode, ...props }: EditUserModalContainerProps) {
  return mode === "name" ? (
    <EditNameContainer {...props} />
  ) : (
    <EditSignInContainer {...props} mode={mode} />
  );
}

function EditNameContainer({ user, onClose, onSaved }: Omit<EditUserModalContainerProps, "mode">) {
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
  return <EditUserModal onClose={onClose} form={form} />;
}

function EditSignInContainer({
  user,
  mode,
  onClose,
  onSaved,
}: EditUserModalContainerProps & { mode: "email" | "password" }) {
  const form = useEditUserForm({ user, mode, onSaved });
  return <EditUserModal onClose={onClose} form={form} />;
}
