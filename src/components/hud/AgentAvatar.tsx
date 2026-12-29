"use client";

import { useState } from "react";
import { agentInitials } from "@/lib/display";
import type { AgentRecord } from "@/lib/types";

export function AgentAvatar({ agent, size = 28 }: { agent: AgentRecord; size?: number }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(agent.avatarUrl) && !failed;

  if (showImage && agent.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={agent.avatarUrl}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#1d3358] text-[10px] font-semibold text-[#e8eef8]"
      style={{ width: size, height: size }}
    >
      {agentInitials(agent.name)}
    </span>
  );
}
