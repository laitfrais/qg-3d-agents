"use client";

import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { agentInitials } from "@/lib/display";
import type { AgentRecord } from "@/lib/types";

export function AgentAvatar({ agent, size = 28 }: { agent: AgentRecord; size?: number }) {
  const local = `/avatars/${agent.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}.png`;
  const preferred = agent.avatarUrl || local;
  const [failedId, setFailedId] = useState<string | null>(null);
  const src = failedId === agent.id ? local : preferred;

  return (
    <Avatar style={{ width: size, height: size }}>
      <AvatarImage
        src={src}
        alt=""
        onError={() => {
          if (src !== local) setFailedId(agent.id);
        }}
      />
      <AvatarFallback>{agentInitials(agent.name)}</AvatarFallback>
    </Avatar>
  );
}
