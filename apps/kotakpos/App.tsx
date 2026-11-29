import { useEffect, useMemo, useState } from 'react';
import { BODY_MAX, PAPERS, decodeLetter, encodeLetter, letterUrl, paperStyle, readHash, type Letter } from './codec.ts';

const DRAFT_KEY = 'kotakpos.draft.v1';

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function emptyLetter(): Letter {
  return { to: '', from: '', date: today(), body: '', paper: 'classic', vertical: false };
}

function loadDraft(): Letter {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) return { ...emptyLetter(), ...JSON.parse(raw) };
  } catch { /* penyimpanan tidak tersedia */ }
  return emptyLetter();
}

function saveDraft(l: Letter) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(l)); } catch { /* abaikan */ }
}

function Paper({ letter }: { letter: Letter }) {
  const p = paperStyle(letter.paper);
  return (
    <article
      className={`paper${letter.vertical ? ' paper-vertical' : ''}`}
      style={{ background: p.paper, color: p.ink, ['--muted' as string]: p.muted, ['--accent' as string]: p.accent }}
      lang="ja"
    >
      {letter.to && !letter.body.trimStart().startsWith(letter.to) && <p className="paper-to">{letter.to}</p>}
      <p className="paper-body">{letter.body || ' '}</p>
      <p className="paper-from">
        {letter.date && <span className="paper-date">{letter.date}</span>}
        {letter.from && <span>{letter.from}</span>}
      </p>
    </article>
  );
}

function Reader({ letter }: { letter: Letter }) {
  const [open, setOpen] = useState(false);
  const p = paperStyle(letter.paper);
  return (
    <main className="wrap">
      {!open ? (
        <section className="envelope-stage">
          <p className="hint">Ada surat untukmu</p>
          <button className="envelope" onClick={() => setOpen(true)} aria-label="Buka surat">
            <span className="env-flap" style={{ background: p.accent }} />
            <span className="env-name" lang="ja">{letter.to || '宛名'}</span>
            <span className="env-stamp" style={{ borderColor: p.accent, color: p.accent }}>郵</span>
          </button>
          <p className="hint small">Ketuk amplop untuk membuka</p>
        </section>
      ) : (
        <section className="reader-stage">
          <Paper letter={letter} />
          <div className="actions">
            <button className="btn" onClick={() => window.print()}>Cetak / Simpan PDF</button>
            <a className="btn btn-ghost" href={location.pathname + location.search}>Tulis surat sendiri</a>
          </div>
        </section>
      )}
    </main>
  );
}

function Composer() {
  const [letter, setLetter] = useState<Letter>(loadDraft);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { saveDraft(letter); setLink(''); setCopied(false); }, [letter]);
  const set = <K extends keyof Letter>(k: K, v: Letter[K]) => setLetter((l) => ({ ...l, [k]: v }));
  const empty = !letter.body.trim();
  const linkLen = useMemo(() => link.length, [link]);

  async function makeLink() {
    setBusy(true);
    try {
      const url = letterUrl(location.href, await encodeLetter(letter));
      setLink(url);
      try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* salin manual */ }
    } finally { setBusy(false); }
  }

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: 'Surat untukmu', url: link }); } catch { /* dibatalkan */ }
    }
  }

  return (
    <main className="wrap">
      <header className="top">
        <h1>Kotak Pos</h1>
        <p>Tulis surat, dapatkan tautan, kirim lewat LINE / WhatsApp. Tanpa akun; isi surat hanya ada di dalam tautan.</p>
      </header>

      <div className="grid">
        <section className="panel">
          <label>Kepada
            <input lang="ja" value={letter.to} onChange={(e) => set('to', e.target.value)} placeholder="植村先生" maxLength={60} />
          </label>
          <label>Isi surat
            <textarea
              lang="ja" rows={14} value={letter.body} maxLength={BODY_MAX}
              onChange={(e) => set('body', e.target.value)} placeholder="植村先生、&#10;&#10;お久しぶりです！…"
            />
            <small>{letter.body.length} / {BODY_MAX}</small>
          </label>
          <div className="row">
            <label>Dari
              <input lang="ja" value={letter.from} onChange={(e) => set('from', e.target.value)} placeholder="nama kamu" maxLength={60} />
            </label>
            <label>Tanggal
              <input type="date" value={letter.date} onChange={(e) => set('date', e.target.value)} />
            </label>
          </div>
          <fieldset>
            <legend>Kertas</legend>
            <div className="papers">
              {PAPERS.map((p) => (
                <button
                  key={p.id} type="button" aria-pressed={letter.paper === p.id}
                  className="chip" onClick={() => set('paper', p.id)}
                >
                  <span className="dot" style={{ background: p.paper, borderColor: p.accent }} />{p.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={letter.vertical} onChange={(e) => set('vertical', e.target.checked)} />
            Tulisan tegak (縦書き)
          </label>
        </section>

        <section className="preview">
          <Paper letter={letter} />
        </section>
      </div>

      <section className="panel send">
        <button className="btn" disabled={empty || busy} onClick={makeLink}>
          {busy ? 'Menyiapkan…' : 'Buat tautan surat'}
        </button>
        {link && (
          <>
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Tautan surat" />
            <div className="actions">
              <button className="btn btn-ghost" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { /* manual */ } }}>
                {copied ? 'Tersalin' : 'Salin'}
              </button>
              {typeof navigator.share === 'function' && <button className="btn btn-ghost" onClick={share}>Bagikan</button>}
              <a className="btn btn-ghost" href={link} target="_blank" rel="noreferrer">Coba buka</a>
            </div>
            <small>Panjang tautan {linkLen.toLocaleString()} karakter. Siapa pun yang memegang tautan ini bisa membaca surat.</small>
          </>
        )}
      </section>
    </main>
  );
}

export function App() {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'compose' } | { kind: 'read'; letter: Letter } | { kind: 'bad' }>(
    { kind: 'loading' },
  );

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const data = readHash(location.hash);
      if (!data) return alive && setState({ kind: 'compose' });
      const letter = await decodeLetter(data);
      if (alive) setState(letter ? { kind: 'read', letter } : { kind: 'bad' });
    };
    run();
    const onHash = () => { setState({ kind: 'loading' }); run(); };
    window.addEventListener('hashchange', onHash);
    return () => { alive = false; window.removeEventListener('hashchange', onHash); };
  }, []);

  if (state.kind === 'loading') return null;
  if (state.kind === 'read') return <Reader letter={state.letter} />;
  if (state.kind === 'bad') {
    return (
      <main className="wrap"><section className="panel">
        <h1>Surat tidak bisa dibuka</h1>
        <p>Tautan terpotong atau rusak. Minta pengirim membagikan tautannya lagi (salin utuh).</p>
        <a className="btn" href={location.pathname}>Tulis surat</a>
      </section></main>
    );
  }
  return <Composer />;
}
