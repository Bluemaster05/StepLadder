import type { Dispatch, FormEvent, SetStateAction } from "react";

/** State and submit handler the login page renders from (see useLogin). */
export interface LoginFormState {
  email: string;
  setEmail: Dispatch<SetStateAction<string>>;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  error: string;
  loading: boolean;
  handleSubmit: (e: FormEvent) => void;
}

/** State and submit handler the register page renders from (see useRegister). */
export interface RegisterFormState {
  firstName: string;
  setFirstName: Dispatch<SetStateAction<string>>;
  lastName: string;
  setLastName: Dispatch<SetStateAction<string>>;
  email: string;
  setEmail: Dispatch<SetStateAction<string>>;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  confirmPassword: string;
  setConfirmPassword: Dispatch<SetStateAction<string>>;
  error: string;
  /** Set once the account is made, when its email has to be verified before logging in */
  verifyMessage: string | null;
  loading: boolean;
  handleSubmit: (e: FormEvent) => void;
}

/** The forgot-password form (see useForgotPassword). */
export interface ForgotPasswordFormState {
  email: string;
  setEmail: Dispatch<SetStateAction<string>>;
  error: string;
  /** Set once the request went through: what to tell the user */
  sentMessage: string | null;
  loading: boolean;
  handleSubmit: (e: FormEvent) => void;
}

/** Choosing a password from an emailed link (see useResetPassword). */
export interface ResetPasswordFormState {
  /** From a new account's welcome email, rather than "forgot password" */
  welcome: boolean;
  /** The page was opened without a token, so there's nothing to submit */
  missingToken: boolean;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  confirmPassword: string;
  setConfirmPassword: Dispatch<SetStateAction<string>>;
  error: string;
  /** Set once the password is saved */
  doneMessage: string | null;
  loading: boolean;
  handleSubmit: (e: FormEvent) => void;
}

/** Following a one-click link from an email, such as verify email (see useEmailLink). */
export interface EmailLinkState {
  status: "working" | "done" | "failed";
  message: string;
}
