import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { changePassword } from "@/lib/api/auth.api";
import { useChangePassword } from "@/lib/hooks/useChangePassword";
import { ChangePasswordForm } from "./ChangePasswordForm";

vi.mock("@/lib/api/auth.api", () => ({ changePassword: vi.fn() }));

function Harness() {
  return <ChangePasswordForm form={useChangePassword()} />;
}

/** Fills in the current, new and confirm fields, in that order, and submits. */
function submit(...values: string[]) {
  const inputs = document.querySelectorAll("input");
  values.forEach((value, i) => fireEvent.change(inputs[i], { target: { value } }));
  fireEvent.submit(screen.getByRole("form"));
}

describe("change password form", () => {
  beforeEach(() => {
    vi.mocked(changePassword).mockReset();
    render(<Harness />);
  });

  it("changes the password and replaces the form with the result", async () => {
    vi.mocked(changePassword).mockResolvedValue({ success: true, data: { message: "Done" }, error: null });
    submit("old-pw", "brand-new-pw", "brand-new-pw");

    expect((await screen.findByRole("status")).textContent).toBe("Done");
    expect(changePassword).toHaveBeenCalledWith("old-pw", "brand-new-pw");
    expect(screen.queryByRole("form")).toBeNull();
  });

  it.each([
    ["is too short", "short", "short"],
    ["does not match", "brand-new-pw", "another-pw"],
  ])("does not send a new password that %s", async (_reason, next, confirm) => {
    submit("old-pw", next, confirm);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("shows the server's reason and keeps what was typed", async () => {
    vi.mocked(changePassword).mockResolvedValue({
      success: false,
      data: null,
      error: { code: "400", message: "Wrong one" },
    });
    submit("wrong", "brand-new-pw", "brand-new-pw");

    expect((await screen.findByRole("alert")).textContent).toBe("Wrong one");
    expect(document.querySelectorAll("input")[1].value).toBe("brand-new-pw");
  });
});
