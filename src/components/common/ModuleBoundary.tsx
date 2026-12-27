import { Suspense, ReactNode } from 'react';
import { ErrorBoundary } from '../ErrorBoundary';
import { OverlaySkeleton, PageSkeleton, type SkeletonVariant } from './Skeleton';

interface ModuleBoundaryProps {
  /** Nama modul (muncul di fallback error & dibacakan saat memuat). */
  label: string;
  /** Dipanggil saat pemain menekan "Coba Pulihkan" pada fallback error. */
  onReset?: () => void;
  /** Kerangka selagi modul dimuat: bentuk halaman, atau 'overlay' untuk modal layar penuh. */
  skeleton?: SkeletonVariant | 'overlay';
  children: ReactNode;
}

/**
 * Pembungkus per-modul: error di satu modul (Perpustakaan, Buku Saku, dst.) tidak lagi
 * menjatuhkan seluruh aplikasi, dan modul yang di-lazy-load mendapat kerangka halaman.
 */
export function ModuleBoundary({ label, onReset, skeleton = 'list', children }: ModuleBoundaryProps) {
  return (
    <ErrorBoundary label={label} onReset={onReset}>
      <Suspense fallback={skeleton === 'overlay' ? <OverlaySkeleton label={label} /> : <PageSkeleton label={label} variant={skeleton} />}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}
