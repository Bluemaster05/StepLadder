import type { Role, UserResponseDto } from "@/lib/api/users.api";
import { formatUserName } from "@/lib/userName";

export type { Role };

/** The role sets an account may have; the server refuses any other combination. */
export type AccountType = "STUDENT" | "TEACHER" | "PLATFORM_ADMIN" | "TEACHER_ADMIN";

export const ACCOUNT_TYPES: { type: AccountType; label: string; roles: Role[] }[] = [
  { type: "STUDENT", label: "Student", roles: ["STUDENT"] },
  { type: "TEACHER", label: "Teacher", roles: ["TEACHER"] },
  { type: "PLATFORM_ADMIN", label: "Platform admin", roles: ["PLATFORM_ADMIN"] },
  {
    type: "TEACHER_ADMIN",
    label: "Teacher and platform admin",
    roles: ["TEACHER", "PLATFORM_ADMIN"],
  },
];

export function rolesForAccountType(type: AccountType): Role[] {
  return ACCOUNT_TYPES.find((t) => t.type === type)?.roles ?? ["STUDENT"];
}

export function accountTypeLabel(type: AccountType): string {
  return ACCOUNT_TYPES.find((t) => t.type === type)?.label ?? type;
}

function accountTypeOf(roles: Role[]): AccountType {
  if (roles.includes("TEACHER") && roles.includes("PLATFORM_ADMIN")) return "TEACHER_ADMIN";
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

/** Filter tabs: a teacher who is also an admin shows under both Teachers and Platform admins. */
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
  accountType: AccountType;
  setAccountType: (value: AccountType) => void;
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: () => void;
}

/** What the admin is changing about an existing account */
export type EditUserMode = "name" | "email" | "password";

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
