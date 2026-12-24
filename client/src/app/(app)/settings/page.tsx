"use client";

import { useState } from "react";
import { useSettingsPage } from "@/lib/hooks/useSettingsPage";
import { SettingsView } from "@/app/components/settings";
import { toShellUser } from "@/app/components/app-shell/types";
import { EditProfileModalContainer } from "../EditProfileModalContainer";

/** The signed-in user's settings: account and email notifications. */
export default function SettingsPage() {
  const { profile, loading, loadError, onRetry, account, resend, changeEmail, notifications, onProfileSaved } =
    useSettingsPage();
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
        notifications={notifications}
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
