/** Desenho do "tudo em dia": uma prancheta marcada, ao sol. Decorativo; o texto ao lado diz tudo. */
export function AllClearArt() {
  return (
    <svg aria-hidden="true" className="all-clear-art" focusable="false" viewBox="0 0 240 140">
      <ellipse cx="120" cy="124" fill="#ddf5ef" rx="96" ry="12" />
      <g stroke="#a86a00" strokeLinecap="round" strokeWidth="3">
        <circle cx="190" cy="34" fill="#ffd97a" r="15" />
        <path d="M190 8v5M190 55v5M164 34h5M211 34h5M172 16l3 4M205 49l3 3M208 16l-3 4M175 49l-3 3" />
      </g>
      <g stroke="#24313a" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3">
        <rect fill="#ffffff" height="96" rx="12" width="76" x="82" y="24" />
        <rect fill="#8fd8c8" height="15" rx="6" width="36" x="102" y="16" />
        <circle cx="105" cy="60" fill="#24313a" r="2.5" stroke="none" />
        <circle cx="135" cy="60" fill="#24313a" r="2.5" stroke="none" />
        <path d="M110 70q10 9 20 0" fill="none" />
        <circle cx="120" cy="98" fill="#087f73" r="14" />
        <path d="m113 98 5 5 9-10" fill="none" stroke="#ffffff" strokeWidth="4" />
        <path d="M54 119c-2-18 4-28 14-33 4 15-1 27-14 33Z" fill="#8fd8c8" />
        <path d="M54 119c-12-6-18-15-17-27 12 4 19 13 17 27Z" fill="#c9ece3" />
      </g>
      <path
        d="m52 36 3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM178 80l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"
        fill="#a99bea"
      />
    </svg>
  );
}
