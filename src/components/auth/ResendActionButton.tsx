'use client';

import { useEffect, useState } from 'react';
import { AuthNotice } from '@/components/auth/AuthCard';
import { buttonClasses } from '@/components/ui/Button';

const COOLDOWN_SECONDS = 60;

interface ResendActionButtonProps {
  idleLabel: string;
  sentFallback: string;
  variant?: 'primary' | 'secondary' | 'outline';
  className?: string;
  onResend: () => Promise<{ success?: boolean; message?: string; error?: string }>;
}

/**
 * Reusable resend button with a 60-second cooldown and inline status feedback.
 */
export function ResendActionButton({
  idleLabel,
  sentFallback,
  variant = 'secondary',
  className,
  onResend,
}: ResendActionButtonProps) {
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleClick() {
    setBusy(true);
    setNotice(null);
    const res = await onResend();
    setBusy(false);

    if (res.error) {
      setNotice({ tone: 'error', text: res.error });
      return;
    }

    setCooldown(COOLDOWN_SECONDS);
    setNotice({ tone: 'info', text: res.message || sentFallback });
  }

  return (
    <div className={className ? `flex flex-col gap-3 ${className}` : 'flex flex-col gap-3'}>
      {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
      <button
        type="button"
        onClick={handleClick}
        disabled={busy || cooldown > 0}
        className={buttonClasses({ variant, className: 'w-full' })}
      >
        {busy ? 'Sending…' : cooldown > 0 ? `Resend in ${cooldown}s` : idleLabel}
      </button>
    </div>
  );
}
