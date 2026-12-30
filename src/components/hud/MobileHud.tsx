"use client";

import type { ReactNode } from "react";
import { Building2, Ellipsis, Footprints, LayoutGrid, Monitor, Users, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CameraMode } from "@/lib/store";

/** Phone bottom sheet for the HUD's own panels, standing on the navigation bar. */
export function MobileSheet({
  title,
  onClose,
  dark = false,
  children,
}: {
  title: string;
  onClose: () => void;
  dark?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <div aria-hidden className="pointer-events-auto fixed inset-x-0 bottom-[var(--qg-nav)] top-[var(--qg-top)] z-40 bg-black/25" onClick={onClose} />
      <section
        aria-label={title}
        data-label-avoid
        className={`pointer-events-auto fixed inset-x-0 bottom-[var(--qg-nav)] z-40 flex max-h-[var(--qg-sheet-h)] flex-col rounded-t-3xl border border-b-0 shadow-2xl ${
          dark ? "border-white/10 bg-[#0d1424] text-[#e8eef8]" : "border-white/50 bg-[#f6f1e7] text-[#2a2118]"
        }`}
      >
        <span aria-hidden className={`mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full ${dark ? "bg-white/30" : "bg-black/20"}`} />
        <header className="flex items-center justify-between gap-2 py-1 pl-4 pr-2">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Fermer"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${dark ? "bg-white/10" : "bg-black/8"}`}
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-5">{children}</div>
      </section>
    </>
  );
}

const pill =
  "flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border shadow-sm backdrop-blur-md";
const cream = "border-white/40 bg-[#f6f1e7]/92 text-[#2a2118]";

export function MobileTopBar({
  status,
  online,
  inboxCount,
  inboxActive,
  decideCount,
  menuOpen,
  onInbox,
  onDecide,
  onMenu,
}: {
  status: string;
  online: boolean;
  inboxCount: number;
  inboxActive: boolean;
  decideCount: number;
  menuOpen: boolean;
  onInbox: () => void;
  onDecide: () => void;
  onMenu: () => void;
}) {
  return (
    <header className="pointer-events-auto absolute inset-x-0 top-0 z-30 flex items-center gap-1 kb:hidden pl-[max(8px,env(safe-area-inset-left))] pr-[max(8px,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top,0px)+8px)]">
      <div className={`${pill} ${cream} mr-auto shrink-0 px-2.5 max-[389px]:gap-1 max-[389px]:px-2`} title={status}>
        <span className="text-sm font-semibold">QG 3D</span>
        <span role="img" aria-label={status} className={`h-2 w-2 rounded-full ${online ? "bg-[#16a34a]" : "bg-[#d97706]"}`} />
        <span className="text-[11px] max-[429px]:hidden">{status}</span>
      </div>
      <button
        type="button"
        aria-pressed={inboxActive}
        className={`${pill} min-w-0 px-3 max-[389px]:px-2 ${inboxCount > 0 ? "border-[#b45309] bg-[#fde68a] font-semibold text-[#5c2d0c]" : cream}`}
        onClick={onInbox}
      >
        <span className="text-[13px]">Attendent · {inboxCount}</span>
      </button>
      <button type="button" className={`${pill} ${cream} min-w-0 px-3 max-[389px]:px-2`} onClick={onDecide}>
        <span className="text-[13px]">À décider · {decideCount}</span>
      </button>
      <button type="button" aria-label="Menu" aria-expanded={menuOpen} className={`${pill} ${cream} w-11 shrink-0`} onClick={onMenu}>
        <Ellipsis className="h-5 w-5" />
      </button>
    </header>
  );
}

const NAV: Array<{ id: CameraMode; label: string; icon: LucideIcon }> = [
  { id: "desk", label: "Bureau", icon: Monitor },
  { id: "openspace", label: "Open-space", icon: LayoutGrid },
  { id: "fpv", label: "Balade", icon: Footprints },
  { id: "command", label: "Centre", icon: Building2 },
];

export function MobileNav({
  mode,
  teamOpen,
  teamAlert,
  onMode,
  onTeam,
}: {
  mode: CameraMode;
  teamOpen: boolean;
  /** Someone in the Recube team is away. */
  teamAlert: boolean;
  onMode: (mode: CameraMode) => void;
  onTeam: () => void;
}) {
  const item = (active: boolean) =>
    `flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl ${active ? "bg-[#2a2118] text-[#f6f1e7]" : ""}`;
  return (
    <nav
      aria-label="Navigation"
      data-label-avoid
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex h-[var(--qg-nav)] items-start gap-1 border-t border-black/10 bg-[#f6f1e7] pl-[max(6px,env(safe-area-inset-left))] pr-[max(6px,env(safe-area-inset-right))] pt-1 text-[#2a2118] kb:hidden"
    >
      {NAV.map(({ id, label, icon: Icon }) => {
        const active = !teamOpen && mode === id;
        return (
          <button key={id} type="button" aria-current={active ? "page" : undefined} className={item(active)} onClick={() => onMode(id)}>
            <Icon className="h-5 w-5" aria-hidden />
            <span className="text-[11px] font-medium">{label}</span>
          </button>
        );
      })}
      <button type="button" aria-label={teamAlert ? "Équipe, au moins une absence" : undefined} aria-pressed={teamOpen} className={`relative ${item(teamOpen)}`} onClick={onTeam}>
        {teamAlert ? <span aria-hidden className="absolute right-[calc(50%-16px)] top-1.5 h-2.5 w-2.5 rounded-full bg-[#dc2626]" /> : null}
        <Users className="h-5 w-5" aria-hidden />
        <span className="text-[11px] font-medium">Équipe</span>
      </button>
    </nav>
  );
}

export function MenuItem({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-12 items-center gap-2 rounded-xl border border-black/10 bg-[#fbf8f1] px-3 text-left" onClick={onClick}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="text-sm">{label}</span>
    </button>
  );
}
