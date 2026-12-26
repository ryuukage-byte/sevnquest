import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X, Crown, Copy, Check, Loader2, Download, Clock, Heart, Lock, AlertCircle, Upload, ChevronLeft, Minus, Plus,
  Infinity as InfinityIcon, Mail, Send, FileText, ListOrdered, Trophy, CalendarDays, Ticket,
} from 'lucide-react';
import { playSound } from '../../utils/audio';
import { useBackButton } from '../../hooks/useBackButton';
import {
  BADGES, badgeForTotal, nextBadge, monthlyRemaining, lifetimeUnitsLeft, monthTierFor, monthTierPerks, monthTierFeatures, yearlyDeal, FULL_FEATURES, daysUntil, formatIdr, planLabel,
  canBuyPasses, type Entitlement,
} from '../../utils/access';
import {
  billingErrorMessage, cancelPaymentOrder, createPaymentOrder, fetchOrder, listMyAccessKeys, listMyOrders, submitPaymentClaim, uploadPaymentProof,
  type AccessKey, type DonationKind, type PaymentOrder,
} from '../../lib/billing';
import type { UpgradeRequest } from '../../state/entitlement';
import { ViewportPortal } from '../ui/ViewportPortal';
import { PASS_QUANTITY_OPTIONS, passOrderAmount } from '../../lib/storeCore';

/** Kode QRIS statis merchant (SEVNSOUL STORE, NMID ID1026625677186), hanya kode QR hitam-putih tanpa poster. */
export const QRIS_IMAGE_URL = '/payment/qris-sevnsoul.png';
export const MERCHANT_NMID = 'ID1026625677186';
export const MERCHANT_NAME = 'SEVNSOUL STORE, DIGITAL & KREATIF';


/** Rincian lengkap keuntungan satu tingkat bulanan: akses Full (semua tingkat) + prioritas tingkat itu. */
const TierFeatureList: React.FC<{ tier: number }> = ({ tier }) => {
  const f = monthTierFeatures(tier);
  const prev = tier > 1 ? monthTierFeatures(tier - 1) : null;
  const up = (cur: number, before?: number) => (before !== undefined && cur > before ? (
    <span className="ml-1.5 px-1.5 py-px rounded-full bg-emerald-500/15 text-emerald-400 text-[9px] font-bold uppercase">naik</span>
  ) : null);
  const perks: { Icon: React.FC<{ className?: string }>; label: string; value: React.ReactNode }[] = [
    { Icon: Crown, label: 'Status Kotak Pos', value: f.mailTier },
    { Icon: Mail, label: 'Surat ke admin', value: <>{f.mailPerDay} surat/hari{up(f.mailPerDay, prev?.mailPerDay)}</> },
    { Icon: Send, label: 'Layanan pos', value: f.postService },
    {
      Icon: FileText, label: 'Kertas surat',
      value: <>{f.paperCount} kertas{f.newPaper ? <> · baru: <b className="text-text-primary">{f.newPaper}</b></> : null}{up(f.paperCount, prev?.paperCount)}</>,
    },
    { Icon: ListOrdered, label: 'Request konten', value: f.requestPriority },
  ];
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Keuntungan Tingkat {f.tier}</p>
        <ul className="grid gap-1.5">
          {perks.map(p => (
            <li key={p.label} className="flex items-start gap-2 px-2.5 py-2 rounded-xl border border-border-subtle bg-surface-card">
              <p.Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gold" />
              <span className="flex-1 min-w-0 flex flex-wrap items-baseline justify-between gap-x-2 text-[11px]">
                <span className="text-text-secondary">{p.label}</span>
                <span className="font-semibold text-text-primary text-right">{p.value}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
          Akses Full 30 hari {tier > 1 ? '(sama di semua tingkat)' : ''}
        </p>
        <ul className="text-[11px] text-text-secondary space-y-0.5">
          {FULL_FEATURES.map(x => <li key={x} className="flex gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />{x}</li>)}
        </ul>
      </div>
    </div>
  );
};

const STATUS_LABEL: Record<PaymentOrder['status'], string> = {
  pending: 'Menunggu pembayaran',
  claimed: 'Menunggu verifikasi',
  paid: 'Tercatat',
  rejected: 'Ditolak',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
};

const STATUS_STYLE: Record<PaymentOrder['status'], string> = {
  pending: 'text-gold border-gold/40 bg-gold/10',
  claimed: 'text-indigo border-indigo/40 bg-indigo/10',
  paid: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
  rejected: 'text-rose-400 border-rose-500/40 bg-rose-500/10',
  expired: 'text-text-muted border-border-subtle bg-surface-inset',
  cancelled: 'text-text-muted border-border-subtle bg-surface-inset',
};

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function monthName(month: string | null): string {
  const d = month ? new Date(`${month}-01T00:00:00`) : new Date();
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

const ProgressBar: React.FC<{ value: number; max: number; tone?: 'gold' | 'indigo' }> = ({ value, max, tone = 'gold' }) => (
  <div className="h-2.5 rounded-full bg-surface-card border border-border-subtle overflow-hidden">
    <div
      className={`h-full rounded-full transition-all ${tone === 'gold' ? 'bg-gold' : 'bg-indigo'}`}
      style={{ width: `${Math.min(100, Math.round((value / Math.max(1, max)) * 100))}%` }}
    />
  </div>
);

interface Props {
  request: UpgradeRequest;
  userId: string | null;
  entitlement: Entitlement;
  soundEnabled?: boolean;
  onClose: () => void;
  onChanged: () => void;
}

type View = { kind: 'plans' } | { kind: 'order'; order: PaymentOrder };

export const UpgradeModal: React.FC<Props> = ({ request, userId, entitlement, soundEnabled = true, onClose, onChanged }) => {
  const cfg = entitlement.config;
  type Tab = 'monthly' | 'yearly' | 'lifetime' | 'pass';
  const passAllowed = canBuyPasses(entitlement);
  const [tab, setTab] = useState<Tab>(request.tab === 'pass' ? 'pass' : request.tab === 'donor' ? 'lifetime' : 'monthly');
  const tabs: Tab[] = passAllowed || request.tab === 'pass' ? ['monthly', 'yearly', 'lifetime', 'pass'] : ['monthly', 'yearly', 'lifetime'];
  const [passQty, setPassQty] = useState(1);
  const [view, setView] = useState<View>({ kind: 'plans' });
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [busy, setBusy] = useState<DonationKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remaining = monthlyRemaining(entitlement);
  const unitsLeft = lifetimeUnitsLeft(entitlement);
  const [monthlyAmount, setMonthlyAmount] = useState<string>(() => String(Math.max(cfg.monthlyMin, remaining || cfg.monthlyThreshold)));
  const [units, setUnits] = useState(1);
  // Hadiah: key tidak langsung dipakai di akun pembeli, bisa diberikan ke akun lain.
  const [asGift, setAsGift] = useState(false);
  const tiers = cfg.monthlyTiers;
  const [targetTier, setTargetTier] = useState(() => Math.min(tiers.length, Math.max(1, entitlement.monthTier + 1)));
  const [customOpen, setCustomOpen] = useState(false);

  useBackButton(true, () => {
    if (view.kind !== 'plans') {
      setView({ kind: 'plans' });
      return false;
    }
    onClose();
  }, 'upgrade_modal');

  const reloadOrders = useCallback(async () => {
    try {
      setOrders(await listMyOrders());
    } catch (err) {
      console.warn('[upgrade] gagal memuat pesanan:', err);
    }
  }, []);

  useEffect(() => { void reloadOrders(); }, [reloadOrders]);

  const openOrders = useMemo(() => orders.filter(o => o.status === 'pending' || o.status === 'claimed'), [orders]);
  // Donasi yang sudah diklaim tapi belum diverifikasi, supaya hitungan "kurang Rp X" tidak membingungkan.
  const claimedMonthly = useMemo(
    () => openOrders.filter(o => o.tier_code === 'monthly' && o.status === 'claimed').reduce((s, o) => s + o.base_price_idr, 0),
    [openOrders]
  );

  const donate = async (kind: DonationKind, amount: number) => {
    setError(null);
    setBusy(kind);
    playSound('click', soundEnabled);
    try {
      // Pass tidak bisa dihadiahkan (v1).
      const order = await createPaymentOrder(kind, amount, kind === 'pass' ? false : asGift);
      setView({ kind: 'order', order });
      void reloadOrders();
    } catch (err) {
      setError(billingErrorMessage(err));
      playSound('wrong', soundEnabled);
    } finally {
      setBusy(null);
    }
  };

  const tierThreshold = tiers[targetTier - 1] ?? cfg.monthlyThreshold;
  const tierReached = !asGift && entitlement.monthTier >= targetTier;
  const tierPay = asGift ? tierThreshold : Math.max(cfg.monthlyMin, tierThreshold - entitlement.monthTotal);
  const monthlyValue = Math.floor(Number(monthlyAmount.replace(/\D/g, '')) || 0);
  const monthlyValid = monthlyValue >= cfg.monthlyMin && monthlyValue <= 10_000_000;
  const afterThis = entitlement.monthTotal + monthlyValue;
  const unitsMax = asGift ? Math.floor(cfg.lifetimeTarget / cfg.lifetimeUnit) : unitsLeft;
  const unitsSafe = Math.max(1, Math.min(units, unitsMax || 1));
  const lifeAmount = unitsSafe * cfg.lifetimeUnit;
  const badge = badgeForTotal(entitlement.lifetimeTotal);
  const next = nextBadge(entitlement.lifetimeTotal);
  const expiresIn = daysUntil(entitlement.accessExpiresAt);
  const deal = yearlyDeal(cfg);
  const yearlyBadge = badgeForTotal(entitlement.lifetimeTotal + cfg.yearlyPrice);


  return (
    <ViewportPortal>
    <div className="fixed inset-0 z-[9950] flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-black/80 overflow-y-auto overscroll-contain">
      <div className="w-full max-w-2xl my-4 sm:my-auto panel panel-stitched bg-surface-card border border-border-subtle rounded-3xl overflow-hidden shadow-2xl relative">
        <div className="skeuo-grain" />

        {/* Header */}
        <div className="flex justify-between items-center p-4 sm:p-5 border-b border-border-subtle bg-surface-inset/80 relative z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            {view.kind !== 'plans' ? (
              <button
                onClick={() => { setView({ kind: 'plans' }); playSound('click', soundEnabled); }}
                className="btn-physical-secondary w-8 h-8 rounded-xl flex items-center justify-center p-0 shrink-0"
                title="Kembali"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-xl bg-surface-card border border-border-subtle flex items-center justify-center text-gold shrink-0">
                <Crown className="w-4 h-4" />
              </div>
            )}
            <h2 className="font-bold text-text-primary text-base sm:text-lg font-heading tracking-wide truncate">
              {view.kind === 'order' ? 'Pembayaran QRIS' : 'Dukung SevnQuest'}
            </h2>
          </div>
          <button
            onClick={() => { playSound('click', soundEnabled); onClose(); }}
            className="btn-physical-secondary w-8 h-8 rounded-xl flex items-center justify-center p-0 shrink-0"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 relative z-10 space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 p-3 bg-rose-500/15 border border-border-subtle rounded-2xl text-rose-400 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          {view.kind === 'order' && (
            <OrderView
              order={view.order}
              userId={userId}
              soundEnabled={soundEnabled}
              onUpdated={(o) => { setView({ kind: 'order', order: o }); void reloadOrders(); onChanged(); }}
              onCancelled={() => { setView({ kind: 'plans' }); void reloadOrders(); }}
            />
          )}

          {view.kind === 'plans' && (
            <>
              {/* Status saat ini */}
              <div className="rounded-2xl border border-border-subtle bg-surface-inset p-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="text-text-muted">Akses:</span>
                <span className="font-bold text-text-primary font-heading">
                  {entitlement.isLifetime ? 'Full selamanya' : entitlement.accessTier === 'full' ? 'Full' : 'Gratis (kana sampai N5)'}
                </span>
                {!entitlement.isLifetime && entitlement.accessTier === 'full' && entitlement.accessExpiresAt && (
                  <span className={entitlement.accessInGrace ? 'text-rose-400' : 'text-text-secondary'}>
                    {entitlement.accessInGrace
                      ? `masa tenggang, berakhir ${formatDate(entitlement.accessExpiresAt)}`
                      : `sampai ${formatDate(entitlement.accessExpiresAt)}${expiresIn !== null && expiresIn <= 3 ? ` (${expiresIn} hari lagi)` : ''}`}
                  </span>
                )}
                {badge && (
                  <span className="px-2 py-0.5 rounded-full border border-gold/40 bg-gold/10 text-gold font-bold">{badge.kanji} {badge.title}</span>
                )}
              </div>

              {request.label && request.requiredTier && request.requiredTier !== 'basic' && (
                <div className="flex items-start gap-2.5 p-3 rounded-2xl border border-gold/40 bg-gold/10 text-xs text-text-primary">
                  <Lock className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                  <p>
                    <b>{request.label}</b> butuh akses Full. Gratis mencakup kana sampai N5; Full terbuka lewat donasi di bawah.
                  </p>
                </div>
              )}

              {openOrders.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Donasi berjalan</h3>
                  {openOrders.map(o => (
                    <OrderRow key={o.id} order={o} onOpen={() => setView({ kind: 'order', order: o })} />
                  ))}
                </div>
              )}


              {/* Tab */}
              <div className="flex gap-1.5 p-1 rounded-2xl bg-surface-inset border border-border-subtle text-xs font-bold">
                {tabs.map(t => (
                  <button
                    key={t}
                    onClick={() => { setTab(t); playSound('click', soundEnabled); }}
                    className={`relative flex-1 min-w-0 px-1 py-2 rounded-xl transition-all ${tab === t ? 'bg-surface-elevated text-text-primary border border-border-subtle' : 'text-text-muted'}`}
                  >
                    {t === 'monthly' ? 'Bulanan' : t === 'yearly' ? 'Tahunan' : t === 'lifetime' ? 'Lifetime' : 'Pass'}
                    {t === 'yearly' && deal.percent > 0 && (
                      <span className="absolute -top-2 right-1 px-1.5 py-px rounded-full bg-emerald-500 text-white text-[9px] font-black leading-tight shadow">
                        -{deal.percent}%
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {tab === 'monthly' && (
                <div className="rounded-2xl border border-border-subtle bg-surface-inset p-4 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-heading font-black text-text-primary text-sm flex items-center gap-1.5">
                      <Heart className="w-4 h-4 text-rose-400" /> Donasi {monthName(entitlement.month)}
                    </h3>
                    <span className="font-mono text-xs text-text-secondary">
                      {formatIdr(entitlement.monthTotal)}{entitlement.monthTier > 0 ? ` · Tingkat ${entitlement.monthTier}` : ''}
                    </span>
                  </div>
                  {claimedMonthly > 0 && (
                    <p className="text-[11px] text-indigo">{formatIdr(claimedMonthly)} sedang menunggu verifikasi dan belum masuk hitungan.</p>
                  )}

                  {/* Penggeser 7 tingkat */}
                  <div className="space-y-2">
                    <input
                      type="range"
                      min={1}
                      max={tiers.length}
                      step={1}
                      value={targetTier}
                      onChange={e => { setTargetTier(Number(e.target.value)); setCustomOpen(false); }}
                      className="w-full accent-amber-500 cursor-pointer"
                      aria-label="Pilih tingkat donasi bulanan"
                    />
                    <div className="grid text-[10px] font-mono text-center" style={{ gridTemplateColumns: `repeat(${tiers.length}, minmax(0, 1fr))` }}>
                      {tiers.map((t, i) => {
                        const reached = !asGift && entitlement.monthTier >= i + 1;
                        const active = targetTier === i + 1;
                        return (
                          <button
                            key={t}
                            onClick={() => { setTargetTier(i + 1); setCustomOpen(false); }}
                            className={`${active ? 'text-gold font-bold' : reached ? 'text-emerald-400' : 'text-text-muted'}`}
                          >
                            {t >= 1000 ? `${t / 1000}rb` : t}{i === tiers.length - 1 ? '+' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={`rounded-xl border p-3 space-y-1 ${tierReached ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-gold/50 bg-gold/10'}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-heading font-black text-text-primary">Tingkat {targetTier}</span>
                      <span className="font-mono text-xs text-text-secondary">
                        {formatIdr(tierThreshold)}{targetTier === tiers.length ? ' ke atas' : ''} / bulan
                      </span>
                    </div>
                    <p className="text-xs text-text-primary">{monthTierPerks(targetTier)}</p>
                    {tierReached ? (
                      <p className="text-[11px] text-emerald-400">Tingkat ini sudah tercapai bulan ini. Terima kasih!</p>
                    ) : (
                      <p className="text-[11px] text-text-secondary">
                        {asGift || entitlement.monthTotal === 0
                          ? <>Donasi <b className="text-gold">{formatIdr(tierPay)}</b></>
                          : <>Kurang <b className="text-gold">{formatIdr(tierPay)}</b> lagi dari total bulan ini</>}
                      </p>
                    )}
                  </div>

                  <TierFeatureList tier={targetTier} />

                  {targetTier === 1 && deal.percent > 0 && (
                    <button
                      onClick={() => { setTab('yearly'); playSound('click', soundEnabled); }}
                      className="w-full flex items-center gap-2.5 p-2.5 rounded-xl border border-emerald-500/50 bg-emerald-500/10 text-left"
                    >
                      <CalendarDays className="w-4 h-4 shrink-0 text-emerald-400" />
                      <span className="flex-1 min-w-0 text-[11px] text-text-primary">
                        Lebih hemat: <b>Tahunan {formatIdr(cfg.yearlyPrice)}</b> untuk 12 bulan, bukan {formatIdr(deal.normal)}
                      </span>
                      <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black">-{deal.percent}%</span>
                    </button>
                  )}

                  {!customOpen ? (
                    <>
                      <button
                        disabled={!!busy || tierReached}
                        onClick={() => donate('monthly', tierPay)}
                        className="btn-cta w-full py-3 text-xs font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {busy === 'monthly' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Heart className="w-4 h-4" />}
                        {tierReached ? 'Sudah tercapai' : `Donasi ${formatIdr(tierPay)}`}
                      </button>
                      <button onClick={() => setCustomOpen(true)} className="w-full text-[11px] text-text-muted hover:text-text-primary">
                        Nominal lain
                      </button>
                    </>
                  ) : (
                    <div className="space-y-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-bold text-text-secondary">Nominal bebas (min. {formatIdr(cfg.monthlyMin)})</span>
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border-subtle bg-surface-card">
                          <span className="text-xs text-text-muted">Rp</span>
                          <input
                            inputMode="numeric"
                            value={monthlyValue ? monthlyValue.toLocaleString('id-ID') : ''}
                            onChange={e => setMonthlyAmount(e.target.value)}
                            className="flex-1 bg-transparent text-sm font-mono text-text-primary focus:outline-none"
                            placeholder={String(cfg.monthlyThreshold)}
                            autoFocus
                          />
                        </div>
                      </label>
                      {monthlyValid && !asGift && (
                        <p className="text-[11px] text-text-muted">
                          Setelah donasi ini: total {formatIdr(afterThis)} · Tingkat {monthTierFor(afterThis, tiers)}
                        </p>
                      )}
                      <button
                        disabled={!!busy || !monthlyValid}
                        onClick={() => donate('monthly', monthlyValue)}
                        className="btn-cta w-full py-3 text-xs font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {busy === 'monthly' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Heart className="w-4 h-4" />}
                        Donasi {monthlyValid ? formatIdr(monthlyValue) : ''}
                      </button>
                      <button onClick={() => setCustomOpen(false)} className="w-full text-[11px] text-text-muted hover:text-text-primary">
                        Kembali ke tingkat
                      </button>
                    </div>
                  )}
                  <p className="text-[10px] text-text-muted">
                    Total dihitung per bulan kalender (WIB) dan kembali ke 0 tiap awal bulan. Full {cfg.fullDays} hari terbuka saat total
                    mencapai Tingkat 1, sekali per bulan.
                  </p>
                </div>
              )}

              {tab === 'yearly' && (
                <div className="relative rounded-2xl border border-emerald-500/60 bg-surface-inset p-5 space-y-3 overflow-hidden [&>*:not(.skeuo-grain):not([aria-hidden])]:relative [&>*:not(.skeuo-grain):not([aria-hidden])]:z-[2]">
                  <div className="skeuo-grain" />
                  <span aria-hidden className="pointer-events-none absolute inset-1.5 rounded-[14px] border border-dashed border-emerald-500/35" />
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-heading font-black text-text-primary text-sm flex items-center gap-1.5">
                        <CalendarDays className="w-4 h-4 text-emerald-400" /> Paket Tahunan
                      </h3>
                      <p className="text-[11px] text-text-secondary mt-0.5">Penawaran terbaik: setahun penuh dengan setengah harga.</p>
                    </div>
                    <span className="rpg-badge-status shrink-0">Hemat {deal.percent}%</span>
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-surface-card p-3 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-text-secondary">Tingkat 1 × 12 bulan</span>
                      <span className="font-mono text-text-muted line-through">{formatIdr(deal.normal)}</span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="font-heading font-black text-text-primary whitespace-nowrap">Paket Tahunan</span>
                      <span className="font-mono font-black text-lg text-gold whitespace-nowrap">{formatIdr(cfg.yearlyPrice)}<span className="text-xs font-bold text-text-secondary"> / tahun</span></span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-[11px] pt-1.5 border-t border-border-subtle">
                      <span className="text-emerald-400 font-bold">Kamu hemat {formatIdr(deal.save)}</span>
                      <span className="font-mono text-text-muted">≈ {formatIdr(Math.round(cfg.yearlyPrice / 12))} / bulan</span>
                    </div>
                  </div>

                  <ul className="grid gap-1.5 text-[11px]">
                    <li className="flex items-start gap-2 px-2.5 py-2 rounded-xl border border-border-subtle bg-surface-card">
                      <Crown className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gold" />
                      <span className="text-text-primary"><b>Akses Full {cfg.yearlyDays} hari</b> + Kotak Pos minimal Premium, setara Tingkat 1 selama setahun</span>
                    </li>
                    <li className="flex items-start gap-2 px-2.5 py-2 rounded-xl border border-border-subtle bg-surface-card">
                      <InfinityIcon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gold" />
                      <span className="text-text-primary">
                        Dihitung ke tabungan lifetime{yearlyBadge && <>: langsung badge <b className="text-gold">{yearlyBadge.kanji} {yearlyBadge.title}</b></>}
                        {' '}({formatIdr(Math.min(cfg.lifetimeTarget, entitlement.lifetimeTotal + cfg.yearlyPrice))} / {formatIdr(cfg.lifetimeTarget)})
                      </span>
                    </li>
                    <li className="flex items-start gap-2 px-2.5 py-2 rounded-xl border border-border-subtle bg-surface-card">
                      <Trophy className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gold" />
                      <span className="text-text-primary">Namamu masuk <b>Hall of Fame</b> di urutan teratas papan donatur</span>
                    </li>
                  </ul>

                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Termasuk akses Full</p>
                    <ul className="text-[11px] text-text-secondary space-y-0.5">
                      {FULL_FEATURES.map(x => <li key={x} className="flex gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />{x}</li>)}
                    </ul>
                  </div>

                  {!asGift && entitlement.isLifetime ? (
                    <p className="text-xs text-emerald-400">Kamu sudah Lifetime: Full selamanya. Terima kasih!</p>
                  ) : (
                    <>
                      <button
                        disabled={!!busy}
                        onClick={() => donate('yearly', cfg.yearlyPrice)}
                        className="btn-cta w-full py-3 text-xs font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {busy === 'yearly' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarDays className="w-4 h-4" />}
                        Ambil Tahunan {formatIdr(cfg.yearlyPrice)}
                      </button>
                      <p className="text-[10px] text-text-muted">
                        Full {cfg.yearlyDays} hari bersambung dengan masa Full yang masih aktif. Tidak diperpanjang otomatis.
                      </p>
                    </>
                  )}
                </div>
              )}

              {tab === 'lifetime' && (
                <div className="relative rounded-2xl border border-gold/60 bg-surface-inset p-5 space-y-3 overflow-hidden [&>*:not(.skeuo-grain):not([aria-hidden])]:relative [&>*:not(.skeuo-grain):not([aria-hidden])]:z-[2]">
                  <div className="skeuo-grain" />
                  <span aria-hidden className="pointer-events-none absolute inset-1.5 rounded-[14px] border border-dashed border-gold/35" />
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-heading font-black text-text-primary text-sm flex items-center gap-1.5">
                      <InfinityIcon className="w-4 h-4 text-gold" /> Tabungan Lifetime
                    </h3>
                    <span className="font-mono text-xs text-text-secondary">
                      {formatIdr(entitlement.lifetimeTotal)} / {formatIdr(cfg.lifetimeTarget)}
                    </span>
                  </div>
                  <ProgressBar value={entitlement.lifetimeTotal} max={cfg.lifetimeTarget} />
                  <p className="text-xs text-text-primary">
                    {entitlement.isLifetime
                      ? 'Kamu sudah Lifetime: Full selamanya dan title 永遠 Eien. Terima kasih!'
                      : <>Setor kelipatan <b>{formatIdr(cfg.lifetimeUnit)}</b>. Tiap setoran membuka <b>Full {cfg.fullDays} hari</b>, dan total {formatIdr(cfg.lifetimeTarget)} = <b>Full selamanya</b>.{next && <> Badge berikutnya: <b className="text-gold">{next.kanji} {next.title}</b> (kurang {formatIdr(next.minTotal - entitlement.lifetimeTotal)}).</>}</>}
                  </p>

                  {/* Tangga badge */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {BADGES.map(b => {
                      const got = entitlement.lifetimeTotal >= b.minTotal;
                      return (
                        <div
                          key={b.level}
                          className={`rounded-xl border px-1.5 py-1.5 text-center ${got ? 'border-gold/60 bg-gold/15' : 'border-border-subtle bg-surface-inset opacity-70'}`}
                        >
                          <div className={`text-sm font-heading ${got ? 'text-gold' : 'text-text-muted'}`}>{b.kanji}</div>
                          <div className="text-[10px] font-bold text-text-primary">{b.title}</div>
                          <div className="text-[9px] font-mono text-text-muted">{b.minTotal >= 1000 ? `${b.minTotal / 1000}rb` : b.minTotal}</div>
                        </div>
                      );
                    })}
                  </div>

                  {(asGift || (!entitlement.isLifetime && unitsLeft > 0)) && (
                    <>
                      <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-border-subtle bg-surface-card">
                        <span className="text-xs text-text-secondary">Jumlah setoran</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setUnits(u => Math.max(1, u - 1))}
                            className="w-7 h-7 rounded-lg border border-border-subtle flex items-center justify-center disabled:opacity-40"
                            disabled={unitsSafe <= 1}
                            title="Kurangi"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono font-bold text-text-primary w-24 text-center">{unitsSafe} × 25 rb</span>
                          <button
                            onClick={() => setUnits(u => Math.min(unitsMax, u + 1))}
                            className="w-7 h-7 rounded-lg border border-border-subtle flex items-center justify-center disabled:opacity-40"
                            disabled={unitsSafe >= unitsMax}
                            title="Tambah"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <button
                        disabled={!!busy}
                        onClick={() => donate('lifetime', lifeAmount)}
                        className="btn-cta w-full py-3 text-xs font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {busy === 'lifetime' ? <Loader2 className="w-4 h-4 animate-spin" /> : <InfinityIcon className="w-4 h-4" />}
                        Setor {formatIdr(lifeAmount)}
                      </button>
                      <p className="text-[10px] text-text-muted">
                        Satu setoran (berapa pun kelipatannya) membuka Full {cfg.fullDays} hari, bersambung dengan masa Full yang masih aktif.
                        "Selamanya" berarti selama SevnQuest beroperasi. Deck AI tetap dibatasi 30 kali per hari.
                      </p>
                    </>
                  )}
                </div>
              )}

              {tab === 'pass' && (
                <div className="rounded-2xl border border-border-subtle bg-surface-inset p-4 space-y-3 relative overflow-hidden">
                  <div className="skeuo-grain" />
                  <div className="relative z-[2] space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-heading font-black text-text-primary text-sm flex items-center gap-1.5">
                          <Ticket className="w-4 h-4 text-gold" /> Tambah Pack Pass
                        </h3>
                        <p className="text-[11px] text-text-secondary">
                          {formatIdr(cfg.passPriceIdr)} per pass. Dipakai di Ijin Kompe (Buku Saku) untuk membuka pack. Tidak pernah hangus.
                        </p>
                      </div>
                      <span className="rpg-badge-reward shrink-0">Saldo {entitlement.passBalance}</span>
                    </div>
                    {!passAllowed ? (
                      <p className="text-xs text-text-secondary">
                        Pass tambahan khusus pengguna Full yang masih aktif. Donasi bulanan atau tahunan sudah memberi pass setiap bulan.
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-4 gap-1.5">
                          {PASS_QUANTITY_OPTIONS.filter(q => q <= cfg.passMaxPerOrder).map(q => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => { setPassQty(q); playSound('click', soundEnabled); }}
                              className={`py-2.5 rounded-xl border text-xs font-bold transition-all ${passQty === q ? 'border-gold bg-gold/10 text-text-primary' : 'border-border-subtle bg-surface-card text-text-muted'}`}
                            >
                              {q} pass
                            </button>
                          ))}
                        </div>
                        <button
                          disabled={!!busy || passOrderAmount(passQty, { priceIdr: cfg.passPriceIdr, maxPerOrder: cfg.passMaxPerOrder }) === null}
                          onClick={() => {
                            const amount = passOrderAmount(passQty, { priceIdr: cfg.passPriceIdr, maxPerOrder: cfg.passMaxPerOrder });
                            if (amount !== null) void donate('pass', amount);
                          }}
                          className="btn-cta w-full py-3 text-xs font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          {busy === 'pass' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ticket className="w-4 h-4" />}
                          Beli {passQty} pass · {formatIdr(passQty * cfg.passPriceIdr)}
                        </button>
                        <p className="text-[10px] text-text-muted">
                          Pembelian pass bukan donasi: tidak menambah tingkat bulanan, tabungan lifetime, atau badge. Pass masuk setelah
                          pembayaran terverifikasi.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              )}

              {tab !== 'pass' && (
              <details className="text-xs" open={asGift}>
                <summary className="cursor-pointer text-text-muted">Beli untuk orang lain?</summary>
                <label className="mt-2 flex items-start gap-2.5 p-3 rounded-2xl border border-border-subtle bg-surface-inset cursor-pointer">
                  <input type="checkbox" checked={asGift} onChange={e => setAsGift(e.target.checked)} className="mt-0.5 w-4 h-4 accent-amber-500" />
                  <span>
                    <b className="text-text-primary">Jadikan key hadiah</b>
                    <span className="block text-text-muted">
                      Kamu mendapat key (SQ-XXXX-XXXX-XXXX) setelah pembayaran terverifikasi. Penerima menukarnya di Pengaturan → Tukar Key.
                    </span>
                  </span>
                </label>
              </details>
              )}

              {orders.some(o => o.status !== 'pending' && o.status !== 'claimed') && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-text-muted">Riwayat donasi</summary>
                  <div className="space-y-2 mt-2">
                    {orders.filter(o => o.status !== 'pending' && o.status !== 'claimed').map(o => (
                      <OrderRow key={o.id} order={o} onOpen={() => setView({ kind: 'order', order: o })} />
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </div>
    </ViewportPortal>
  );
};

const OrderRow: React.FC<{ order: PaymentOrder; onOpen: () => void }> = ({ order, onOpen }) => (
  <button
    onClick={onOpen}
    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-border-subtle bg-surface-inset hover:border-border-primary text-left text-xs"
  >
    <span className="flex-1 min-w-0">
      <span className="font-bold text-text-primary block truncate">{planLabel(order.tier_code, order.base_price_idr)}</span>
      <span className="text-[10px] text-text-muted font-mono">{order.order_code} · {formatDate(order.created_at)}</span>
    </span>
    <span className="font-mono font-bold text-text-primary">{formatIdr(order.amount_idr)}</span>
    <span className={`text-[10px] px-2 py-0.5 rounded-full border whitespace-nowrap ${STATUS_STYLE[order.status]}`}>{STATUS_LABEL[order.status]}</span>
  </button>
);

/**
 * QRIS untuk dibayar. Dengan `amount`, kode QR dibuat ulang dari QRIS statis merchant dengan nominal terisi
 * (QRIS bernominal); pembeli cukup scan. Bila pembuatan gagal, jatuh ke gambar QRIS statis.
 */
const QrisCard: React.FC<{ amount?: number }> = ({ amount }) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setDataUrl(null);
    if (!amount) return;
    (async () => {
      try {
        const [{ default: QRCode }, { toDynamicQris, MERCHANT_STATIC_QRIS }] = await Promise.all([
          import('qrcode'),
          import('../../utils/qris'),
        ]);
        const url = await QRCode.toDataURL(toDynamicQris(MERCHANT_STATIC_QRIS, amount), {
          errorCorrectionLevel: 'M', margin: 2, width: 560,
        });
        if (!cancelled) setDataUrl(url);
      } catch (err) {
        console.warn('[qris] gagal membuat QRIS bernominal, memakai QRIS statis:', err);
      }
    })();
    return () => { cancelled = true; };
  }, [amount]);

  const src = dataUrl || QRIS_IMAGE_URL;
  return (
    <div className="space-y-2">
      <div className="rounded-2xl overflow-hidden border border-border-subtle bg-white mx-auto max-w-[280px] p-2">
        <img
          src={src}
          alt={`QRIS ${MERCHANT_NAME}`}
          className="w-full h-auto block"
          style={{ imageRendering: 'pixelated' }}
          loading="eager"
        />
        <div className="text-center pb-1 pt-0.5 leading-tight">
          <div className="text-[11px] font-bold text-neutral-900">QRIS · {MERCHANT_NAME}</div>
          <div className="text-[10px] text-neutral-600 font-mono">NMID {MERCHANT_NMID}</div>
          {dataUrl && amount ? (
            <div className="text-[11px] font-bold text-neutral-900 mt-0.5">Nominal terisi: {formatIdr(amount)}</div>
          ) : null}
        </div>
      </div>
      <div className="flex justify-center">
        <a
          href={src}
          download={dataUrl ? `QRIS-SevnQuest-${amount}.png` : 'QRIS-SevnQuest.png'}
          className="inline-flex items-center gap-1.5 text-[11px] text-text-secondary hover:text-text-primary px-3 py-1.5 rounded-xl border border-border-subtle bg-surface-inset"
        >
          <Download className="w-3.5 h-3.5" /> Simpan gambar QRIS (untuk scan dari galeri)
        </a>
      </div>
    </div>
  );
};

/** Key akses dari pesanan yang sudah lunas. */
const OrderKey: React.FC<{ orderId: string }> = ({ orderId }) => {
  const [key, setKey] = useState<AccessKey | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    listMyAccessKeys().then(keys => setKey(keys.find(k => k.order_id === orderId) || null)).catch(() => setKey(null));
  }, [orderId]);
  if (!key) return null;
  return (
    <div className="space-y-1">
      <div className="text-[10px] uppercase tracking-wider text-text-muted font-bold">Key akses</div>
      <button
        onClick={async () => { try { await navigator.clipboard.writeText(key.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* */ } }}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-border-subtle bg-surface-card font-mono font-bold text-sm text-text-primary"
        title="Salin key"
      >
        {key.code}
        {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 opacity-70" />}
      </button>
      <div className="text-[11px] text-text-muted">
        {key.redeemed ? (key.redeemed_by_me ? 'Sudah aktif di akunmu.' : 'Sudah ditukar oleh akun lain.') : 'Belum dipakai. Hanya bisa ditukar sekali.'}
      </div>
    </div>
  );
};

/** Menit tunggu sebelum pembeli boleh melapor "sudah bayar" (mencegah klaim sebelum benar-benar membayar). */
export const CLAIM_DELAY_MIN = 5;

/**
 * Kapan formulir lapor pembayaran boleh dibuka: sudah pernah klaim, pesanan kedaluwarsa atau dibatalkan
 * (pembeli bisa saja sudah membayar sebelum membatalkan), atau lewat CLAIM_DELAY_MIN.
 */
export function claimUnlocked(order: Pick<PaymentOrder, 'status' | 'created_at' | 'expires_at'>, now = Date.now()): boolean {
  if (order.status === 'claimed' || order.status === 'expired' || order.status === 'cancelled') return true;
  if (order.status !== 'pending') return false;
  if (Date.parse(order.expires_at) < now) return true;
  const created = Date.parse(order.created_at);
  return !Number.isFinite(created) || now - created >= CLAIM_DELAY_MIN * 60_000;
}

export const OrderView: React.FC<{
  order: PaymentOrder;
  userId: string | null;
  soundEnabled: boolean;
  onUpdated: (o: PaymentOrder) => void;
  onCancelled: () => void;
}> = ({ order, userId, soundEnabled, onUpdated, onCancelled }) => {
  const [copied, setCopied] = useState(false);
  const [paidAt, setPaidAt] = useState(() => toLocalInputValue(new Date()));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimOpen, setClaimOpen] = useState(order.status === 'claimed');
  const [now, setNow] = useState(() => Date.now());

  // Jam lokal untuk membuka tautan lapor setelah CLAIM_DELAY_MIN menit.
  useEffect(() => {
    if (order.status !== 'pending') return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [order.status]);

  // Pantau status: pembayaran yang terdeteksi otomatis langsung terlihat tanpa memuat ulang.
  useEffect(() => {
    if (order.status !== 'pending' && order.status !== 'claimed' && order.status !== 'expired') return;
    let stopped = false;
    const tick = async () => {
      try {
        const fresh = await fetchOrder(order.id);
        if (!stopped && fresh && fresh.status !== order.status) {
          if (fresh.status === 'paid') playSound('fanfare', soundEnabled);
          onUpdated(fresh);
        }
      } catch {
        /* coba lagi pada putaran berikutnya */
      }
    };
    const timer = setInterval(tick, 8000);
    return () => { stopped = true; clearInterval(timer); };
  }, [order.id, order.status]);

  const expired = order.status === 'pending' && Date.parse(order.expires_at) < Date.now();
  const canClaim = order.status === 'pending' || order.status === 'claimed' || order.status === 'expired' || order.status === 'cancelled';
  const unlocked = claimUnlocked(order, now);
  const minutesLeft = Math.max(1, Math.ceil((Date.parse(order.created_at) + CLAIM_DELAY_MIN * 60_000 - now) / 60_000));
  const hasProof = !!file || !!order.proof_path;

  const copyAmount = async () => {
    try {
      await navigator.clipboard.writeText(String(order.amount_idr));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard tidak tersedia */
    }
  };

  const submitClaim = async () => {
    setError(null);
    if (!hasProof) {
      setError('Lampirkan screenshot bukti bayar dulu (halaman "berhasil" dari e-wallet/m-banking).');
      return;
    }
    if (file && file.size > 3 * 1024 * 1024) {
      setError('Ukuran screenshot maksimal 3 MB.');
      return;
    }
    setBusy(true);
    try {
      let proofPath: string | null = null;
      if (file) {
        if (!userId) throw new Error('not_authenticated');
        // Bukti wajib: gagal unggah = klaim tidak dikirim.
        try {
          proofPath = await uploadPaymentProof(userId, order.id, file);
        } catch (err) {
          console.warn('[upgrade] unggah bukti gagal:', err);
          setError('Screenshot gagal diunggah. Periksa koneksi lalu coba lagi.');
          playSound('wrong', soundEnabled);
          return;
        }
      }
      const when = paidAt ? new Date(paidAt) : new Date();
      const updated = await submitPaymentClaim(order.id, Number.isFinite(when.getTime()) ? when : new Date(), proofPath);
      playSound('fanfare', soundEnabled);
      onUpdated(updated);
    } catch (err) {
      setError(billingErrorMessage(err));
      playSound('wrong', soundEnabled);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await cancelPaymentOrder(order.id);
      onCancelled();
    } catch (err) {
      setError(billingErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const claimForm = (
    <div className="rounded-2xl border border-border-subtle bg-surface-inset p-4 space-y-3">
      {error && <p className="text-xs text-rose-400">{error}</p>}
      <label className="block space-y-1">
        <span className="text-[11px] font-bold text-text-secondary">Jam bayar</span>
        <input
          type="datetime-local"
          value={paidAt}
          onChange={e => setPaidAt(e.target.value)}
          className="w-full bg-surface-card border border-border-subtle rounded-xl px-3 py-2 text-xs text-text-primary"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-[11px] font-bold text-text-secondary">Screenshot bukti bayar (wajib, maks. 3 MB)</span>
        <span className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-border-subtle text-xs text-text-muted cursor-pointer">
          <Upload className="w-4 h-4" />
          <span className="truncate">{file ? file.name : order.proof_path ? 'Bukti sudah terunggah (pilih untuk mengganti)' : 'Pilih gambar'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={e => setFile(e.target.files?.[0] || null)}
          />
        </span>
      </label>
      <button
        disabled={busy || !hasProof}
        onClick={submitClaim}
        className="btn-cta w-full py-3 text-xs font-heading font-black flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        {order.status === 'claimed' ? 'Perbarui laporan' : 'Kirim bukti bayar'}
      </button>
      {order.status === 'pending' && (
        <button type="button" disabled={busy} onClick={() => setClaimOpen(false)} className="w-full text-[11px] text-text-muted">
          Tutup
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div>
          <div className="font-bold text-text-primary">{planLabel(order.tier_code, order.base_price_idr)}</div>
          <div className="font-mono text-text-muted">Kode pesanan {order.order_code}</div>
        </div>
        <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLE[expired ? 'expired' : order.status]}`}>
          {STATUS_LABEL[expired ? 'expired' : order.status]}
        </span>
      </div>

      {order.status === 'paid' && (
        <div className="p-3.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-300 space-y-2">
          <p>
            {order.as_gift
              ? `Pembayaran terverifikasi pada ${formatDate(order.verified_at)}. Berikan key di bawah kepada penerima hadiah.`
              : order.tier_code === 'pass'
                ? `Pembayaran terverifikasi pada ${formatDate(order.verified_at)}. Pass sudah masuk ke saldo Ijin Kompe-mu.`
                : `Donasi sudah diverifikasi pada ${formatDate(order.verified_at)} dan tercatat di akunmu. Terima kasih sudah mendukung SevnQuest!`}
          </p>
          <OrderKey orderId={order.id} />
        </div>
      )}
      {order.status === 'rejected' && (
        <div className="p-3.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-300 space-y-1">
          <p>Pembayaran tidak bisa diverifikasi{order.reject_reason ? `: ${order.reject_reason}` : '.'}</p>
          <p>Bila kamu yakin sudah membayar, hubungi kami lewat Pengaturan → Call Center dengan kode pesanan {order.order_code}.</p>
        </div>
      )}
      {order.status === 'claimed' && (
        <div className="p-3.5 rounded-2xl border border-indigo/40 bg-indigo/10 text-xs text-text-primary flex gap-2">
          <Clock className="w-4 h-4 text-indigo shrink-0 mt-0.5" />
          <p>Klaim diterima. Pembayaran biasanya terdeteksi otomatis; bila tidak, admin mengecek setiap malam dan donasi tercatat <b>paling lambat 1×24 jam</b>. Kamu boleh menutup halaman ini.</p>
        </div>
      )}

      {(order.status === 'pending' || order.status === 'claimed' || order.status === 'expired') && (
        <>
          <div className="rounded-2xl border border-gold/50 bg-gold/10 p-4 text-center space-y-1">
            <div className="text-[11px] uppercase tracking-wider text-text-secondary font-bold">Bayar tepat sejumlah</div>
            <button onClick={copyAmount} className="inline-flex items-center gap-2 font-mono font-black text-3xl text-gold" title="Salin nominal">
              {formatIdr(order.amount_idr)}
              {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5 opacity-70" />}
            </button>
            <p className="text-[11px] text-text-muted">
              Donasi {formatIdr(order.base_price_idr)} ditambah kode unik {order.unique_code}. Nominal persis ini yang dipakai untuk
              mencocokkan pembayaran ke akunmu secara otomatis.
            </p>
            {order.status === 'pending' && (
              <p className={`text-[11px] ${expired ? 'text-rose-400' : 'text-text-secondary'}`}>
                {expired ? 'Batas waktu lewat. Bila sudah terlanjur bayar, kirim bukti bayar di bawah.' : `Bayar sebelum ${formatDate(order.expires_at)}`}
              </p>
            )}
          </div>

          <QrisCard amount={order.amount_idr} />

          <ol className="text-xs text-text-secondary space-y-1 list-decimal pl-5">
            <li>Buka e-wallet atau m-banking apa pun yang mendukung QRIS.</li>
            <li>Scan QRIS di atas (atau simpan gambarnya lalu scan dari galeri).</li>
            <li>Pastikan nama merchant <b>{MERCHANT_NAME}</b> dan nominal <b className="text-gold">{formatIdr(order.amount_idr)}</b> (sudah terisi; bila aplikasi tetap meminta nominal, ketik persis angka itu).</li>
            <li>Bayar. Halaman ini berubah sendiri begitu pembayaran terverifikasi.</li>
            <li>Belum terverifikasi setelah {CLAIM_DELAY_MIN} menit? Laporkan dengan screenshot bukti bayar supaya admin mengecek.</li>
          </ol>

          {order.status === 'pending' && !claimOpen && (
            <div className="rounded-2xl border border-border-subtle bg-surface-inset p-4 space-y-2 text-center">
              <p className="text-xs text-text-secondary flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-gold" /> Menunggu pembayaran…
              </p>
              {unlocked ? (
                <button type="button" onClick={() => setClaimOpen(true)} className="text-[11px] font-bold text-indigo underline underline-offset-2">
                  Sudah bayar tapi belum terverifikasi?
                </button>
              ) : (
                <p className="text-[11px] text-text-muted">
                  Sudah bayar tapi belum terverifikasi? Opsi lapor muncul dalam {minutesLeft} menit.
                </p>
              )}
              {!expired && (
                <button disabled={busy} onClick={cancel} className="block w-full text-[11px] text-text-muted hover:text-rose-400">
                  Batalkan pesanan
                </button>
              )}
            </div>
          )}

          {canClaim && unlocked && (claimOpen || order.status !== 'pending') && claimForm}
        </>
      )}

      {order.status === 'cancelled' && (
        <>
          <div className="p-3.5 rounded-2xl border border-border-subtle bg-surface-inset text-xs text-text-secondary space-y-1">
            <p>
              Pesanan ini dibatalkan. Bila kamu sudah terlanjur membayar {formatIdr(order.amount_idr)}, kirim screenshot bukti bayar
              di bawah supaya admin bisa mencatat donasimu.
            </p>
            <p className="text-text-muted">Belum membayar? Tidak perlu berbuat apa-apa; buat pesanan baru bila ingin berdonasi.</p>
          </div>
          {claimForm}
        </>
      )}
    </div>
  );
};
