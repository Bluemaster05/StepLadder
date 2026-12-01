'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AgentAccessView, type KitLabOption } from '@/app/components/agent-access';
import { PLAYGROUND_PATH } from '@/app/components/playground';
import { agentKitUrl } from '@/lib/api/agent-access.api';
import { listLabs } from '@/lib/api/labs.api';
import { useAgentAccess } from '@/lib/hooks/useAgentAccess';

// useSearchParams needs a Suspense boundary, or the production build fails to prerender this page
export default function TeacherAgentAccessPage() {
  return (
    <Suspense fallback={null}>
      <TeacherAgentAccessContent />
    </Suspense>
  );
}

function TeacherAgentAccessContent() {
  const access = useAgentAccess();
  const searchParams = useSearchParams();
  const labParam = Number(searchParams.get('lab'));
  const urlLabId = Number.isInteger(labParam) && labParam > 0 ? labParam : null;

  // The labs a starter kit can be made for
  const [labs, setLabs] = useState<KitLabOption[]>([]);
  const [chosenLabId, setChosenLabId] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    void listLabs().then((res) => {
      if (!cancelled && res.success) setLabs(res.data.map((lab) => ({ id: lab.id, name: lab.name })));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ids = labs.map((lab) => lab.id);
  const kitLabId =
    chosenLabId !== null && ids.includes(chosenLabId)
      ? chosenLabId
      : urlLabId !== null && ids.includes(urlLabId)
        ? urlLabId
        : (ids[0] ?? null);

  return (
    <AgentAccessView
      info={access.info}
      loading={access.loading}
      loadError={access.loadError}
      playgroundHref={PLAYGROUND_PATH}
      tokenName={access.tokenName}
      onTokenNameChange={access.onTokenNameChange}
      lifetimeDays={access.lifetimeDays}
      onLifetimeChange={access.onLifetimeChange}
      onCreateToken={access.onCreateToken}
      creating={access.creating}
      createError={access.createError}
      created={access.created}
      onDismissCreated={access.onDismissCreated}
      onRevoke={access.onRevoke}
      revokingId={access.revokingId}
      revokeError={access.revokeError}
      labs={labs}
      kitLabId={kitLabId}
      onKitLabChange={setChosenLabId}
      kitHref={kitLabId === null ? null : agentKitUrl(kitLabId)}
      copiedKey={access.copiedKey}
      onCopy={access.onCopy}
    />
  );
}
