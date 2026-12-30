"use client";

import { useCallback, useEffect, useState } from "react";
import { getProfile, requestEmailChange, resendVerificationEmail } from "@/lib/api/auth.api";
import {
  getNotificationSettings,
  updateNotificationPreferences,
  type NotificationPreferenceDto,
  type NotificationType,
} from "@/lib/api/notifications.api";
import type { UserResponseDto } from "@/lib/api/users.api";
import { formatUserName } from "@/lib/userName";
import { announceProfileUpdated } from "@/lib/hooks/useGreetingName";
import type {
  ChangeEmailFormState,
  NotificationChannel,
  NotificationSettingsState,
  ResendVerificationState,
  SettingsAccount,
} from "@/app/components/settings/types";
import { actionErrors } from "@/lib/notifications";

const actionError = actionErrors("settings");

/** The setting behind each of a notification's switches */
const CHANNEL_FIELDS = { inApp: "inAppEnabled", email: "emailEnabled" } as const;

/**
 * The settings page: the user's profile and notification choices, changing their email,
 * resending the verification link, and turning notifications on or off (each saves at once).
 */
export function useSettingsPage() {
  const [profile, setProfile] = useState<UserResponseDto | null>(null);
  const [preferences, setPreferences] = useState<NotificationPreferenceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [changingEmail, setChangingEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSentMessage, setEmailSentMessage] = useState<string | null>(null);

  const [saving, setSaving] = useState<NotificationSettingsState["saving"]>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getProfile(), getNotificationSettings()]).then(([profileRes, notifyRes]) => {
      if (cancelled) return;
      if (profileRes.success && profileRes.data) setProfile(profileRes.data);
      if (notifyRes.success && notifyRes.data) setPreferences(notifyRes.data.preferences);
      const failed = [profileRes, notifyRes].find((r) => !r.success);
      setLoadError(failed ? (failed.error?.message ?? "Could not load your settings") : null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const onRetry = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const onResend = useCallback(async () => {
    actionError.clear();
    setResending(true);
    const res = await resendVerificationEmail();
    setResending(false);
    if (res.success && res.data) setResendMessage(res.data.message);
    else actionError.show(res.error?.message ?? "Could not send a new link");
  }, []);

  const onSubmitEmail = useCallback(async () => {
    setChangingEmail(true);
    setEmailError(null);
    const res = await requestEmailChange(newEmail.trim(), password);
    setChangingEmail(false);
    if (res.success && res.data) {
      setEmailSentMessage(res.data.message);
      setNewEmail("");
      setPassword("");
    } else {
      setEmailError(
        res.error?.code === "401" ? "Incorrect password." : (res.error?.message ?? "Could not change your email"),
      );
    }
  }, [newEmail, password]);

  const onToggle = useCallback(async (type: NotificationType, channel: NotificationChannel, enabled: boolean) => {
    const show = (value: boolean) =>
      setPreferences((prefs) => prefs.map((p) => (p.type === type ? { ...p, [CHANNEL_FIELDS[channel]]: value } : p)));
    actionError.clear();
    setSaving({ type, channel });
    // Shown at once; put back if the save fails
    show(enabled);
    const res = await updateNotificationPreferences([{ type, [CHANNEL_FIELDS[channel]]: enabled }]);
    setSaving(null);
    if (res.success && res.data) {
      setPreferences(res.data.preferences);
    } else {
      show(!enabled);
      actionError.show(res.error?.message ?? "Could not save changes.");
    }
  }, []);

  /** After the Change name dialog saves */
  const onProfileSaved = useCallback((saved: UserResponseDto) => {
    setProfile(saved);
    // The sidebar and dashboard greeting keep their own copy
    announceProfileUpdated(saved);
  }, []);

  const account: SettingsAccount | null = profile && {
    name: formatUserName(profile, "You"),
    email: profile.email,
    emailVerified: !!profile.emailVerifiedAt,
  };
  const resend: ResendVerificationState = { sending: resending, message: resendMessage, onResend };
  const changeEmail: ChangeEmailFormState = {
    newEmail,
    setNewEmail,
    password,
    setPassword,
    submitting: changingEmail,
    error: emailError,
    sentMessage: emailSentMessage,
    onSubmit: onSubmitEmail,
  };
  const notifications: NotificationSettingsState = {
    preferences,
    saving,
    onToggle,
  };

  return { profile, loading, loadError, onRetry, account, resend, changeEmail, notifications, onProfileSaved };
}
