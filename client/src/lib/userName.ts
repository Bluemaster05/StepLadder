/** The name fields every user-shaped API response carries. */
export interface NamedUser {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
}

/** The part of the email before the @, capitalized: the name shown before names were stored. */
function emailHandle(email: string, fallback: string): string {
  const handle = email.split("@")[0] || fallback;
  return handle.charAt(0).toUpperCase() + handle.slice(1);
}

/** "First Last", or the email's handle for an account with no name yet. */
export function formatUserName(user: NamedUser | null | undefined, fallback = "User"): string {
  if (!user) return fallback;
  const full = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  return full || emailHandle(user.email, fallback);
}

/** Just the first name, for greetings. */
export function formatFirstName(user: NamedUser | null | undefined, fallback = "User"): string {
  if (!user) return fallback;
  return user.firstName?.trim() || emailHandle(user.email, fallback);
}
