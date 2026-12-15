"use client";

import { createContext, useContext, type ReactNode } from "react";

import { isoDateInTimeZone } from "@/features/mvp/format";

const WorkspaceTimeZoneContext = createContext<string | null>(null);

/**
 * Fuso da empresa para quem calcula "hoje" no navegador. O servidor compara datas no fuso do
 * workspace; usar o relógio do navegador sugeria, à noite e em outro fuso, um dia que o servidor
 * recusa como futuro.
 */
export function WorkspaceTimeZoneProvider({
  children,
  timeZone,
}: {
  children: ReactNode;
  timeZone: string | null;
}) {
  return (
    <WorkspaceTimeZoneContext.Provider value={timeZone}>
      {children}
    </WorkspaceTimeZoneContext.Provider>
  );
}

/** Fuso do workspace; fora do sistema (ou fuso inválido), o do navegador. */
export function useWorkspaceTimeZone() {
  const timeZone = useContext(WorkspaceTimeZoneContext);
  return timeZone && isValidTimeZone(timeZone)
    ? timeZone
    : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** "Hoje" (YYYY-MM-DD) no fuso da empresa. */
export function workspaceToday(timeZone: string) {
  return isoDateInTimeZone(timeZone);
}

function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
