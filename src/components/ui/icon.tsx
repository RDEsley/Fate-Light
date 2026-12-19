import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "accessibility"
  | "alert"
  | "alert-circle"
  | "archive"
  | "arrow-down"
  | "arrow-left"
  | "arrow-up"
  | "bell"
  | "briefcase"
  | "building"
  | "calendar"
  | "check"
  | "check-circle"
  | "chevron-down"
  | "chevron-right"
  | "chevron-up"
  | "copy"
  | "dashboard"
  | "download"
  | "edit"
  | "eye"
  | "eye-off"
  | "file"
  | "filter"
  | "globe"
  | "help"
  | "history"
  | "info"
  | "link"
  | "logout"
  | "image"
  | "mail"
  | "message"
  | "maximize"
  | "menu"
  | "merge"
  | "minimize"
  | "palette"
  | "pause"
  | "paperclip"
  | "phone"
  | "play"
  | "plus"
  | "receipt"
  | "refresh"
  | "search"
  | "send"
  | "settings"
  | "shield"
  | "sparkles"
  | "stop"
  | "swap"
  | "table"
  | "tag"
  | "thumbs-down"
  | "thumbs-up"
  | "user"
  | "users"
  | "upload"
  | "trash"
  | "trend-down"
  | "trend-up"
  | "wallet"
  | "x";

type IconProps = SVGProps<SVGSVGElement> & { name: IconName };

export function Icon({ className = "size-5", name, ...properties }: IconProps) {
  const paths: Record<IconName, ReactNode> = {
    accessibility: (
      <>
        {/* Figura de braços abertos (acesso universal), sem o círculo: o botão já é a moldura. */}
        <circle cx="12" cy="4.5" fill="currentColor" r="2" stroke="none" />
        <path d="M4.5 8.5c2.5.9 5 1.3 7.5 1.3s5-.4 7.5-1.3M12 9.8v4.7m0 0L9 21m3-6.5L15 21" />
      </>
    ),
    alert: (
      <path d="M12 9v4m0 4h.01M10.3 3.7 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z" />
    ),
    "alert-circle": <path d="M12 8v4m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />,
    archive: <path d="M3 7h18v3H3V7Zm2 3v10h14V10M9.5 14h5" />,
    "trend-down": <path d="m7 7 10 10m0-8v8H9" />,
    "trend-up": <path d="M7 17 17 7M9 7h8v8" />,
    "arrow-down": <path d="m6 9 6 6 6-6" />,
    "arrow-left": <path d="M19 12H5m0 0 6 6m-6-6 6-6" />,
    "arrow-up": <path d="m18 15-6-6-6 6" />,
    bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" />,
    briefcase: <path d="M9 6V4h6v2m-11 0h16v14H4V6Zm0 5h16M9 11v2h6v-2" />,
    building: (
      <path d="M4 21h16M6 21V5l6-2 6 2v16M9 9h.01M15 9h.01M9 13h.01M15 13h.01M10 21v-4h4v4" />
    ),
    calendar: <path d="M6 2v3m12-3v3M3 9h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z" />,
    check: <path d="m5 12 4 4L19 6" />,
    "check-circle": <path d="m8 12.5 3 3 5-6M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />,
    "chevron-down": <path d="m7 10 5 5 5-5" />,
    "chevron-right": <path d="m10 7 5 5-5 5" />,
    "chevron-up": <path d="m7 14 5-5 5 5" />,
    copy: <path d="M9 9h11v11H9V9Zm-5 6V4h11" />,
    dashboard: <path d="M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z" />,
    download: <path d="M12 4v12m0 0 5-5m-5 5-5-5M5 20h14" />,
    edit: <path d="M12 20h8M4 20h3l10-10a2.1 2.1 0 0 0-3-3L4 17v3Z" />,
    eye: (
      <>
        <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    "eye-off": (
      <>
        <path d="m3 3 18 18M10.6 6.2A10 10 0 0 1 12 6c6 0 9.5 6 9.5 6a15 15 0 0 1-2.2 2.8M6.3 6.3C3.9 8 2.5 12 2.5 12s3.5 6 9.5 6c1.5 0 2.8-.4 4-1" />
        <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      </>
    ),
    table: <path d="M4 5h16v14H4V5Zm0 5h16M4 14.5h16M10 5v14" />,
    file: <path d="M6 2h8l4 4v16H6V2Zm8 0v5h5M9 12h6m-6 4h6" />,
    filter: <path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" />,
    globe: (
      <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0 0c2.2-2.2 3.3-5.5 3.3-10S14.2 4.2 12 2m0 20c-2.2-2.2-3.3-5.5-3.3-10S9.8 4.2 12 2M2 12h20" />
    ),
    help: (
      <path d="M9.3 9.3a2.8 2.8 0 1 1 3.7 2.6c-.7.3-1 .9-1 1.6v.5m0 3h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />
    ),
    history: <path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-2v6l4 2" />,
    info: <path d="M12 11v6m0-10h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z" />,
    link: (
      <path d="M10 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1.4 1.4m-.4 4.6a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.4-1.4" />
    ),
    logout: <path d="M10 17l5-5-5-5m5 5H3m10-9h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />,
    image: <path d="M4 5h16v14H4V5Zm0 11 4.5-4.5 3.5 3.5 2.5-2.5L20 16M15.5 9.5h.01" />,
    // Balão de conversa com linhas de texto: mensagem só com texto.
    message: <path d="M4 5h16v11H9l-5 4V5Zm4 4.5h8M8 12.5h5" />,
    mail: (
      <path d="M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm0 0 8 7 8-7" />
    ),
    maximize: <path d="M9 3H3v6m12-6h6v6M9 21H3v-6m18 0v6h-6" />,
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    merge: <path d="M4 6h5l4 6-4 6H4m9-6h7m0 0-3-3m3 3-3 3" />,
    minimize: <path d="M9 9H3V3m18 0v6h-6M9 15H3v6m18 0v-6h-6" />,
    palette: (
      <path d="M12 2a10 10 0 1 0 0 20c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.5-.7-.5-1.2 0-.9.8-1.6 1.7-1.6h2A5.6 5.6 0 0 0 22 10.9C22 6 17.5 2 12 2ZM13.5 6.5h.01M17.5 10.5h.01M8.5 7.5h.01M6.5 12.5h.01" />
    ),
    pause: <path d="M9 5v14M15 5v14" />,
    paperclip: (
      <path d="m20.5 11.5-8.7 8.7a5.3 5.3 0 0 1-7.5-7.5l9.1-9.1a3.6 3.6 0 0 1 5.1 5.1l-9.1 9.1a1.9 1.9 0 0 1-2.7-2.7l8.4-8.4" />
    ),
    phone: (
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.5-1.2a2 2 0 0 1 2.1-.4c.8.3 1.7.6 2.6.7A2 2 0 0 1 22 16.9Z" />
    ),
    play: <path d="M7 4.5v15l12-7.5-12-7.5Z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3" />,
    refresh: (
      <path d="M20 6v5h-5M4 18v-5h5m9.6-3A8 8 0 0 0 5.3 6.7L4 11m16 2-1.3 4.3A8 8 0 0 1 5.4 14" />
    ),
    search: <path d="m21 21-4.4-4.4m2.4-5.1a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z" />,
    send: <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />,
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.98 1.01 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
      </>
    ),
    sparkles: (
      <path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1-4.1-1.4 4.1-1.4L12 3Zm6 10 .8 2.2L21 16l-2.2.8L18 19l-.8-2.2L15 16l2.2-.8L18 13ZM5 15l.7 2.3L8 18l-2.3.7L5 21l-.7-2.3L2 18l2.3-.7L5 15Z" />
    ),
    stop: <path d="M8 8h8v8H8Z" />,
    swap: <path d="M4 8h14m0 0-4-4m4 4-4 4M20 16H6m0 0 4-4m-4 4 4 4" />,
    "thumbs-down": (
      <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.7a2 2 0 0 0-2 1.7l-1.4 9a2 2 0 0 0 2 2.3H10ZM17 2h2.7A2.3 2.3 0 0 1 22 4v7a2.3 2.3 0 0 1-2.3 2H17" />
    ),
    "thumbs-up": (
      <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.3a2 2 0 0 0 2-1.7l1.4-9a2 2 0 0 0-2-2.3H14ZM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
    ),
    shield: (
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6L12 3Zm-3 9 2 2 4-4" />
    ),
    tag: (
      <path d="M3 12.6V4h8.6l9 9a1.4 1.4 0 0 1 0 2l-6.6 6.6a1.4 1.4 0 0 1-2 0l-9-9ZM7.5 8.5h.01" />
    ),
    user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 9a7 7 0 0 0-14 0" />,
    users: (
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm11 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
    ),
    upload: <path d="M12 16V4m0 0L7 9m5-5 5 5M5 14v6h14v-6" />,
    trash: <path d="M4 7h16m-10 4v6m4-6v6M9 7l1-3h4l1 3m3 0-1 14H7L6 7" />,
    wallet: <path d="M3 6h16a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2V6Zm0 0 13-3v3m1 6h4m-4 0h.01" />,
    x: <path d="m6 6 12 12M18 6 6 18" />,
  };

  return (
    <svg
      aria-hidden="true"
      className={className}
      data-icon={name}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
      shapeRendering="geometricPrecision"
      {...properties}
    >
      {paths[name]}
    </svg>
  );
}
