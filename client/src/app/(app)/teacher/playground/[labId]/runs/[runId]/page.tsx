'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { labRunHref } from '@/app/components/playground';

/** Runs now open in the lab's Runner tab; old links land there. */
export default function TeacherLabRunPage() {
  const params = useParams();
  const router = useRouter();
  const labId = Number(params?.labId);
  const runId = Number(params?.runId);

  useEffect(() => {
    router.replace(labRunHref(labId, runId));
  }, [router, labId, runId]);

  return null;
}
