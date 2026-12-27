// ==============================================================================
// KERANGKA HALAMAN ("bone") — ditampilkan selagi kode/data sebuah layar dimuat.
// Permukaan polos bertoken + jahitan sashiko; gerak hanya denyut opasitas lembut
// (.bone, src/index.css), mati otomatis pada prefers-reduced-motion.
// Dipakai juga oleh BootSplash (bundel pertama): jangan mengimpor data/ikon di sini.
// ==============================================================================

import type { ReactNode } from 'react';
import { ViewportPortal } from '../ui/ViewportPortal';

/** Bentuk kerangka; dipilih menyerupai layar aslinya agar isi tidak melompat saat siap. */
export type SkeletonVariant = 'grid' | 'list' | 'library' | 'shelf' | 'quiz';

export function Bone({ className = '' }: { className?: string }) {
  return <div className={`bone ${className}`} />;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function BonePanel({ className = '', stitched = false, children }: { className?: string; stitched?: boolean; children: ReactNode }) {
  return (
    <div className={`panel ${stitched ? 'panel-stitched' : ''} overflow-hidden flex flex-col justify-center ${className}`}>
      <div className="skeuo-grain" />
      <div className="relative z-[2]">{children}</div>
    </div>
  );
}

function HeadingBones() {
  return (
    <BonePanel stitched>
      <div className="flex items-center gap-3.5 py-1">
        <Bone className="w-12 h-12 shrink-0" />
        <div className="flex-1 min-w-0 space-y-2.5">
          <Bone className="h-4 w-2/5" />
          <Bone className="h-3 w-3/4" />
        </div>
      </div>
    </BonePanel>
  );
}

function RowBones({ count }: { count: number }) {
  return (
    <div className="space-y-2.5 sm:space-y-3">
      {range(count).map(i => (
        <BonePanel key={i} className="!p-3.5">
          <div className="flex items-center gap-3">
            <Bone className="w-10 h-10 shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <Bone className={`h-3.5 ${i % 2 ? 'w-1/2' : 'w-2/3'}`} />
              <Bone className="h-2.5 w-1/3" />
            </div>
            <Bone className="w-12 h-6 shrink-0" />
          </div>
        </BonePanel>
      ))}
    </div>
  );
}

function TileBones({ count, className, tall = false }: { count: number; className: string; tall?: boolean }) {
  return (
    <div className={`grid gap-2.5 sm:gap-3 md:gap-4 ${className}`}>
      {range(count).map(i => (
        <BonePanel key={i} className="!p-3">
          <div className={`flex flex-col items-center justify-center gap-2.5 ${tall ? 'min-h-[140px]' : 'min-h-[76px]'}`}>
            <Bone className={tall ? 'w-16 h-20' : 'w-9 h-9'} />
            <Bone className="h-3 w-2/3" />
          </div>
        </BonePanel>
      ))}
    </div>
  );
}

const CONTENT: Record<SkeletonVariant, () => ReactNode> = {
  grid: () => <><HeadingBones /><TileBones count={4} tall className="grid-cols-1 sm:grid-cols-2" /></>,
  list: () => <><HeadingBones /><RowBones count={5} /></>,
  library: () => (
    <>
      <div className="flex gap-2 overflow-hidden">{range(5).map(i => <Bone key={i} className="h-10 w-24 shrink-0" />)}</div>
      <Bone className="h-12 w-full" />
      <RowBones count={5} />
    </>
  ),
  shelf: () => <><HeadingBones /><TileBones count={6} tall className="grid-cols-2 sm:grid-cols-3" /></>,
  quiz: () => (
    <>
      <Bone className="h-2.5 w-full" />
      <BonePanel stitched>
        <div className="flex flex-col items-center justify-center gap-4 min-h-[170px]">
          <Bone className="h-3 w-24" />
          <Bone className="h-9 w-1/2" />
          <Bone className="h-3 w-2/3" />
        </div>
      </BonePanel>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">{range(4).map(i => <Bone key={i} className="h-14 w-full" />)}</div>
    </>
  ),
};

interface PageSkeletonProps {
  /** Dibacakan pembaca layar: "Memuat {label}...". */
  label: string;
  variant?: SkeletonVariant;
}

/** Kerangka isi halaman (di dalam <main>). */
export function PageSkeleton({ label, variant = 'list' }: PageSkeletonProps) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Memuat {label}...</span>
      <div aria-hidden="true" className="space-y-4 pb-8">{CONTENT[variant]()}</div>
    </div>
  );
}

/** Kerangka layar penuh untuk modal lazy; lapisannya sama dengan Donasi/Upgrade (di atas modal pemanggil). */
export function OverlaySkeleton({ label }: { label: string }) {
  return (
    <ViewportPortal>
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-[9950] flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-black/80 overflow-y-auto overscroll-contain"
      >
        <span className="sr-only">Memuat {label}...</span>
        <div aria-hidden="true" className="my-auto w-full max-w-lg">
          <BonePanel stitched>
            <div className="space-y-4 py-2">
              <Bone className="h-5 w-1/2" />
              <Bone className="h-3 w-4/5" />
              <Bone className="h-24 w-full" />
              <Bone className="h-24 w-full" />
              <Bone className="h-11 w-full" />
            </div>
          </BonePanel>
        </div>
      </div>
    </ViewportPortal>
  );
}

/** Kerangka seluruh aplikasi (header, Beranda, navigasi) untuk pemain yang sudah masuk, selagi App dimuat. */
export function AppShellSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[100dvh] flex flex-col bg-surface-base text-text-primary md:pl-24"
      style={{ paddingBottom: 'max(5rem, calc(4rem + env(safe-area-inset-bottom)))' }}
    >
      <span className="sr-only">Memuat SevnQuest...</span>
      <header
        className="sticky top-0 z-30 bg-surface-card/95 border-b border-border-subtle shadow-md px-4 py-2.5 sm:py-3"
        style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
      >
        <div className="max-w-4xl lg:max-w-6xl xl:max-w-7xl mx-auto w-full flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-surface-inset border border-border-subtle flex items-center justify-center font-heading text-base text-gold select-none">冒</div>
            <div>
              <span className="text-xs sm:text-sm font-bold tracking-widest font-heading">SevnQuest</span>
              <p className="text-[10px] text-text-secondary font-mono tracking-wider">Menyiapkan petualanganmu...</p>
            </div>
          </div>
          <Bone className="w-16 h-8" />
        </div>
      </header>

      <div aria-hidden="true" className="flex-1 max-w-4xl lg:max-w-6xl xl:max-w-7xl w-full mx-auto px-3.5 sm:px-4 py-4 sm:py-5">
        <div className="w-full max-w-lg md:max-w-3xl lg:max-w-none mx-auto space-y-4 md:space-y-5 px-2 sm:px-0">
          <div className="space-y-4 md:space-y-5 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-stretch">
            <BonePanel stitched className="lg:col-span-6 xl:col-span-7">
              <div className="flex items-center gap-3 sm:gap-5 md:gap-8 min-h-[150px] sm:min-h-[180px] md:min-h-[260px] lg:min-h-[320px]">
                <div className="w-[40%] shrink-0 flex justify-center"><Bone className="w-20 h-28 md:w-32 md:h-44" /></div>
                <div className="flex-1 min-w-0 space-y-3">
                  <Bone className="h-6 w-3/4" />
                  <Bone className="h-5 w-1/2" />
                  <Bone className="h-2.5 w-full" />
                  <Bone className="h-6 w-2/3" />
                </div>
              </div>
            </BonePanel>
            <div className="space-y-4 md:space-y-5 lg:col-span-6 xl:col-span-5 lg:flex lg:flex-col lg:gap-5 lg:space-y-0">
              <HeadingBones />
              <TileBones count={3} className="grid-cols-3 lg:flex-1" />
            </div>
          </div>
          <BonePanel className="!p-3"><Bone className="h-11 w-full" /></BonePanel>
          <TileBones count={4} className="grid-cols-2 sm:grid-cols-4" />
        </div>
      </div>

      <div
        aria-hidden="true"
        style={{ paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom))' }}
        className="fixed z-40 skeuo-navbar bottom-0 inset-x-0 md:inset-x-auto md:top-0 md:left-0 md:w-24 md:h-[100dvh] pt-1.5 px-1 sm:px-2 md:py-8"
      >
        <div className="max-w-xl md:max-w-none mx-auto w-full flex md:flex-col items-center justify-around md:justify-start md:gap-5 relative z-10">
          {range(7).map(i => (
            <div key={i} className="flex flex-col items-center justify-center gap-1.5 min-w-[44px] min-h-[52px]">
              <Bone className="w-8 h-8" />
              <Bone className="w-8 h-1.5" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
