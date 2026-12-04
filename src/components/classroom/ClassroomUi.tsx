// Komponen dasar Ruang Kelas: cangkang overlay, dialog, input, pesan, konfirmasi.
// Semua overlay lewat ViewportPortal (docs/architecture/UI_POSITIONING_STANDARD.md).
// Lapisan: layar Kelas z-[80], dialog dari layar Kelas z-[90], konfirmasi dari dialog z-[95].
import React from 'react';
import { AlertCircle, ArrowLeft, Loader2, X } from 'lucide-react';
import { ViewportPortal } from '../ui/ViewportPortal';

/** Lapisan dialog: 90 dari layar Kelas, 95 dari dialog, 110 dari editor tugas (z-[100]). */
export type DialogZ = 'z-[90]' | 'z-[95]' | 'z-[110]';

export const INPUT =
  'w-full bg-surface-inset border border-border-subtle focus:border-border-primary rounded-xl px-3.5 py-2.5 text-sm ' +
  'text-text-primary placeholder:text-text-muted outline-none transition-colors shadow-[inset_1.5px_1.5px_4px_var(--neu-d)]';
export const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading';
/** Kartu item di dalam panel: jahitan sashiko (garis putus-putus warna benang). */
export const STITCH_CARD = 'relative rounded-2xl bg-surface-inset border border-dashed border-thread';

interface HeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  onClose: () => void;
  onBack?: () => void;
  titleId: string;
}

function Header({ title, subtitle, icon: Icon, onClose, onBack, titleId }: HeaderProps) {
  return (
    <div className="relative z-[2] flex items-center gap-3 p-4 sm:p-5 border-b border-border-subtle bg-surface-inset/80 shrink-0">
      {onBack ? (
        <button type="button" onClick={onBack} title="Kembali" aria-label="Kembali"
          className="btn-physical-secondary w-9 h-9 rounded-xl flex items-center justify-center p-0 shrink-0">
          <ArrowLeft className="w-4 h-4" />
        </button>
      ) : (
        <span className="w-10 h-10 ui-icon-box rounded-xl text-gold shrink-0"><Icon className="w-5 h-5" /></span>
      )}
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="text-base sm:text-lg font-bold font-heading text-text-primary truncate">{title}</h2>
        {subtitle && <div className="text-[11px] text-text-secondary truncate">{subtitle}</div>}
      </div>
      <button type="button" onClick={onClose} title="Tutup" aria-label="Tutup"
        className="btn-physical-secondary w-9 h-9 rounded-xl flex items-center justify-center p-0 shrink-0">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/** Layar penuh di HP, jendela besar di desktop. Isi digulir di dalam panel. */
export function ScreenShell(props: HeaderProps & { children: React.ReactNode; footer?: React.ReactNode; z?: 'z-[80]' | 'z-[90]' | 'z-[100]' }) {
  const { children, footer, onClose, titleId, z = 'z-[80]' } = props;
  return (
    <ViewportPortal>
      <div
        className={`fixed inset-0 ${z} flex items-stretch sm:items-center justify-center sm:p-4 bg-slate-950/85 overflow-y-auto overscroll-contain`}
        role="dialog" aria-modal="true" aria-labelledby={titleId}
        onClick={onClose}
      >
        <div
          onClick={e => e.stopPropagation()}
          className="relative w-full sm:my-auto sm:max-w-2xl panel panel-stitched !p-0 !rounded-none sm:!rounded-3xl overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92dvh]"
        >
          <div className="skeuo-grain" />
          <Header {...props} />
          <div className="relative z-[2] flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
          {footer && (
            <div className="relative z-[2] shrink-0 border-t border-border-subtle bg-surface-inset/80 p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </div>
      </div>
    </ViewportPortal>
  );
}

/** Dialog tengah untuk formulir pendek. */
export function DialogShell(props: HeaderProps & { children: React.ReactNode; z?: DialogZ; wide?: boolean }) {
  const { children, onClose, titleId, z = 'z-[90]', wide } = props;
  return (
    <ViewportPortal>
      <div
        className={`fixed inset-0 ${z} flex items-center justify-center p-4 bg-black/75 overflow-y-auto overscroll-contain`}
        role="dialog" aria-modal="true" aria-labelledby={titleId}
        onClick={onClose}
      >
        <div
          onClick={e => e.stopPropagation()}
          className={`relative my-auto w-full ${wide ? 'max-w-lg' : 'max-w-md'} panel panel-stitched !p-0 rounded-3xl overflow-hidden`}
        >
          <div className="skeuo-grain" />
          <Header {...props} />
          <div className="relative z-[2] p-4 sm:p-5 space-y-4">{children}</div>
        </div>
      </div>
    </ViewportPortal>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2.5 p-3 bg-rose-500/15 border border-border-subtle rounded-2xl text-rose-400 text-xs leading-relaxed">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      <p>{message}</p>
    </div>
  );
}

export function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-3 bg-surface-inset border border-dashed border-thread rounded-2xl text-text-secondary text-xs leading-relaxed">
      {children}
    </div>
  );
}

export function Spinner({ label = 'Memuat…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-text-secondary text-sm">
      <Loader2 className="w-4 h-4 animate-spin" /> {label}
    </div>
  );
}

export function PrimaryButton({ busy, children, className = '', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={busy || rest.disabled}
      className={`btn-cta w-full py-3 text-sm font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : children}
    </button>
  );
}

export function SecondaryButton({ children, className = '', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={`btn-physical-secondary rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  run: () => Promise<string | null>; // null = sukses, string = pesan error
}

/** Konfirmasi aksi penting (keluar kelas, keluarkan siswa, ganti kode, arsip). */
export function ConfirmDialog({ state, onDone, z = 'z-[90]' }: { state: ConfirmState; onDone: () => void; z?: DialogZ }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const err = await state.run();
    setBusy(false);
    if (err) setError(err);
    else onDone();
  };
  return (
    <DialogShell title={state.title} icon={AlertCircle} onClose={() => !busy && onDone()} titleId="classroom-confirm-title" z={z}>
      <p className="text-sm text-text-primary leading-relaxed">{state.message}</p>
      <ErrorNote message={error} />
      <div className="flex gap-2">
        <SecondaryButton className="flex-1 py-3" onClick={onDone} disabled={busy}>Batal</SecondaryButton>
        <button
          type="button"
          onClick={() => void go()}
          disabled={busy}
          className={`flex-1 rounded-xl py-3 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 ${
            state.danger ? 'bg-wine-accent text-white' : 'btn-physical-primary'
          }`}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : state.confirmLabel}
        </button>
      </div>
    </DialogShell>
  );
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  try {
    return d.toLocaleString('id-ID', withTime
      ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return d.toISOString().slice(0, withTime ? 16 : 10).replace('T', ' ');
  }
}

/** Salin teks; kembalikan true bila berhasil. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
