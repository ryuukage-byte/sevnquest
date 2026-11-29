// ==============================================================================
// SEVNEXPLAINER — STAGE RENDERER
// Komponen MURNI: FrameState -> SVG. Tidak punya state, timer, atau akses DOM global, sehingga
// pemutar interaktif dan renderer video (Remotion) memanggil komponen yang sama dengan
// FrameState yang sama dan menghasilkan visual yang sama.
// `interactive={false}` menghapus semua kontrol interaktif (area klik, cincin seleksi).
// Tanpa gradient (Washi & Sashiko): permukaan polos + garis jahit putus-putus.
// ==============================================================================

import React from 'react';
import { layoutAnnotation, wrapText, ANNOTATION_STYLE, type FrameState, type RenderObject } from '../../engine/explainer/evaluator';
import type { Explanation } from '../../engine/explainer/dsl';

export interface UserCamera { x: number; y: number; zoom: number }

export interface ExplainerStageProps {
  frame: FrameState;
  stage: Explanation['stage'];
  interactive?: boolean;
  selectedId?: string | null;
  onSelect?: (obj: RenderObject) => void;
  /** Kamera pengguna (mode jelajah) menimpa kamera timeline hanya pada tampilan, bukan pada data. */
  userCamera?: UserCamera | null;
  showSubtitle?: boolean;
  className?: string;
  svgRef?: React.Ref<SVGSVGElement>;
  onPointerDown?: React.PointerEventHandler<SVGSVGElement>;
  onPointerMove?: React.PointerEventHandler<SVGSVGElement>;
  onPointerUp?: React.PointerEventHandler<SVGSVGElement>;
}

const FONT = "var(--font-jp, 'Noto Sans JP', 'Noto Serif JP', sans-serif)";
const CARD_FILL = '#1f2330';
const SUB_FILL = '#0b0d14';

function arrowHead(x: number, y: number, ang: number, size = 22): string {
  const a1 = ang + Math.PI * 0.85;
  const a2 = ang - Math.PI * 0.85;
  return `${x},${y} ${x + Math.cos(a1) * size},${y + Math.sin(a1) * size} ${x + Math.cos(a2) * size},${y + Math.sin(a2) * size}`;
}

export const ExplainerStage: React.FC<ExplainerStageProps> = ({
  frame, stage, interactive = false, selectedId = null, onSelect, userCamera = null, showSubtitle = true,
  className, svgRef, onPointerDown, onPointerMove, onPointerUp,
}) => {
  const cam = userCamera ?? frame.camera;
  const W = stage.width;
  const H = stage.height;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      role="img"
      aria-label={frame.subtitle ?? frame.sceneTitle}
      preserveAspectRatio="xMidYMid meet"
      style={{ display: 'block', width: '100%', height: 'auto', touchAction: interactive ? 'none' : undefined }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <rect x={0} y={0} width={W} height={H} fill={stage.background} />

      <g transform={`translate(${W / 2} ${H / 2}) scale(${cam.zoom}) translate(${-cam.x} ${-cam.y})`}>
        {/* sorotan (di bawah teks) */}
        {frame.highlights.map(h => (
          <rect
            key={h.id} x={h.x - h.w / 2} y={h.y - h.h / 2} width={h.w} height={h.h} rx={18}
            fill={h.color} fillOpacity={0.2 * h.alpha} stroke={h.color} strokeOpacity={h.alpha} strokeWidth={4} strokeDasharray="14 8"
          />
        ))}

        {/* objek */}
        {frame.objects.map(o => {
          const sel = interactive && selectedId === o.id;
          return (
            <g key={o.id} transform={`translate(${o.x} ${o.y}) rotate(${o.rotation}) scale(${o.scale})`} opacity={o.opacity}>
              {o.kind === 'rect' ? (
                <rect x={-o.w / 2} y={-o.h / 2} width={o.w} height={o.h} rx={16} fill={o.color} />
              ) : (
                <>
                  {o.reading && (
                    <text y={-o.fontSize * 0.78} textAnchor="middle" dominantBaseline="central" fontSize={o.fontSize * 0.28} fill={o.color} fillOpacity={0.75} style={{ fontFamily: FONT }}>
                      {o.reading}
                    </text>
                  )}
                  <text textAnchor="middle" dominantBaseline="central" fontSize={o.fontSize} fontWeight={600} fill={o.color} style={{ fontFamily: FONT }}>
                    {o.text}
                  </text>
                </>
              )}
              {sel && (
                <rect x={-o.w / 2 - 8} y={-o.h / 2 - 8} width={o.w + 16} height={o.h + 16} rx={20} fill="none" stroke="#e0b050" strokeWidth={5} strokeDasharray="16 10" />
              )}
              {interactive && o.interactive && (
                <rect
                  x={-o.w / 2 - 6} y={-o.h / 2 - 6} width={o.w + 12} height={o.h + 12} fill="transparent"
                  style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-label={`Pilih ${o.text}`}
                  onClick={() => onSelect?.(o)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(o); } }}
                />
              )}
            </g>
          );
        })}

        {/* konektor */}
        {frame.connectors.map(c => {
          const y1 = c.y1 - 95; const y2 = c.y2 - 95;
          const mx = (c.x1 + c.x2) / 2; const my = Math.min(y1, y2) - 120;
          const ang = Math.atan2(y2 - my, c.x2 - mx);
          return (
            <g key={c.id} opacity={c.alpha}>
              <path d={`M ${c.x1} ${y1} Q ${mx} ${my} ${c.x2} ${y2}`} fill="none" stroke={c.color} strokeWidth={5} strokeDasharray="4 12" strokeLinecap="round" />
              <polygon points={arrowHead(c.x2, y2, ang)} fill={c.color} />
              {c.label && (
                <text x={mx} y={my + 10} textAnchor="middle" fontSize={34} fontWeight={700} fill={c.color} style={{ fontFamily: FONT }}>{c.label}</text>
              )}
            </g>
          );
        })}

        {/* anotasi */}
        {frame.annotations.map(a => {
          const { lines, height } = layoutAnnotation(a);
          const st = ANNOTATION_STYLE;
          const left = a.x - a.width / 2;
          let y = a.y + st.padding;
          return (
            <g key={a.id} opacity={a.alpha}>
              <rect x={left} y={a.y} width={a.width} height={height} rx={22} fill={CARD_FILL} stroke="#e0b050" strokeOpacity={0.7} strokeWidth={3} strokeDasharray="12 8" />
              {a.title && (() => { const ty = (y += st.titleSize * 0.5); y += st.titleSize * 0.5 + st.titleGap; return (
                <text x={left + st.padding} y={ty} dominantBaseline="central" fontSize={st.titleSize} fontWeight={700} fill="#e0b050" style={{ fontFamily: FONT }}>{a.title}</text>
              ); })()}
              {lines.map((ln, i) => (
                <text key={i} x={left + st.padding} y={y + i * st.lineHeight + st.lineHeight / 2} dominantBaseline="central" fontSize={st.bodySize} fill={a.color} style={{ fontFamily: FONT }}>{ln}</text>
              ))}
            </g>
          );
        })}

        {/* kursor */}
        {frame.cursor.visible && (
          <g transform={`translate(${frame.cursor.x} ${frame.cursor.y})`}>
            {frame.cursor.click !== null && (
              <circle r={14 + frame.cursor.click * 56} fill="none" stroke="#e0b050" strokeWidth={5} strokeOpacity={1 - frame.cursor.click} />
            )}
            <polygon points="0,0 0,46 12,35 22,58 32,53 22,31 38,31" fill="#f3ead7" stroke="#0b0d14" strokeWidth={3} strokeLinejoin="round" transform={frame.cursor.click !== null ? 'scale(0.9)' : undefined} />
          </g>
        )}
      </g>

      {/* subtitle: koordinat layar, tidak ikut kamera */}
      {showSubtitle && frame.subtitle && (() => {
        const lines = wrapText(frame.subtitle, 1640 / 40).slice(0, 3);
        const h = lines.length * 54 + 28;
        return (
          <g>
            <rect x={140} y={H - h - 36} width={W - 280} height={h} rx={16} fill={SUB_FILL} fillOpacity={0.78} />
            {lines.map((ln, i) => (
              <text key={i} x={W / 2} y={H - h - 36 + 14 + i * 54 + 27} textAnchor="middle" dominantBaseline="central" fontSize={40} fill="#f3ead7" style={{ fontFamily: FONT }}>{ln}</text>
            ))}
          </g>
        );
      })()}

      {/* jahitan sashiko di tepi panggung */}
      <rect x={14} y={14} width={W - 28} height={H - 28} rx={26} fill="none" stroke="#97b5e0" strokeOpacity={0.35} strokeWidth={3} strokeDasharray="18 12" />
    </svg>
  );
};
