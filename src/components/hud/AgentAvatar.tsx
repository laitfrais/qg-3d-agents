"use client";

import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { agentInitials } from "@/lib/display";
import type { AgentRecord } from "@/lib/types";

export function AgentAvatar({ agent, size = 28 }: { agent: AgentRecord; size?: number }) {
  const local = `/avatars/${agent.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}.png`;
  const remote = agent.avatarUrl && agent.avatarUrl !== local ? agent.avatarUrl : null;
  const [failedId, setFailedId] = useState<string | null>(null);
  const src = failedId === agent.id && remote ? remote : local;

  return (
    <Avatar style={{ width: size, height: size }}>
      <AvatarImage
        src={src}
        alt=""
        onLoadingStatusChange={(status) => {
          // Radix only mounts the <img> once loaded, so onError never fires.
          if (status === "error" && remote && src === local) setFailedId(agent.id);
        }}
      />
      <AvatarFallback>{agentInitials(agent.name)}</AvatarFallback>
    </Avatar>
  );
}
