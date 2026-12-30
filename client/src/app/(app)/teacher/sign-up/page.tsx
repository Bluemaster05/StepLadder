'use client';

import { SignUpDomainsView } from '@/app/components/sign-up-domains';
import { useSignUpDomainsPage } from '@/lib/hooks/useSignUpDomainsPage';

/** Platform admins: which email domains can make an account. */
export default function SignUpDomainsPage() {
  return <SignUpDomainsView {...useSignUpDomainsPage()} />;
}
