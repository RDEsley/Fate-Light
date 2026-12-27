import Link from "next/link";
import { useId } from "react";

/**
 * Símbolo da marca em vetor, traçado sobre o logo original: três folhas de duas faces e a estrela
 * de oito pontas, sem o nome, que não é legível em tamanho pequeno. O mesmo desenho está em
 * `public/favicons/symbol.svg`, base dos favicons; os dois mudam juntos.
 */
export function BrandGlyph({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg aria-hidden="true" className={className} focusable="false" viewBox="84 35 344 344">
      <defs>
        <linearGradient
          id={`${id}-left-front`}
          gradientUnits="userSpaceOnUse"
          x1="135"
          x2="250"
          y1="225"
          y2="350"
        >
          <stop offset="0" stopColor="#4fa58a" />
          <stop offset="0.35" stopColor="#45977f" />
          <stop offset="0.68" stopColor="#0b6a74" />
          <stop offset="1" stopColor="#02424f" />
        </linearGradient>
        <linearGradient
          id={`${id}-left-back`}
          gradientUnits="userSpaceOnUse"
          x1="145"
          x2="256"
          y1="208"
          y2="350"
        >
          <stop offset="0" stopColor="#9ccb97" />
          <stop offset="0.45" stopColor="#58aaa4" />
          <stop offset="0.8" stopColor="#0b7290" />
          <stop offset="1" stopColor="#045a82" />
        </linearGradient>
        <linearGradient
          id={`${id}-middle-front`}
          gradientUnits="userSpaceOnUse"
          x1="284"
          x2="250"
          y1="160"
          y2="285"
        >
          <stop offset="0" stopColor="#5cb5a3" />
          <stop offset="0.4" stopColor="#4d9f86" />
          <stop offset="0.72" stopColor="#05696f" />
          <stop offset="1" stopColor="#034a58" />
        </linearGradient>
        <linearGradient
          id={`${id}-middle-back`}
          gradientUnits="userSpaceOnUse"
          x1="296"
          x2="260"
          y1="175"
          y2="312"
        >
          <stop offset="0" stopColor="#74c2ae" />
          <stop offset="0.5" stopColor="#53aaa9" />
          <stop offset="1" stopColor="#066083" />
        </linearGradient>
        <linearGradient
          id={`${id}-right-back`}
          gradientUnits="userSpaceOnUse"
          x1="372"
          x2="262"
          y1="235"
          y2="350"
        >
          <stop offset="0" stopColor="#3399bd" />
          <stop offset="0.45" stopColor="#428fae" />
          <stop offset="1" stopColor="#065088" />
        </linearGradient>
        <linearGradient
          id={`${id}-right-front`}
          gradientUnits="userSpaceOnUse"
          x1="385"
          x2="265"
          y1="235"
          y2="360"
        >
          <stop offset="0" stopColor="#2c7eac" />
          <stop offset="0.3" stopColor="#2167a0" />
          <stop offset="0.6" stopColor="#2f7ba3" />
          <stop offset="1" stopColor="#034585" />
        </linearGradient>
        <radialGradient id={`${id}-star`} cx="256" cy="115.5" gradientUnits="userSpaceOnUse" r="68">
          <stop offset="0" stopColor="#fffdf0" />
          <stop offset="0.22" stopColor="#ffeaa3" />
          <stop offset="0.5" stopColor="#f0b344" />
          <stop offset="1" stopColor="#c27a0a" />
        </radialGradient>
      </defs>
      <path
        d="M121 213.5C121 209 125 207 131 207.5C146 211 159 222 170 237C181 252 186 266 199 279C211 291 224 298 236 314C247 330 252 347 256 372C250 354 236 340 219 334C205 329 192 327 179 317.5C155 300 147 272 141 248C137 233 131 225 125 219.5C122 216.5 121 215.5 121 213.5Z"
        fill={`url(#${id}-left-front)`}
      />
      <path
        d="M131 207C160 207 190 219 212 240C240 268 255 312 256 362C252 342 244 319 230 301C217 286 204 281 193 265C182 248 175 232 160 221.5C151 215 142 210 131 207Z"
        fill={`url(#${id}-left-back)`}
      />
      <path
        d="M278 160C278 156 281 155 284.5 156.5C293 165 297 182 294.5 196C291 214 282 226 271 237C259 249 252 263 251.5 289C246 275 243 262 243 250C244 230 252 217 264 205C278 191 281 178 278.5 166Z"
        fill={`url(#${id}-middle-front)`}
      />
      <path
        d="M284.5 156.5C300 169 311 193 311 216C310 240 298 255 284 268C270 280 261 298 258.5 320C255 308 255 290 255.5 276C257 255 266 243 277 232C292 216 299 200 296.5 182C295 172 291 163 284.5 156.5Z"
        fill={`url(#${id}-middle-back)`}
      />
      <path
        d="M257.5 372C257 345 261 318 276 295C295 268 325 252 345 243C357 237 370 232 384 232C370 237 358 247 347 260C335 275 329 287 316 298C300 312 285 320 274 333C265 345 260 356 257.5 372Z"
        fill={`url(#${id}-right-back)`}
      />
      <path
        d="M384 232C389 232 391.5 235 391 239C390 243 383 249 377 259C370 273 369 287 357 304C343 325 320 336 300 340C283 344 268 352 257.5 372C262 356 270 345 280 335C292 323 307 315 320 302C333 288 339 276 350 263C360 250 371 237 384 232Z"
        fill={`url(#${id}-right-front)`}
      />
      <path
        d="M252.5 45.5Q253 42 256 42Q259 42 259.5 45.5L264.6 96.5Q265 99.5 267.5 98L285.5 84.7Q288.5 83.5 289 86Q289 87.3 288 88.5L274.8 105Q273.5 107.3 276.5 107.8L318 112Q321.5 112.5 321.5 115.5Q321.5 118.5 318 119L276.5 123.2Q273.5 123.7 274.8 126L288 143.5Q290 146.5 288 148.3Q286.5 149 285 147.8L267.5 134.5Q265 132.5 264.6 135.5L259.5 180.5Q259 184 256 184Q253 184 252.5 180.5L247.4 135.5Q247 132.5 244.5 134.5L227 147.8Q225.5 149 224 148.3Q222 146.5 224 143.5L237.2 126Q238.5 123.7 235.5 123.2L194 119Q190.5 118.5 190.5 115.5Q190.5 112.5 194 112L235.5 107.8Q238.5 107.3 237.2 105L224 88.5Q223 87.3 223 86Q223.5 83.5 226.5 84.7L244.5 98Q247 99.5 247.4 96.5Z"
        fill={`url(#${id}-star)`}
      />
      <path
        d="M256 88C256.8 109 262 114.7 283 115.5C262 116.3 256.8 122 256 143C255.2 122 250 116.3 229 115.5C250 114.7 255.2 109 256 88Z"
        fill="#ffffff"
      />
    </svg>
  );
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    // Versão completa: o nome vem do texto visível (a regra de acessibilidade exige que o rótulo
    // contenha o que se vê). Só a versão compacta, sem texto, precisa de aria-label.
    <Link
      aria-label={compact ? "Fate Light — ir para a visão geral" : undefined}
      className="brand-mark"
      href="/dashboard"
    >
      <span className="brand-mark__image">
        <BrandGlyph className="brand-mark__glyph" />
      </span>
      {!compact ? (
        <span className="brand-mark__copy">
          <strong>Fate Light</strong>
          <small>Clareza financeira. Caminho certo.</small>
        </span>
      ) : null}
    </Link>
  );
}
