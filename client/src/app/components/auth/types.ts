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
  loading: boolean;
  handleSubmit: (e: FormEvent) => void;
}
