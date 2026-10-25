"use client";

import { useEditProfileForm } from "@/lib/hooks/useEditProfileForm";
import { EditUserModal } from "@/app/components/users";
import type { ShellUser } from "@/app/components/app-shell/types";
import type { UserResponseDto } from "@/lib/api/users.api";

interface EditProfileModalContainerProps {
  user: ShellUser;
  onClose: () => void;
  onSaved: (user: UserResponseDto) => void;
}

/** The signed-in user's Change name dialog, opened from their name in the sidebar. */
export function EditProfileModalContainer({ user, onClose, onSaved }: EditProfileModalContainerProps) {
  const form = useEditProfileForm({ user, onSaved });
  return <EditUserModal onClose={onClose} form={form} />;
}
