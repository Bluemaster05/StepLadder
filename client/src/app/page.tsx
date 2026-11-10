import { cookies } from "next/headers";
import { LandingView } from "./components/landing";
import SignedInNavContainer from "./SignedInNavContainer";

export default async function Home() {
  // Same presence check as proxy.ts. It does not validate the cookie, so an expired one
  // shows the signed-in nav until an API call clears it.
  const cookieStore = await cookies();
  const isSignedIn = Boolean(
    cookieStore.get("access_token")?.value || cookieStore.get("refresh_token")?.value
  );

  return (
    <LandingView
      isSignedIn={isSignedIn}
      signedInNav={isSignedIn ? <SignedInNavContainer /> : undefined}
    />
  );
}
