'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { retrySubmissionScoring } from '../actions';
import { buttonClasses } from '@/components/ui/Button';

export default function RetrySubmissionButton({
  submissionId,
  submissionType,
}: {
  submissionId: string;
  submissionType: 'competition' | 'practice';
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onRetry() {
    setBusy(true);
    setError(null);
    const res = await retrySubmissionScoring(submissionId, submissionType);
    setBusy(false);
    if (res && 'error' in res && res.error) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onRetry}
        disabled={busy}
        className={buttonClasses({ variant: 'secondary', size: 'sm' })}
      >
        {busy ? 'Retrying…' : 'Retry scoring'}
      </button>
      {error && <span className="text-xs text-amber">{error}</span>}
    </div>
  );
}
