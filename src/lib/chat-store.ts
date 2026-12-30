"use client";

import { create } from "zustand";
import { ATTACHMENT_PLACEHOLDER, cleanMime, composeBody, type ThreadAttachment, type ThreadMessage } from "./chat";
import { GROK_BOT_ID } from "./ids";
import { SUPABASE_PUBLIC } from "./supabase-public";
import { useQgStore } from "./store";

export type PendingFile = {
  key: string;
  file: File;
  /** Object URL pour l'aperçu. */
  url: string;
  mime: string;
  durationMs: number | null;
  transcript: string | null;
  /** Identifiant serveur une fois envoyé : un nouvel essai ne renvoie pas le fichier. */
  uploadedId?: string;
};

export type Outgoing = {
  id: string;
  text: string;
  files: PendingFile[];
  createdAt: string;
  progress: number;
  error: string | null;
};

type ChatState = {
  /** Incrémenté par le direct : le fil ouvert se recharge. */
  tick: number;
  threads: Record<string, ThreadMessage[]>;
  outbox: Record<string, Outgoing[]>;
  /** Démo : fichiers des messages locaux, par identifiant de message. */
  demoFiles: Record<string, ThreadAttachment[]>;
};

export const useChatStore = create<ChatState>(() => ({ tick: 0, threads: {}, outbox: {}, demoFiles: {} }));

/** Brouillons gardés quand on ferme le panneau ou change d'agent. */
export const drafts = new Map<string, { text: string; files: PendingFile[] }>();

export function refreshThreads() {
  useChatStore.setState((state) => ({ tick: state.tick + 1 }));
}

export function pendingFile(file: File, extra: Partial<PendingFile> = {}): PendingFile {
  return {
    key: crypto.randomUUID(),
    file,
    url: URL.createObjectURL(file),
    mime: cleanMime(file.type),
    durationMs: null,
    transcript: null,
    ...extra,
  };
}

const latestRequest = new Map<string, number>();

export async function loadThreadFor(agentId: string): Promise<boolean> {
  const sequence = (latestRequest.get(agentId) ?? 0) + 1;
  latestRequest.set(agentId, sequence);
  try {
    const response = await fetch(`/api/leo/thread?agentId=${encodeURIComponent(agentId)}`, { cache: "no-store" });
    if (!response.ok) return false;
    const data = (await response.json()) as { messages: ThreadMessage[] };
    if (latestRequest.get(agentId) === sequence) {
      useChatStore.setState((state) => ({ threads: { ...state.threads, [agentId]: data.messages } }));
    }
    return true;
  } catch {
    return false;
  }
}

function patchOutgoing(agentId: string, id: string, patch: Partial<Outgoing> | null) {
  useChatStore.setState((state) => ({
    outbox: {
      ...state.outbox,
      [agentId]: (state.outbox[agentId] ?? []).flatMap((item) =>
        item.id !== id ? [item] : patch ? [{ ...item, ...patch }] : [],
      ),
    },
  }));
}

export function discardOutgoing(agentId: string, id: string) {
  patchOutgoing(agentId, id, null);
}

/** PUT vers l'URL signée, avec progression (fetch n'en donne pas). */
function putFile(url: string, file: File, mime: string, onProgress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", mime);
    if (url.startsWith(SUPABASE_PUBLIC.url)) xhr.setRequestHeader("apikey", SUPABASE_PUBLIC.publishableKey);
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("envoi du fichier refusé")));
    xhr.onerror = () => reject(new Error("connexion interrompue"));
    xhr.send(file);
  });
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `erreur ${response.status}`);
  return data;
}

async function deliver(agentId: string, id: string) {
  const item = useChatStore.getState().outbox[agentId]?.find((entry) => entry.id === id);
  if (!item) return;
  patchOutgoing(agentId, id, { error: null, progress: 0 });
  try {
    const total = item.files.reduce((sum, entry) => sum + entry.file.size, 0) || 1;
    let done = 0;
    for (const entry of item.files) {
      if (!entry.uploadedId) {
        const slot = await postJson<{ id: string; signedUrl: string }>("/api/leo/upload", {
          agentId,
          name: entry.file.name,
          mime: entry.mime,
          size: entry.file.size,
          durationMs: entry.durationMs,
          transcript: entry.transcript,
        });
        await putFile(slot.signedUrl, entry.file, entry.mime, (loaded) =>
          patchOutgoing(agentId, id, { progress: Math.min(0.99, (done + loaded) / total) }),
        );
        entry.uploadedId = slot.id;
      }
      done += entry.file.size;
    }
    const questionAt = useQgStore.getState().states[agentId]?.observedAt;
    const sent = await postJson<{ id: string; messageId: string }>("/api/leo/send", {
      agentId,
      body: item.text,
      attachmentIds: item.files.map((entry) => entry.uploadedId),
    });
    const body = composeBody(item.text, item.files.map((entry) => entry.transcript ?? "")) || ATTACHMENT_PLACEHOLDER;
    const store = useQgStore.getState();
    if (agentId === GROK_BOT_ID) {
      useQgStore.setState({
        leoMessages: [
          ...store.leoMessages.filter((message) => message.id !== sent.messageId),
          { id: sent.messageId, targetAgentId: null, target: "grok-bot", kind: "chat", relatedId: null, body, createdAt: item.createdAt, deliveredAt: null },
        ],
      });
    } else {
      store.ingestMessage(
        { id: sent.id, agentId, role: "user", content: body, source: "qg3d", attachments: [], createdAt: item.createdAt },
      );
      useQgStore.getState().markReplied(agentId, questionAt);
      useQgStore.getState().setAgentStatus(agentId, "working", "Traite ton message.");
    }
    await loadThreadFor(agentId);
    patchOutgoing(agentId, id, null);
  } catch (error) {
    patchOutgoing(agentId, id, { error: error instanceof Error ? error.message : "échec" });
  }
}

/** Un envoi à la fois par agent : les messages gardent leur ordre. */
const queues = new Map<string, Promise<void>>();

function enqueue(agentId: string, id: string) {
  queues.set(agentId, (queues.get(agentId) ?? Promise.resolve()).then(() => deliver(agentId, id)));
}

export function retryOutgoing(agentId: string, id: string) {
  patchOutgoing(agentId, id, { error: null });
  enqueue(agentId, id);
}

export async function sendChatMessage(agentId: string, text: string, files: PendingFile[]) {
  if (useQgStore.getState().demoMode) {
    const body = composeBody(text, files.map((entry) => entry.transcript ?? "")) || ATTACHMENT_PLACEHOLDER;
    const store = useQgStore.getState();
    const id = agentId === GROK_BOT_ID ? await store.sendGrokChat(body) : store.sendLocalChat(agentId, body);
    const attachments = files.map((entry) => ({
      id: entry.key,
      name: entry.file.name,
      mime: entry.mime,
      size: entry.file.size,
      durationMs: entry.durationMs,
      transcript: entry.transcript,
      url: entry.url,
    }));
    useChatStore.setState((state) => ({ demoFiles: { ...state.demoFiles, [id]: attachments } }));
    return;
  }
  const item: Outgoing = {
    id: crypto.randomUUID(),
    text,
    files,
    createdAt: new Date().toISOString(),
    progress: 0,
    error: null,
  };
  useChatStore.setState((state) => ({
    outbox: { ...state.outbox, [agentId]: [...(state.outbox[agentId] ?? []), item] },
  }));
  enqueue(agentId, item.id);
}
