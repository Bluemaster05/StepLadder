import type { Role, RoleOptionDto, UserResponseDto } from "@/lib/api/users.api";
import { formatUserName } from "@/lib/userName";

export type { Role };

/** The role sets an account may have; the server refuses any other combination. */
export type AccountType = "STUDENT" | "TEACHER" | "PLATFORM_ADMIN" | "TEACHER_ADMIN" | "STUDENT_VIEWER" | "TEACHER_VIEWER";

export const ACCOUNT_TYPES: { type: AccountType; label: string; roles: Role[] }[] = [
  { type: "STUDENT", label: "Student", roles: ["STUDENT"] },
  { type: "TEACHER", label: "Teacher", roles: ["TEACHER"] },
  { type: "PLATFORM_ADMIN", label: "Platform admin", roles: ["PLATFORM_ADMIN"] },
  {
    type: "TEACHER_ADMIN",
    label: "Teacher and platform admin",
    roles: ["TEACHER", "PLATFORM_ADMIN"],
  },
  {
    type: "STUDENT_VIEWER",
    label: "Student and platform viewer",
    roles: ["STUDENT", "PLATFORM_VIEWER"],
  },
  {
    type: "TEACHER_VIEWER",
    label: "Teacher and platform viewer",
    roles: ["TEACHER", "PLATFORM_VIEWER"],
  },
];

export function rolesForAccountType(type: AccountType): Role[] {
  return ACCOUNT_TYPES.find((t) => t.type === type)?.roles ?? ["STUDENT"];
}

export function accountTypeLabel(type: AccountType): string {
  return ACCOUNT_TYPES.find((t) => t.type === type)?.label ?? type;
}

export function accountTypeOf(roles: Role[]): AccountType {
  if (roles.includes("TEACHER") && roles.includes("PLATFORM_ADMIN")) return "TEACHER_ADMIN";
  if (roles.includes("PLATFORM_VIEWER")) {
    return roles.includes("TEACHER") ? "TEACHER_VIEWER" : "STUDENT_VIEWER";
  }
  if (roles.includes("PLATFORM_ADMIN")) return "PLATFORM_ADMIN";
  if (roles.includes("TEACHER")) return "TEACHER";
  return "STUDENT";
}

export interface UserItem {
  id: number;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  roles: Role[];
  accountType: AccountType;
  /** The signed-in admin: they can't delete themselves or drop their own admin role */
  isCurrentUser: boolean;
}

export function toUserItem(user: UserResponseDto, currentUserId: number | null): UserItem {
  return {
    id: user.id,
    name: formatUserName(user),
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    roles: user.roles,
    accountType: accountTypeOf(user.roles),
    isCurrentUser: user.id === currentUserId,
  };
}

/** Filter tabs: someone with two roles shows under both. */
export type UserRoleFilter = "all" | Role;

/** Users matching the search, in total and per role (from the server, not just the loaded page) */
export type UserCounts = Record<UserRoleFilter, number>;

export interface CreateUserFormState {
  firstName: string;
  setFirstName: (value: string) => void;
  lastName: string;
  setLastName: (value: string) => void;
  email: string;
  setEmail: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  /** Email them a link to choose their own password, instead of setting one here */
  sendSetupLink: boolean;
  setSendSetupLink: (value: boolean) => void;
  accountType: AccountType;
  setAccountType: (value: AccountType) => void;
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: () => void;
}

/** What the admin is changing about an existing account */
export type EditUserMode = "name" | "email" | "password";

/** A field on a user's own page that the admin can edit */
export type UserField = "role" | EditUserMode;

/** One account type the admin can pick, and why the server would refuse it right now */
export interface AccountTypeOption {
  type: AccountType;
  label: string;
  current: boolean;
  /** The server's reason it would refuse this change; null when it would allow it */
  conflict: string | null;
}

/** The server's role options as account types; every type, unchecked, when they didn't load */
export function toAccountTypeOptions(
  options: RoleOptionDto[] | null,
  current: AccountType
): AccountTypeOption[] {
  if (!options) {
    return ACCOUNT_TYPES.map(({ type, label }) => ({
      type,
      label,
      current: type === current,
      conflict: null,
    }));
  }
  return options.map((option) => {
    const type = accountTypeOf(option.roles);
    return {
      type,
      label: accountTypeLabel(type),
      current: option.current,
      conflict: option.conflict,
    };
  });
}

/** Change account type: a dropdown that won't submit a change the server would refuse */
export interface EditRoleFormState {
  mode: "role";
  accountType: AccountType;
  setAccountType: (value: AccountType) => void;
  options: AccountTypeOption[];
  /** Why the picked type can't be saved; known before any request is made */
  conflict: string | null;
  canSubmit: boolean;
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: () => void;
}

interface EditUserFormBase {
  /** The account's email before this change */
  currentEmail: string;
  /** Changing their own password keeps this session; anyone else is signed out */
  isCurrentUser: boolean;
  /** False while there is nothing new to save */
  canSubmit: boolean;
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: () => void;
}

/** Change name: used by admins on the Users page and by anyone for their own name */
export interface EditNameFormState extends EditUserFormBase {
  mode: "name";
  firstName: string;
  setFirstName: (value: string) => void;
  lastName: string;
  setLastName: (value: string) => void;
}

/** Change email or set a new password */
export interface EditSignInFormState extends EditUserFormBase {
  mode: "email" | "password";
  /** The new email or password */
  value: string;
  setValue: (value: string) => void;
}

export type EditUserFormState = EditNameFormState | EditSignInFormState;
