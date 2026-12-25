"use client";

import { useState } from "react";
import { useAccentColor } from "@/lib/hooks/useAccentColor";
import { useChangePassword } from "@/lib/hooks/useChangePassword";
import { useSettingsPage } from "@/lib/hooks/useSettingsPage";
import { SettingsView } from "@/app/components/settings";
import { toShellUser } from "@/app/components/app-shell/types";
import { EditProfileModalContainer } from "../EditProfileModalContainer";

/** The signed-in user's settings: account, accent color and email notifications. */
export default function SettingsPage() {
  const { profile, loading, loadError, onRetry, account, resend, changeEmail, notifications, onProfileSaved } =
    useSettingsPage();
  const changePassword = useChangePassword();
  const { accent, setAccent } = useAccentColor();
  const [editingName, setEditingName] = useState(false);

  return (
    <>
      <SettingsView
        loading={loading}
        loadError={loadError}
        onRetry={onRetry}
        account={account}
        resend={resend}
        changeEmail={changeEmail}
        changePassword={changePassword}
        notifications={notifications}
        accent={accent}
        onAccentChange={setAccent}
        onEditName={() => setEditingName(true)}
      />
      {editingName && profile && (
        <EditProfileModalContainer
          user={toShellUser(profile)}
          onClose={() => setEditingName(false)}
          onSaved={(saved) => {
            setEditingName(false);
            onProfileSaved(saved);
          }}
        />
      )}
    </>
  );
}
