"use client";

/* Compact list of the human team, grouped by project. */

import { ExternalLink, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useQgStore } from "@/lib/store";
import { TEAM_PROJECT_ACCENT, TEAM_PROJECT_LABEL, teamDisplayName, teamMemberKey, teamSkinSrc } from "@/lib/team";
import type { TeamMember, TeamProject } from "@/lib/types";

/** Head (8,8) with the hat layer (40,8) on top; a neutral square without a skin. */
function Face({ member }: { member: TeamMember }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const src = teamSkinSrc(member);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    let cancelled = false;
    context.fillStyle = "#a8a29e";
    context.fillRect(0, 0, 8, 8);
    if (!src) return;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      const s = image.width / 64;
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, 8, 8);
      context.drawImage(image, 8 * s, 8 * s, 8 * s, 8 * s, 0, 0, 8, 8);
      // Legacy 64x32 skins often have a solid block where the hat would be.
      if (image.height === image.width) context.drawImage(image, 40 * s, 8 * s, 8 * s, 8 * s, 0, 0, 8, 8);
    };
    image.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  return <canvas ref={canvas} width={8} height={8} aria-hidden className="h-8 w-8 shrink-0 rounded-sm [image-rendering:pixelated]" />;
}

/** The people, by project: the desktop panel and the phone sheet share it. */
export function TeamList({ onPick }: { onPick?: () => void }) {
  const members = useQgStore((state) => state.teamMembers);
  const selected = useQgStore((state) => state.selectedTeamMemberKey);

  const focus = (member: TeamMember) => {
    // First: closing the phone sheet also clears the selection.
    onPick?.();
    const { setCameraMode, setFocusZone, selectAgent, selectTeamMember } = useQgStore.getState();
    selectAgent(null);
    setCameraMode("openspace");
    setFocusZone(member.roomId);
    selectTeamMember(teamMemberKey(member));
  };

  return (
    <>
      {members.length === 0 ? <p className="px-1 pb-1 text-xs text-[#6b5b4b]">Personne à afficher pour le moment.</p> : null}
      {(Object.keys(TEAM_PROJECT_LABEL) as TeamProject[]).map((project) => {
        const group = members.filter((member) => member.project === project);
        if (group.length === 0) return null;
        return (
          <section key={project} className="mb-2 mobile:landscape:grid mobile:landscape:grid-cols-2 mobile:landscape:gap-x-2">
            <h3 className="col-span-full mb-1 border-b-2 px-1 text-[11px] font-semibold uppercase tracking-wide" style={{ borderColor: TEAM_PROJECT_ACCENT[project] }}>
              {TEAM_PROJECT_LABEL[project]}
            </h3>
            {group.map((member) => {
              const key = teamMemberKey(member);
              return (
                <div key={key} className={`flex items-center gap-1 rounded-xl pr-1 ${selected === key ? "bg-black/10" : "hover:bg-black/5"}`}>
                  <button className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1.5 text-left text-xs mobile:min-h-11" onClick={() => focus(member)}>
                    <Face member={member} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1">
                        <span className="truncate font-medium">{teamDisplayName(member)}</span>
                        {member.firstName ? <span className="truncate text-[11px] text-[#6b5b4b]">{member.handle}</span> : null}
                        <span className={`ml-auto shrink-0 rounded-full px-1.5 text-[10px] font-semibold text-white ${member.absent ? "bg-[#dc2626]" : "bg-[#16a34a]"}`}>
                          {member.absent ? "Absent" : "En poste"}
                        </span>
                      </span>
                      {member.role ? <span className="block truncate text-[11px] text-[#6b5b4b]">{member.role}</span> : null}
                      {member.currentWork ? <span className="block truncate text-[11px]">{member.currentWork}</span> : null}
                    </span>
                  </button>
                  {member.notionUrl ? (
                    <a
                      href={member.notionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Notion de ${member.handle}`}
                      title="Ouvrir dans Notion"
                      className="shrink-0 rounded-lg p-1.5 hover:bg-black/10 mobile:flex mobile:h-11 mobile:w-11 mobile:items-center mobile:justify-center"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              );
            })}
          </section>
        );
      })}
    </>
  );
}

export function TeamPanel({ onClose }: { onClose: () => void }) {
  return (
    <div
      data-label-avoid
      className="pointer-events-auto absolute right-3 top-16 z-30 max-h-[65vh] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-white/30 bg-[#f6f1e7]/95 px-2 pb-2 text-[#2a2118] shadow-sm backdrop-blur-md"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between bg-[#f6f1e7] px-1 pb-1 pt-2">
        <span className="text-sm font-medium">Équipe</span>
        <button aria-label="Fermer" className="rounded p-1 hover:bg-black/10" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <TeamList />
    </div>
  );
}
