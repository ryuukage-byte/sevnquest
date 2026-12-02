// Dialog Ruang Kelas: gabung kelas, buat kelas, bagikan kode (QR + link).
import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, QrCode, School, Share2, UserPlus } from 'lucide-react';
import {
  CLASSROOM_LIMITS,
  CLASS_LEVELS,
  JOIN_CONSENT_TEXT,
  buildJoinLink,
  formatJoinCode,
  isValidJoinCode,
  normalizeJoinCode,
} from '../../lib/classroomCore';
import { createClass, joinClass } from '../../lib/classroom';
import { playSound } from '../../utils/audio';
import { DialogShell, ErrorNote, INPUT, InfoNote, LABEL, PrimaryButton, SecondaryButton, copyText } from './ClassroomUi';

// --------------------------------------------------------------------------- Gabung

export function JoinClassDialog({
  initialCode,
  defaultName,
  soundEnabled,
  onClose,
  onJoined,
}: {
  initialCode?: string;
  defaultName: string;
  soundEnabled?: boolean;
  onClose: () => void;
  onJoined: (classId: string, name: string) => void;
}) {
  const [code, setCode] = useState(initialCode ? formatJoinCode(initialCode) : '');
  const [name, setName] = useState(defaultName.slice(0, CLASSROOM_LIMITS.maxNameLength));
  const [studentNo, setStudentNo] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeOk = isValidJoinCode(code);
  const canSubmit = codeOk && name.trim().length > 0 && consent && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const res = await joinClass(code, name, studentNo, consent);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      playSound('wrong', soundEnabled);
      return;
    }
    playSound('correct', soundEnabled);
    onJoined(res.data.classId, res.data.name);
  };

  return (
    <DialogShell title="Gabung Kelas" icon={UserPlus} onClose={() => !busy && onClose()} titleId="classroom-join-title">
      <form onSubmit={e => void submit(e)} className="space-y-4">
        <label className="block space-y-1.5">
          <span className={LABEL}>Kode kelas dari guru</span>
          <input
            value={code}
            onChange={e => setCode(e.target.value.toUpperCase().slice(0, 9))}
            placeholder="ABC 23K"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            className={`${INPUT} text-center font-mono text-xl tracking-[0.3em] uppercase`}
            aria-invalid={code.length > 0 && !codeOk}
          />
          {code.length > 0 && !codeOk && normalizeJoinCode(code).length >= 6 && (
            <span className="text-[11px] text-rose-400">Kode terdiri dari 6 huruf/angka (tanpa O, I, 0, 1).</span>
          )}
        </label>
        <label className="block space-y-1.5">
          <span className={LABEL}>Nama yang dilihat guru</span>
          <input value={name} onChange={e => setName(e.target.value.slice(0, CLASSROOM_LIMITS.maxNameLength))}
            placeholder="Nama lengkap" className={INPUT} autoComplete="name" />
        </label>
        <label className="block space-y-1.5">
          <span className={LABEL}>No. absen (opsional)</span>
          <input value={studentNo} onChange={e => setStudentNo(e.target.value.slice(0, CLASSROOM_LIMITS.maxStudentNoLength))}
            placeholder="mis. 12" className={INPUT} inputMode="numeric" />
        </label>
        <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-surface-inset border border-dashed border-thread cursor-pointer">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--gold)] shrink-0" />
          <span className="text-xs text-text-secondary leading-relaxed">{JOIN_CONSENT_TEXT}</span>
        </label>
        <ErrorNote message={error} />
        <PrimaryButton type="submit" busy={busy} disabled={!canSubmit}>
          <UserPlus className="w-4 h-4" /> Gabung
        </PrimaryButton>
      </form>
    </DialogShell>
  );
}

// --------------------------------------------------------------------------- Buat

export function CreateClassDialog({
  defaultTeacherName,
  soundEnabled,
  onClose,
  onCreated,
}: {
  defaultTeacherName: string;
  soundEnabled?: boolean;
  onClose: () => void;
  onCreated: (classId: string, joinCode: string, name: string) => void;
}) {
  const [name, setName] = useState('');
  const [level, setLevel] = useState<string>('N5');
  const [teacherName, setTeacherName] = useState(defaultTeacherName.slice(0, CLASSROOM_LIMITS.maxNameLength));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = name.trim().length > 0 && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const res = await createClass(name, level === 'Lainnya' ? null : level, teacherName);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      playSound('wrong', soundEnabled);
      return;
    }
    playSound('correct', soundEnabled);
    onCreated(res.data.id, res.data.joinCode, name.trim());
  };

  return (
    <DialogShell title="Buat Kelas" icon={School} onClose={() => !busy && onClose()} titleId="classroom-create-title">
      <form onSubmit={e => void submit(e)} className="space-y-4">
        <label className="block space-y-1.5">
          <span className={LABEL}>Nama kelas</span>
          <input value={name} onChange={e => setName(e.target.value.slice(0, CLASSROOM_LIMITS.maxNameLength))}
            placeholder="mis. XI Bahasa 2 / LPK Angkatan 5" className={INPUT} autoFocus />
        </label>
        <div className="space-y-1.5">
          <span className={LABEL}>Level</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Level kelas">
            {CLASS_LEVELS.map(l => (
              <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
                className={`ui-chip px-3 py-1.5 rounded-full text-xs font-bold ${level === l ? 'is-active' : ''}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <label className="block space-y-1.5">
          <span className={LABEL}>Nama guru (dilihat siswa)</span>
          <input value={teacherName} onChange={e => setTeacherName(e.target.value.slice(0, CLASSROOM_LIMITS.maxNameLength))}
            placeholder="mis. Bu Sari" className={INPUT} />
        </label>
        <InfoNote>
          Gratis. Maksimal {CLASSROOM_LIMITS.maxActiveClassesPerTeacher} kelas aktif dan {CLASSROOM_LIMITS.maxMembersPerClass} siswa
          per kelas. Siswa bergabung memakai kode atau QR yang muncul setelah kelas dibuat.
        </InfoNote>
        <ErrorNote message={error} />
        <PrimaryButton type="submit" busy={busy} disabled={!canSubmit}>
          <School className="w-4 h-4" /> Buat Kelas
        </PrimaryButton>
      </form>
    </DialogShell>
  );
}

// --------------------------------------------------------------------------- Bagikan

export function ShareCodeDialog({
  className,
  joinCode,
  joinOpen = true,
  onClose,
}: {
  className: string;
  joinCode: string;
  joinOpen?: boolean;
  onClose: () => void;
}) {
  const link = buildJoinLink(typeof window !== 'undefined' ? window.location.origin : '', joinCode);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    let alive = true;
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(link, { margin: 1, width: 360, errorCorrectionLevel: 'M' }))
      .then(url => { if (alive) setQr(url); })
      .catch(() => { if (alive) setQr(null); });
    return () => { alive = false; };
  }, [link]);

  const copy = async (what: 'code' | 'link') => {
    if (await copyText(what === 'code' ? normalizeJoinCode(joinCode) : link)) {
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1800);
    }
  };

  const share = async () => {
    try {
      await navigator.share({
        title: `Gabung kelas ${className}`,
        text: `Gabung kelas "${className}" di SevnQuest. Kode kelas: ${formatJoinCode(joinCode)}`,
        url: link,
      });
    } catch { /* dibatalkan */ }
  };

  return (
    <DialogShell title="Bagikan Kode Kelas" subtitle={className} icon={QrCode} onClose={onClose} titleId="classroom-share-title">
      {!joinOpen && <ErrorNote message="Pendaftaran kelas ini sedang ditutup. Buka lagi agar siswa bisa bergabung." />}
      <div className="text-center space-y-1">
        <div className={LABEL}>Kode kelas</div>
        <div className="font-mono text-4xl font-black tracking-[0.25em] text-gold select-all" data-testid="classroom-join-code">
          {formatJoinCode(joinCode)}
        </div>
      </div>
      <div className="flex justify-center">
        <div className="w-48 h-48 rounded-2xl bg-white p-2 border border-dashed border-thread flex items-center justify-center">
          {qr ? <img src={qr} alt={`QR untuk bergabung ke kelas ${className}`} className="w-full h-full" />
              : <QrCode className="w-10 h-10 text-slate-400" />}
        </div>
      </div>
      <p className="text-xs text-text-secondary text-center leading-relaxed">
        Siswa memindai QR, membuka link, atau menekan <b>Kelas</b> lalu <b>Gabung kelas</b> di SevnQuest dan mengetik kodenya.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <SecondaryButton onClick={() => void copy('code')} className="py-2.5">
          {copied === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} Salin kode
        </SecondaryButton>
        <SecondaryButton onClick={() => void copy('link')} className="py-2.5">
          {copied === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />} Salin link
        </SecondaryButton>
      </div>
      {canShare && (
        <PrimaryButton type="button" onClick={() => void share()}>
          <Share2 className="w-4 h-4" /> Bagikan (WhatsApp, dll.)
        </PrimaryButton>
      )}
    </DialogShell>
  );
}
