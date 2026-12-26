import { useI18n } from "../../lib/i18n";
// Tek kanonik Dr. Pengino Po Photon: gerçek peluşun vektör çizimi (koordinatlar fotoğraftan).
import { useId } from "react";

function Plush({ uid }: { uid: string }) {
  const url = (n: string) => `url(#${uid}${n})`;
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}blue`} cx="0.4" cy="0.25" r="0.85">
          <stop offset="0" stopColor="#b3d5ee" />
          <stop offset="0.55" stopColor="#8fbede" />
          <stop offset="1" stopColor="#74a3c7" />
        </radialGradient>
        <radialGradient id={`${uid}cream`} cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#fdfcf9" />
          <stop offset="0.65" stopColor="#f6f4ef" />
          <stop offset="1" stopColor="#e2ded3" />
        </radialGradient>
        <radialGradient id={`${uid}gold`} cx="0.45" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#f3cd72" />
          <stop offset="0.6" stopColor="#e9b952" />
          <stop offset="1" stopColor="#cf9736" />
        </radialGradient>
      </defs>
      {/* yüzgeç kanatlar */}
      <path fill={url("blue")} d="M98 165C76 170 46 198 39 222C35 237 48 240 66 231C80 236 92 220 100 195Z" />
      <path fill={url("blue")} d="M262 165C286 174 318 208 322 234C324 250 307 250 291 238C276 240 266 222 260 195Z" />
      <path fill="#eeebe2" d="M46 232C58 232 72 222 84 205C86 222 76 236 62 236Z" opacity="0.8" />
      <path fill="#eeebe2" d="M315 244C300 242 288 228 276 208C272 228 288 244 303 246Z" opacity="0.8" />
      {/* mavi başlık + gövde */}
      <path fill={url("blue")} d="M181 41C136 41 112 82 118 130C94 154 67 198 68 250C70 301 116 319 181 319C250 319 292 299 292 249C292 196 266 153 243 130C250 80 227 41 181 41Z" />
      {/* krem yanaklar + göbek; ortada gaganın üstüne inen mavi V */}
      <path fill={url("cream")} d="M181 89C173 73 163 63 148 63C128 64 117 84 119 108C120 122 122 130 119 138C96 162 74 204 76 251C79 299 120 314 181 314C246 314 285 295 284 249C283 201 264 164 241 137C239 128 243 118 242 107C241 80 229 62 212 63C198 64 187 74 181 89Z" />
      {/* boyun dikişi */}
      <path fill="none" stroke="#d3cec0" strokeWidth="2" strokeLinecap="round" d="M122 137C142 150 164 154 181 154C200 154 220 149 239 136" />
      <path fill="none" stroke="#e4e0d5" strokeWidth="1.5" d="M181 156V240" opacity="0.6" />
      {/* kapalı gülen gözler */}
      <g fill="none" stroke="#1f2b4a" strokeWidth="4" strokeLinecap="round">
        <path d="M136 93Q146 80 156 91" />
        <path d="M204 90Q214 79 224 92" />
      </g>
      <g fill="#f3b7ae" opacity="0.28">
        <ellipse cx="134" cy="112" rx="11" ry="6" />
        <ellipse cx="228" cy="111" rx="11" ry="6" />
      </g>
      {/* tombul gaga */}
      <path fill="#cf9736" d="M160 103C166 121 196 122 202 103Z" />
      <path fill={url("gold")} d="M151 99C156 92 167 83 181 83C195 83 205 91 212 97C217 102 209 107 199 106C191 105 188 113 181 113C174 113 171 105 163 106C153 107 147 104 151 99Z" />
      {/* ayaklar */}
      <ellipse cx="135" cy="317" rx="32" ry="15" fill={url("gold")} transform="rotate(-6 135 317)" />
      <ellipse cx="233" cy="321" rx="35" ry="16" fill={url("gold")} transform="rotate(5 233 321)" />
    </g>
  );
}

const useUid = () => `p${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

function Book({ x, w, top, color, title, tilt = 0 }: { x: number; w: number; top: number; color: string; title?: string; tilt?: number }) {
  return (
    <g transform={`rotate(${tilt} ${x + w / 2} 334)`}>
      <rect x={x} y={top} width={w} height={334 - top} rx="2" fill={color} stroke="#00000030" />
      <rect x={x} y={top + 12} width={w} height="3" fill="#ffffff55" />
      {title && (
        <text transform={`translate(${x + w / 2 + 3.5} ${top + 24}) rotate(90)`} fontSize="10" fontWeight="700" fill="#f4f7ff" direction="ltr" className="book-title">
          {title}
        </text>
      )}
    </g>
  );
}

interface Props {
  className?: string;
  /** Konuşurken zıplar. */
  talking?: boolean;
  sparkle?: boolean;
}

export function DrPhotonPortrait({ className = "", talking = false, sparkle = true }: Props) {
  const { t } = useI18n();
  const uid = useUid();
  return (
    <svg viewBox="0 0 362 364" role="img" aria-label={t("avatar.alt")} className={className} preserveAspectRatio="xMidYMax meet">
      <rect width="362" height="364" fill="#e8e6e1" />
      <rect y="0" width="362" height="26" fill="#d6d3cc" />
      <rect y="26" width="362" height="12" fill="#00000010" />
      <Book x={0} w={12} top={112} color="#1d4f91" />
      <Book x={14} w={21} top={96} color="#173a6b" title={t("avatar.quantum2")} tilt={-8} />
      <Book x={38} w={23} top={90} color="#22487d" title={t("avatar.quantum1")} tilt={-8} />
      <Book x={281} w={27} top={52} color="#efece4" />
      <Book x={309} w={14} top={46} color="#d9772f" />
      <Book x={324} w={17} top={42} color="#dd9d2a" title={t("avatar.logic")} />
      <Book x={342} w={19} top={44} color="#e3a62f" title={t("avatar.sets")} />
      <rect y="334" width="362" height="30" fill="#f4f3ef" />
      <rect y="334" width="362" height="3" fill="#ffffff" />
      <ellipse cx="184" cy="335" rx="128" ry="7" fill="#000" opacity="0.12" />
      <g className="photon-breathe">
        <g className={talking ? "photon-hop" : undefined}>
          <Plush uid={uid} />
        </g>
      </g>
      {sparkle && (
        <g className="photon-spark" fill="#ffd94a" stroke="#fff" strokeWidth="0.8">
          {[
            [92, 62],
            [262, 50],
            [308, 190],
            [52, 160],
          ].map(([x, y], i) => (
            <path key={i} style={{ animationDelay: `${i * 0.7}s` }} d={`M${x} ${y - 9}L${x + 2.5} ${y - 2.5}L${x + 9} ${y}L${x + 2.5} ${y + 2.5}L${x} ${y + 9}L${x - 2.5} ${y + 2.5}L${x - 9} ${y}L${x - 2.5} ${y - 2.5}Z`} />
          ))}
        </g>
      )}
    </svg>
  );
}

/** Aynı çizimin çıkartma hali. */
export function DrPhotonChibi({ className = "", talking = false }: Props) {
  const uid = useUid();
  return (
    <svg viewBox="30 32 302 312" aria-hidden className={`photon-sticker ${talking ? "photon-hop" : ""} ${className}`}>
      <Plush uid={uid} />
    </svg>
  );
}
