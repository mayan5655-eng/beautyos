// app/protocols/FaceMap.tsx
//
// A line drawing for the protocol 3.1 preview on the sale page. Everything drawn is written in 3.1 itself (a free sample):
// "עיסוי פנים: מהמרכז החוצה ומלמטה למעלה, ובסוף ליטופים קלים לכיוון בלוטות הלימפה שליד האוזן ובצוואר" and
// "מסכה: בלי האזור שסביב העיניים והשפתיים". No words inside the SVG, so it reads the same in he/ar/en; the legend is HTML.
export const FACE_GOLD = '#B08A4E';
export const FACE_ROSE = '#C0705F';

export default function FaceMap() {
  const ink = '#1F3A2F';
  const arrow = (d: string, key: string) => <path key={key} d={d} fill="none" stroke={FACE_GOLD} strokeWidth={2.6} strokeLinecap="round" markerEnd="url(#fm-head)" />;
  return (
    <svg viewBox="0 0 240 280" role="img" aria-hidden="true" style={{ width: '100%', maxWidth: 260, display: 'block', margin: '0 auto' }}>
      <defs>
        <marker id="fm-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={FACE_GOLD} />
        </marker>
      </defs>
      {/* neck and face */}
      <path d="M98 238 L98 270 M142 238 L142 270" stroke={ink} strokeWidth={1.6} fill="none" />
      <path d="M120 22 C 70 22 52 62 54 112 C 56 170 82 236 120 244 C 158 236 184 170 186 112 C 188 62 170 22 120 22 Z" fill="#FBF6EE" stroke={ink} strokeWidth={1.8} />
      {/* ears */}
      <path d="M54 110 C 40 104 40 140 56 142" fill="none" stroke={ink} strokeWidth={1.6} />
      <path d="M186 110 C 200 104 200 140 184 142" fill="none" stroke={ink} strokeWidth={1.6} />
      {/* no-mask zones: around the eyes and the lips */}
      <ellipse cx="92" cy="114" rx="22" ry="13" fill={FACE_ROSE} fillOpacity={0.12} stroke={FACE_ROSE} strokeWidth={1.4} strokeDasharray="4 3" />
      <ellipse cx="148" cy="114" rx="22" ry="13" fill={FACE_ROSE} fillOpacity={0.12} stroke={FACE_ROSE} strokeWidth={1.4} strokeDasharray="4 3" />
      <ellipse cx="120" cy="192" rx="28" ry="14" fill={FACE_ROSE} fillOpacity={0.12} stroke={FACE_ROSE} strokeWidth={1.4} strokeDasharray="4 3" />
      {/* closed eyes, brows, nose, lips */}
      <path d="M80 114 Q92 121 104 114 M136 114 Q148 121 160 114" stroke={ink} strokeWidth={1.6} fill="none" />
      <path d="M78 98 Q92 92 106 97 M134 97 Q148 92 162 98" stroke={ink} strokeWidth={1.4} fill="none" />
      <path d="M120 120 L114 156 Q120 161 126 156" stroke={ink} strokeWidth={1.4} fill="none" />
      <path d="M104 191 Q120 184 136 191 Q120 201 104 191 Z" stroke={ink} strokeWidth={1.4} fill="none" />
      {/* massage: from the centre outwards and from the bottom up */}
      {arrow('M112 74 C 98 68 84 68 72 76', 'f1')}
      {arrow('M128 74 C 142 68 156 68 168 76', 'f2')}
      {arrow('M110 146 C 96 140 82 136 70 128', 'c1')}
      {arrow('M130 146 C 144 140 158 136 170 128', 'c2')}
      {arrow('M112 218 C 98 214 84 204 76 190', 'j1')}
      {arrow('M128 218 C 142 214 156 204 164 190', 'j2')}
      {/* finish: light strokes towards the ears and down the neck */}
      {arrow('M56 150 C 66 176 80 206 92 252', 'n1')}
      {arrow('M184 150 C 174 176 160 206 148 252', 'n2')}
    </svg>
  );
}
