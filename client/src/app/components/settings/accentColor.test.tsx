import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ACCENT_STORAGE_KEY } from "@/lib/accentColors";
import { useAccentColor } from "@/lib/hooks/useAccentColor";
import { SettingsView } from "./SettingsView";

const noop = () => {};

function Harness() {
  const { accent, setAccent } = useAccentColor();
  return (
    <SettingsView
      loading={false}
      loadError={null}
      onRetry={noop}
      account={{ name: "Ada", email: "ada@example.com", emailVerified: true }}
      resend={{ sending: false, message: null, onResend: noop }}
      changeEmail={{
        newEmail: "",
        setNewEmail: noop,
        password: "",
        setPassword: noop,
        submitting: false,
        error: null,
        sentMessage: null,
        onSubmit: noop,
      }}
      changePassword={{
        currentPassword: "",
        setCurrentPassword: noop,
        newPassword: "",
        setNewPassword: noop,
        confirmPassword: "",
        setConfirmPassword: noop,
        submitting: false,
        error: null,
        doneMessage: null,
        onSubmit: noop,
      }}
      notifications={{ preferences: [], savingType: null, onToggle: noop }}
      accent={accent}
      onAccentChange={setAccent}
      onEditName={noop}
    />
  );
}

const option = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });

describe("accent color setting", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-accent");
    localStorage.clear();
  });

  it("starts on purple, then applies and remembers a new choice", async () => {
    render(<Harness />);
    expect(option("Purple").checked).toBe(true);

    fireEvent.click(option("Blue"));
    expect(document.documentElement.getAttribute("data-accent")).toBe("blue");
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe("blue");
    await waitFor(() => expect(option("Blue").checked).toBe(true));
  });

  it("falls back to purple for an unknown stored color", () => {
    document.documentElement.setAttribute("data-accent", "plaid");
    render(<Harness />);
    expect(option("Purple").checked).toBe(true);
  });
});
