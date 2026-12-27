import React, { useState } from 'react';
import { Check, MessagesSquare } from 'lucide-react';
import { useAccess } from '../../state/entitlement';

/** Kirim ajakan permainan yang masih menunggu lawan ke Grup Chat (khusus Premium; server memeriksa ulang). */
export const InviteToChatButton: React.FC<{ send: () => Promise<unknown>; sentNote: string }> = ({ send, sentNote }) => {
  const { canUseFeature, entitlement, guardFeature } = useAccess();
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  const invite = async () => {
    if (!canUseFeature('groupChat') && !entitlement.isAdmin) { guardFeature('groupChat', 'Ajak di Grup Chat'); return; }
    setState('busy');
    setError(null);
    try {
      await send();
      setState('sent');
    } catch (e) {
      setError((e as Error).message);
      setState('idle');
    }
  };

  return (
    <div className="space-y-1.5">
      <button type="button" disabled={state !== 'idle'} onClick={() => void invite()}
        className="btn-physical-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60">
        {state === 'sent' ? <Check className="w-4 h-4" /> : <MessagesSquare className="w-4 h-4" />}
        {state === 'sent' ? 'Ajakan terkirim' : 'Ajak di Grup Chat'}
      </button>
      {state === 'sent' && <p role="status" className="text-xs text-text-secondary">{sentNote}</p>}
      {error && <p role="alert" className="text-xs text-wine-accent">{error}</p>}
    </div>
  );
};
