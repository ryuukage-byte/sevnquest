// Papan Scrabble Kana 15x15 (tampilan saja). Kotak diklik untuk menaruh/mengambil ubin sementara.
import React from 'react';
import { Star } from 'lucide-react';
import { BOARD_SIZE, CENTER, EMPTY, cellAt, premiumAt, type Premium } from '../../engine/scrabble/board';
import { tilePoints } from '../../engine/scrabble/tiles';
import type { Placement } from '../../engine/scrabble/rules';

interface Props {
  board: string;
  pending: readonly Placement[];
  /** Kotak yang baru diisi lawan/langkah terakhir (disorot). */
  lastCells?: ReadonlySet<number>;
  disabled?: boolean;
  onCell: (r: number, c: number) => void;
}

const PREMIUM_STYLE: Record<Exclude<Premium, null>, { cls: string; label: string }> = {
  TW: { cls: 'bg-wine-accent/30 text-wine-accent', label: '3K' },
  DW: { cls: 'bg-rose-500/20 text-rose-400', label: '2K' },
  TL: { cls: 'bg-indigo/30 text-indigo', label: '3H' },
  DL: { cls: 'bg-gold/20 text-gold', label: '2H' },
};

export const ScrabbleBoard: React.FC<Props> = React.memo(({ board, pending, lastCells, disabled, onCell }) => {
  const pend = new Map<number, string>();
  for (const p of pending) pend.set(p.r * BOARD_SIZE + p.c, p.ch);

  const cells: React.ReactNode[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      const fixed = cellAt(board, r, c);
      const temp = pend.get(idx);
      const prem = premiumAt(r, c);
      const isCenter = r === CENTER && c === CENTER;
      let content: React.ReactNode = null;
      let cls = 'bg-surface-inset border-border-subtle';

      if (fixed !== EMPTY) {
        cls = `bg-gold/25 border-gold/60 text-text-primary ${lastCells?.has(idx) ? 'ring-2 ring-indigo' : ''}`;
        content = (
          <>
            <span className="font-bold leading-none">{fixed}</span>
            <span className="absolute right-[1px] bottom-0 text-[6px] sm:text-[8px] font-mono text-text-secondary leading-none">{tilePoints(fixed)}</span>
          </>
        );
      } else if (temp) {
        cls = 'bg-surface-elevated border-wine-accent text-text-primary ring-2 ring-wine-accent';
        content = (
          <>
            <span className="font-bold leading-none">{temp}</span>
            <span className="absolute right-[1px] bottom-0 text-[6px] sm:text-[8px] font-mono text-text-secondary leading-none">{tilePoints(temp)}</span>
          </>
        );
      } else if (isCenter) {
        cls = `${PREMIUM_STYLE.DW.cls} border-border-subtle`;
        content = <Star className="w-3 h-3 sm:w-4 sm:h-4" aria-label="Tengah" />;
      } else if (prem) {
        cls = `${PREMIUM_STYLE[prem].cls} border-border-subtle`;
        content = <span className="text-[7px] sm:text-[9px] font-mono font-bold leading-none">{PREMIUM_STYLE[prem].label}</span>;
      }

      cells.push(
        <button
          key={idx}
          type="button"
          disabled={disabled || (fixed !== EMPTY)}
          onClick={() => onCell(r, c)}
          aria-label={`Baris ${r + 1}, kolom ${c + 1}${fixed !== EMPTY ? `, ${fixed}` : temp ? `, ${temp} sementara` : ''}`}
          className={`relative aspect-square rounded-[3px] border flex items-center justify-center text-[11px] sm:text-base p-0 ${cls} ${
            fixed === EMPTY && !disabled ? 'cursor-pointer hover:border-border-primary' : 'cursor-default'
          }`}
        >
          {content}
        </button>
      );
    }
  }

  return (
    <div
      className="grid gap-[2px] p-1.5 rounded-2xl border border-dashed border-thread bg-surface-card w-full max-w-[34rem] mx-auto"
      style={{ gridTemplateColumns: `repeat(${BOARD_SIZE}, minmax(0, 1fr))` }}
      role="grid"
      aria-label="Papan Scrabble Kana"
    >
      {cells}
    </div>
  );
});
ScrabbleBoard.displayName = 'ScrabbleBoard';
