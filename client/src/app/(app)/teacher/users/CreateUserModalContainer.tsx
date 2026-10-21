"use client";

import { useCreateUserForm } from "@/lib/hooks/useCreateUserForm";
import { CreateUserModal } from "@/app/components/users";
import type { UserResponseDto } from "@/lib/api/users.api";

interface CreateUserModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (user: UserResponseDto) => void;
}

/** Owns the form state so typing in the dialog doesn't re-render the users list. */
export function CreateUserModalContainer({ isOpen, onClose, onCreated }: CreateUserModalContainerProps) {
  const { form, close } = useCreateUserForm({ onCreated, onClose });
  return <CreateUserModal isOpen={isOpen} onClose={close} form={form} />;
}
