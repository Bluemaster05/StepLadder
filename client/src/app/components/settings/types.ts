import type { NotificationPreferenceDto, NotificationType } from "@/lib/api/notifications.api";

export type { NotificationPreferenceDto, NotificationType };

/** The signed-in user's account, as the settings page shows it */
export interface SettingsAccount {
  name: string;
  email: string;
  emailVerified: boolean;
}

/** Change email form: new address plus current password (see useSettingsPage) */
export interface ChangeEmailFormState {
  newEmail: string;
  setNewEmail: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  submitting: boolean;
  error: string | null;
  /** Set once the confirm link is sent: what to tell the user */
  sentMessage: string | null;
  onSubmit: () => void;
}

/** Change password form: the current password, and the new one twice (see useChangePassword) */
export interface ChangePasswordFormState {
  currentPassword: string;
  setCurrentPassword: (value: string) => void;
  newPassword: string;
  setNewPassword: (value: string) => void;
  confirmPassword: string;
  setConfirmPassword: (value: string) => void;
  submitting: boolean;
  error: string | null;
  /** Set once the password is changed: what to tell the user */
  doneMessage: string | null;
  onSubmit: () => void;
}

/** Notification switches: one per notification that applies to the user */
export interface NotificationSettingsState {
  preferences: NotificationPreferenceDto[];
  /** The notification being saved right now, so its switch can show it */
  savingType: NotificationType | null;
  onToggle: (type: NotificationType, enabled: boolean) => void;
}

/** Resending the verification link from the settings page */
export interface ResendVerificationState {
  sending: boolean;
  message: string | null;
  onResend: () => void;
}
