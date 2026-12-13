// components/protocol-book/drawings.tsx
//
// The Protocol Book's SVG drawings: the two foundations drawings (skin layers, treatment depth), the face-zone map, the
// nail map and the step icons. Labels come from lib/protocol-book/content.ts so they follow the language switch.
//
// NOTE: the prototype's own SVG paths (protocol-book.html) replace these shapes 1:1 when its content is moved in; the
// component names, props and the zone / icon ids stay the same, so nothing else changes then.
import type { FaceZone, NailZone, StepIconId } from '@/lib/protocol-book/content';

const GREEN = 'var(--k-green, #1F3A30)';
const PINK = 'var(--k-pink, #E9A9A1)';
const PETAL = 'var(--k-petal, #FBEDE9)';
const SAGE = 'var(--k-sage, #DCE4D5)';
const CREAM = 'var(--k-cream, #FBF8F1)';

type Labels = { labels: string[]; title: string };

/** Skin layers: epidermis / dermis / hypodermis, labelled from content. */
export function SkinLayers({ labels, title }: Labels) {
  const bands = [
    { y: 30, h: 40, fill: PETAL },
    { y: 70, h: 80, fill: SAGE },
    { y: 150, h: 60, fill: CREAM },
  ];
  return (
    <svg viewBox="0 0 320 220" role="img" aria-label={title} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <path d="M10 30 Q 60 18 110 30 T 210 30 T 310 30 V 210 H 10 Z" fill={PETAL} stroke={GREEN} strokeWidth="1.2" />
      {bands.map((b, i) => (
        <rect key={i} x="10" y={b.y} width="300" height={b.h} fill={b.fill} stroke={GREEN} strokeWidth="0.8" opacity="0.95" />
      ))}
      {[60, 130, 200, 260].map((x) => (
        <path key={x} d={`M${x} 205 C ${x - 6} 170, ${x + 6} 120, ${x} 75`} fill="none" stroke={PINK} strokeWidth="2" strokeLinecap="round" />
      ))}
      {labels.slice(0, 3).map((t, i) => (
        <text key={i} x="160" y={[54, 114, 184][i]} textAnchor="middle" fontSize="13" fontWeight="700" fill={GREEN}>{t}</text>
      ))}
    </svg>
  );
}

/** Treatment depth chart: how deep each treatment family reaches, by layer. No numbers (manufacturer rule). */
export function TreatmentDepth({ labels, title }: Labels) {
  const rows = labels.length ? labels : [''];
  const rowH = 200 / rows.length;
  return (
    <svg viewBox="0 0 320 220" role="img" aria-label={title} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <rect x="10" y="10" width="300" height="200" rx="14" fill={CREAM} stroke={GREEN} strokeWidth="1" />
      {rows.map((t, i) => {
        const depth = 60 + ((i + 1) / rows.length) * 230;
        return (
          <g key={i}>
            <rect x="20" y={18 + i * rowH} width={depth - 20} height={Math.max(rowH - 10, 8)} rx="7" fill={i % 2 ? SAGE : PETAL} stroke={GREEN} strokeWidth="0.6" />
            <text x="30" y={18 + i * rowH + Math.max(rowH - 10, 8) / 2 + 4} fontSize="11.5" fontWeight="600" fill={GREEN}>{t}</text>
          </g>
        );
      })}
    </svg>
  );
}

const FACE_ZONES: Record<FaceZone, React.ReactNode> = {
  'full-face': <ellipse cx="100" cy="110" rx="64" ry="82" />,
  forehead: <path d="M52 70 Q100 30 148 70 L146 82 Q100 62 54 82 Z" />,
  brows: <path d="M62 92 Q78 84 92 92 M108 92 Q122 84 138 92" strokeWidth="6" fill="none" />,
  eyes: <g><ellipse cx="78" cy="104" rx="12" ry="6" /><ellipse cx="122" cy="104" rx="12" ry="6" /></g>,
  nose: <path d="M94 104 L100 140 L106 104 Z" />,
  cheeks: <g><ellipse cx="66" cy="132" rx="16" ry="14" /><ellipse cx="134" cy="132" rx="16" ry="14" /></g>,
  'upper-lip': <path d="M86 152 Q100 146 114 152 L114 156 Q100 152 86 156 Z" />,
  chin: <ellipse cx="100" cy="178" rx="20" ry="11" />,
  jaw: <path d="M42 140 Q56 186 100 192 Q144 186 158 140 L152 140 Q140 178 100 184 Q60 178 48 140 Z" />,
  neck: <rect x="78" y="194" width="44" height="26" rx="6" />,
  decollete: <path d="M40 226 Q100 210 160 226 L170 240 H30 Z" />,
};

/** Face map: the outline plus the protocol's treated zones highlighted in pink. */
export function FaceMap({ zones, title }: { zones: FaceZone[]; title: string }) {
  return (
    <svg viewBox="0 0 200 240" role="img" aria-label={title} style={{ width: '100%', maxWidth: 200, height: 'auto', display: 'block', margin: '0 auto' }}>
      <ellipse cx="100" cy="110" rx="64" ry="82" fill={CREAM} stroke={GREEN} strokeWidth="1.4" />
      <rect x="80" y="190" width="40" height="30" fill={CREAM} stroke={GREEN} strokeWidth="1.2" />
      <g fill={PINK} stroke={PINK} opacity="0.75">
        {zones.map((z) => <g key={z}>{FACE_ZONES[z]}</g>)}
      </g>
      <g fill="none" stroke={GREEN} strokeWidth="1.2" strokeLinecap="round">
        <path d="M66 92 Q78 86 90 92 M110 92 Q122 86 134 92" />
        <path d="M70 104 Q78 100 86 104 M114 104 Q122 100 130 104" />
        <path d="M100 108 L96 136 Q100 140 104 136" />
        <path d="M86 156 Q100 164 114 156" />
      </g>
    </svg>
  );
}

const NAIL_ZONES: Record<NailZone, React.ReactNode> = {
  hands: <rect x="10" y="110" width="180" height="60" rx="26" />,
  'nail-plate': <rect x="72" y="40" width="56" height="62" rx="18" />,
  'free-edge': <rect x="72" y="22" width="56" height="20" rx="8" />,
  cuticle: <path d="M70 102 Q100 116 130 102 L130 110 Q100 124 70 110 Z" />,
  'side-walls': <g><rect x="62" y="44" width="10" height="60" rx="5" /><rect x="128" y="44" width="10" height="60" rx="5" /></g>,
};

/** Nail map for the nails protocol. */
export function NailMap({ zones, title }: { zones: NailZone[]; title: string }) {
  return (
    <svg viewBox="0 0 200 180" role="img" aria-label={title} style={{ width: '100%', maxWidth: 200, height: 'auto', display: 'block', margin: '0 auto' }}>
      <path d="M58 180 V 50 Q 58 14 100 14 Q 142 14 142 50 V 180" fill={CREAM} stroke={GREEN} strokeWidth="1.4" />
      <rect x="72" y="22" width="56" height="80" rx="20" fill={PETAL} stroke={GREEN} strokeWidth="1.2" />
      <g fill={PINK} stroke={PINK} opacity="0.75">
        {zones.map((z) => <g key={z}>{NAIL_ZONES[z]}</g>)}
      </g>
    </svg>
  );
}

const ICONS: Record<StepIconId, React.ReactNode> = {
  cleanse: <><path d="M12 3c3 4 5 6.5 5 9a5 5 0 0 1-10 0c0-2.5 2-5 5-9z" /></>,
  tone: <><rect x="8" y="4" width="8" height="16" rx="2" /><path d="M8 9h8" /></>,
  exfoliate: <><circle cx="8" cy="9" r="1.2" /><circle cx="14" cy="7" r="1.2" /><circle cx="11" cy="13" r="1.2" /><circle cx="16" cy="14" r="1.2" /><circle cx="7" cy="16" r="1.2" /></>,
  steam: <><path d="M8 20c-2-3 2-5 0-8s2-5 0-8M13 20c-2-3 2-5 0-8s2-5 0-8M18 20c-2-3 2-5 0-8" /></>,
  extract: <><path d="M5 19 15 9M15 9l3-3M9 5l2 2M17 13l2 2" /></>,
  serum: <><path d="M10 3h4v4l2 3v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9l2-3z" /></>,
  mask: <><path d="M4 8c3-3 13-3 16 0 0 7-3 12-8 12S4 15 4 8z" /><path d="M8 11h2M14 11h2M10 16h4" /></>,
  massage: <><path d="M7 20v-8a2 2 0 0 1 4 0v-5a2 2 0 0 1 4 0v8l2-2a2 2 0 0 1 3 3l-5 6" /></>,
  device: <><rect x="9" y="2" width="6" height="12" rx="2" /><path d="M12 14v5M8 21h8" /></>,
  peel: <><path d="M5 5h14v14H5z" /><path d="M5 5l14 14" /></>,
  neutralize: <><circle cx="12" cy="12" r="8" /><path d="M8 12h8" /></>,
  moisturize: <><rect x="5" y="9" width="14" height="10" rx="3" /><path d="M8 9V6h8v3" /></>,
  spf: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>,
  file: <><path d="M6 20 18 4" strokeWidth="3" /></>,
  cuticle: <><path d="M6 14c0-5 3-9 6-9s6 4 6 9" /><path d="M6 14c2 2 10 2 12 0" /></>,
  polish: <><rect x="8" y="10" width="8" height="11" rx="2" /><path d="M10 10V4h4v6" /></>,
  check: <><path d="M5 12l5 5 9-10" /></>,
};

export function StepIcon({ id, size = 26 }: { id: StepIconId; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"
      style={{ fill: 'none', stroke: GREEN, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', flex: 'none' }}>
      {ICONS[id]}
    </svg>
  );
}
