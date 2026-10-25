"use client";

import { useEditUserForm } from "@/lib/hooks/useEditUserForm";
import { EditUserModal, type EditUserMode, type UserItem } from "@/app/components/users";
import type { UserResponseDto } from "@/lib/api/users.api";

interface EditUserModalContainerProps {
  user: UserItem;
  mode: EditUserMode;
  onClose: () => void;
  onSaved: (user: UserResponseDto, mode: EditUserMode) => void;
}

/** Owns the form state so typing in the dialog doesn't re-render the users list. */
export function EditUserModalContainer({ user, mode, onClose, onSaved }: EditUserModalContainerProps) {
  const form = useEditUserForm({ user, mode, onSaved });
  return <EditUserModal onClose={onClose} form={form} />;
}
