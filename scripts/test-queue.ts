/* Who stands in Léo's office, and what takes an agent out of the queue. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAwaitingLeo, needsDecision, settleReplied } from "../src/lib/awaiting";
import { ZONE_BOUNDS, pointInAabb } from "../src/lib/building-plan";
import { DESK_BY_ID, DESKS } from "../src/lib/office-plan";
import { getRuntime, setLiveReader, tickOffice, waitingAgentIds } from "../src/lib/office-sim";
import { SEED_WORLD } from "../src/lib/seed-world";
import { loadThread } from "../src/lib/server/chat";
import { loadReplies } from "../src/lib/server/replies";
import { normalizeStatus } from "../src/lib/status";
import { useQgStore } from "../src/lib/store";
import type { AgentStateRecord, AgentStatus, ValidationItem } from "../src/lib/types";

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};

const HECTOR = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
const [first, second] = SEED_WORLD.agents.filter((agent) => agent.id !== HECTOR);
const at = (minutes: number) => new Date(Date.UTC(2026, 2, 2, 9, minutes)).toISOString();

function state(agentId: string, status: AgentStatus, minutes: number, question: string | null = null): AgentStateRecord {
  return {
    agentId, status, needsInput: status === "needs_input", summary: "Point.", reason: "", source: "test",
    link: null, question, observedAt: at(minutes), expiresAt: null, seenAt: null,
  };
}

const file = (agentId: string, created = 0, id = "file-1"): ValidationItem => ({
  id, agentId, title: "Dossier", summary: "", link: null, kind: "autre",
  status: "pending", leoComment: "", createdAt: at(created), decidedAt: null,
});

function checkRule() {
  const asking = state(first.id, "needs_input", 10, "Oui ou non ?");
  check(isAwaitingLeo(first.id, asking, []), "a question does not queue");
  check(isAwaitingLeo(first.id, settleReplied(asking, at(9)), []), "an older message removed the agent");
  check(!isAwaitingLeo(first.id, settleReplied(asking, at(11)), []), "a reply after the question does not remove");
  check(!isAwaitingLeo(first.id, settleReplied(asking, at(11).replace("Z", "+00:00")), []), "database timestamps are misread");
  check(isAwaitingLeo(first.id, settleReplied(state(first.id, "needs_input", 12, "Et ça ?"), at(11)), []), "a newer question does not return");
  check(!isAwaitingLeo(first.id, settleReplied(asking, at(11)), [file(first.id)], at(11)), "a reply left an older formal validation in the queue");
  check(needsDecision(first.id, settleReplied(asking, at(11)), [file(first.id)]), "a pending file stopped counting as a decision");
  check(isAwaitingLeo(first.id, settleReplied(asking, at(11)), [file(first.id, 12)], at(11)), "a newer validation does not return");
  check(isAwaitingLeo(first.id, undefined, [file(first.id)]), "a pending file alone does not queue");
  check(!isAwaitingLeo(second.id, undefined, [file(first.id)]), "another agent's file queued this one");
  // Guèze: on_break since 13:31, validation created after the last reply. Status must not hide the file.
  const held: AgentStatus[] = ["on_break", "offline", "done", "waiting_work", "working"];
  for (const status of held) {
    const paused = state(first.id, status, 20);
    check(isAwaitingLeo(first.id, paused, [file(first.id, 30)], at(11)), `${status} hid a newer validation`);
    check(!isAwaitingLeo(first.id, paused, [file(first.id, 8)], at(11)), `${status} queued an older validation`);
    check(isAwaitingLeo(first.id, state(first.id, status, 30, "Tu valides ?"), [], at(11), at(11)), `${status} hid a newer question`);
    check(!isAwaitingLeo(first.id, settleReplied(state(first.id, status, 10, "Tu valides ?"), at(11)), [], at(11), at(11)), `${status} kept an answered question`);
  }
  check(isAwaitingLeo(first.id, state(first.id, "on_break", 20), [file(first.id, 30, "mails-b1")], at(11)), "Guèze on break stayed out of the queue");
  check(normalizeStatus("paused") === "on_break" && normalizeStatus("En pause") === "on_break", "paused status was not read as on break");
  check(normalizeStatus("absent") === "offline" && normalizeStatus("Absent") === "offline", "absent status was not read as offline");
}

async function checkQueries() {
  const calls: string[][] = [];
  const rows: Record<string, Array<{ created_at: string; kind?: string }>> = {
    leo_messages: [{ created_at: at(11), kind: "chat" }],
    agent_messages: [],
  };
  const fake = {
    from(table: string) {
      const filters = [table];
      calls.push(filters);
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push(`${column}=${value}`), query),
        in: (column: string, values: string[]) => (filters.push(`${column} in ${values}`), query),
        gte: (column: string, value: string) => (filters.push(`${column}>=${value}`), query),
        order: () => query,
        limit: () => Promise.resolve({ data: rows[table], error: null }),
      };
      return query;
    },
  } as unknown as SupabaseClient;
  const loaded = await loadReplies(fake, "world", [state(first.id, "needs_input", 10), state(second.id, "working", 10)]);
  check(loaded.replies[first.id] === at(11) && loaded.queueReplies[first.id] === at(11) && !(second.id in loaded.replies), "persisted reply not returned");
  check(calls.length === 2, "only asking agents should be queried");
  const leo = calls.find((call) => call[0] === "leo_messages")!;
  for (const filter of [`target_agent_id=${first.id}`, "imported=false", "kind in answer,chat,instruction,validation_decision"]) {
    check(leo.includes(filter), `leo_messages: missing ${filter}`);
  }
  check(!leo.some((filter) => filter.startsWith("created_at>=")), "leo_messages still drops replies older than the question");
  const mirror = calls.find((call) => call[0] === "agent_messages")!;
  for (const filter of [`agent_id=${first.id}`, "role=user", "source=qg3d"]) check(mirror.includes(filter), `agent_messages: missing ${filter}`);

  calls.length = 0;
  const pending = await loadReplies(fake, "world", [state(second.id, "working", 10)], [file(second.id)]);
  check(pending.queueReplies[second.id] === at(11), "a pending file did not load the chat reply");
  check(calls.some((call) => call.includes(`target_agent_id=${second.id}`)), "an agent with only a pending file was not queried");

  rows.leo_messages = [{ created_at: at(12), kind: "validation_decision" }];
  const decided = await loadReplies(fake, "world", [state(first.id, "needs_input", 10)]);
  check(decided.replies[first.id] === at(12) && !(first.id in decided.queueReplies), "a dossier decision cleared the queue");
}

/** The server thread keeps the delivered message and hides the signal. */
async function checkThread() {
  const row = (id: string, content: string) => ({ id, content, role: "assistant", created_at: at(Number(id)) });
  const fake = {
    from(table: string) {
      const data = table === "agent_messages" ? [row("1", "[peer_contact] {}"), row("2", "Bien reçu.")] : [];
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        order: () => query,
        limit: () => Promise.resolve({ data, error: null }),
        then: (done: (result: { data: never[]; error: null }) => void) => done({ data: [], error: null }),
      };
      return query;
    },
  } as unknown as SupabaseClient;
  const thread = await loadThread({ supabase: fake, worldId: "world" }, first.id);
  check(thread?.map((message) => message.body).join() === "Bien reçu.", "the thread shows a signal or loses a message");
}

async function checkStore() {
  const store = () => useQgStore.getState();
  const world = (
    states: AgentStateRecord[],
    replies: Record<string, string> = {},
    validations: ValidationItem[] = [],
    queueReplies: Record<string, string> = replies,
  ) =>
    store().applyWorld({
      demo: false, staleHours: 4, agents: SEED_WORLD.agents, states, replies, queueReplies, messages: [], events: [],
      validations, leoMessages: [], inbox: [], liveData: {},
    });
  const queued = (id: string) => isAwaitingLeo(id, store().states[id], store().validations, store().queueClearedAt[id]);
  store().hydrate();
  const asking = state(first.id, "needs_input", 10, "Oui ou non ?");
  const pending = file(first.id, 8);
  world([asking], {}, [pending]);
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("{}", { status: 500 });
    check((await store().answerSpeaker("answer", "oui")) === false && queued(first.id), "a failed send removed the agent");
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    check((await store().answerSpeaker("answer", "oui")) === false && queued(first.id), "an offline send removed the agent");
    globalThis.fetch = async () => Response.json({ ok: true, id: "row" });
    check((await store().answerSpeaker("answer", "oui")) === true && !queued(first.id), "a sent answer left the agent queued");
    check(store().validations.some((item) => item.id === pending.id && item.status === "pending"), "the reply decided the formal validation");
    check(needsDecision(first.id, store().states[first.id], store().validations), "the pending file left À décider");
  } finally {
    globalThis.fetch = realFetch;
  }
  world([asking], {}, [pending]);
  check(!queued(first.id), "a refresh brought an answered agent back");
  // Another device, or after a reload: only what the server says.
  useQgStore.setState({ repliedAt: {}, queueClearedAt: {} });
  world([asking], { [first.id]: at(11) }, [pending], { [first.id]: at(11) });
  check(!queued(first.id), "a persisted reply is ignored after a reload");
  check(needsDecision(first.id, store().states[first.id], store().validations), "reload dropped the pending file from decisions");
  world([state(first.id, "needs_input", 12, "Autre question ?")], { [first.id]: at(11) }, [pending], { [first.id]: at(11) });
  check(queued(first.id), "a newer question stays hidden");
  world([state(first.id, "working", 12)], { [first.id]: at(11) }, [pending, file(first.id, 13, "file-2")], { [first.id]: at(11) });
  check(queued(first.id), "a newer validation stays hidden");

  useQgStore.setState({ repliedAt: {}, queueClearedAt: {}, demoMode: true });
  world([asking], {}, [pending, file(first.id, 9, "file-3")]);
  useQgStore.setState({ demoMode: true });
  check(await store().decideValidation("file-1", "approved", ""), "the decision was refused");
  check(queued(first.id), "deciding one file sent the agent away while another file is pending");
}

/** Nobody leaves their desk, whatever the hour; only Hector's desk is in Léo's office. */
function checkPlacement() {
  const statuses: AgentStatus[] = ["waiting_work", "done", "on_break", "offline", "working", "error"];
  let status: AgentStatus = "waiting_work";
  let asker = "";
  setLiveReader((id) => ({
    status: id === asker ? "needs_input" : status,
    observedAt: new Date().toISOString(),
    needsInput: id === asker,
  }));
  useQgStore.setState({ voiceWorldPrimed: true });
  let now = new Date("2026-03-02T03:00:00").getTime();
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.25) {
      now += 250;
      tickOffice(0.25, now);
    }
  };
  const atDesk = (id: string) => {
    const runtime = getRuntime(id)!;
    const desk = DESK_BY_ID.get(SEED_WORLD.agents.find((agent) => agent.id === id)!.deskSlot)!;
    return runtime.visible && runtime.pose === "sit" && Math.hypot(runtime.x - desk.seatX, runtime.z - desk.seatZ) < 0.01;
  };
  const inOffice = () =>
    SEED_WORLD.agents.filter((agent) => {
      const runtime = getRuntime(agent.id)!;
      return pointInAabb(runtime.x, runtime.z, ZONE_BOUNDS.leo);
    }).map((agent) => agent.id);

  // Léo just answered above: Hector does not leave his side to carry it over.
  run(1);
  check(atDesk(HECTOR), "Hector left on an errand after Léo's answer");

  for (const hour of ["03:00", "08:10", "12:30", "15:00", "23:30"]) {
    now = new Date(`2026-03-02T${hour}:00`).getTime();
    for (const next of statuses) {
      status = next;
      run(30);
      check(SEED_WORLD.agents.every((agent) => atDesk(agent.id)), `${hour} ${next}: someone left their desk`);
      check(inOffice().join() === HECTOR, `${hour} ${next}: Léo's office holds ${inOffice()}`);
    }
  }
  // A newer file brings the agent over even while the status says pause or absent.
  for (const held of ["on_break", "offline"] as AgentStatus[]) {
    status = held;
    setLiveReader((id) => ({
      status: id === first.id ? held : status,
      observedAt: new Date().toISOString(),
      needsInput: false,
      question: null,
      pendingValidations: id === first.id ? ["mails-b1"] : [],
    }));
    run(40);
    check(waitingAgentIds().includes(first.id) && inOffice().includes(first.id), `${held} kept a newer validation out of the queue`);
    setLiveReader((id) => ({
      status: id === asker ? "needs_input" : status,
      observedAt: new Date().toISOString(),
      needsInput: id === asker,
    }));
    run(40);
    check(atDesk(first.id), `${held} agent did not go back once the file stopped holding the queue`);
  }

  asker = first.id;
  run(40);
  check(waitingAgentIds().join() === first.id && inOffice().includes(first.id), "the asking agent does not come");
  asker = "";
  run(1);
  check(getRuntime(first.id)!.pose === "walk", "an answered agent does not walk back");
  run(40);
  check(atDesk(first.id), "an answered agent is not back");

  // Signals from production or an old tab move nobody and are not chat messages.
  const signals = [
    `[peer_contact] ${JSON.stringify({ from: first.id, to: [HECTOR], summary: "Point" })}`,
    `[peer_contact] ${JSON.stringify({ from: first.id, to: [second.id, HECTOR], summary: "Point" })}`,
    `[npc_action] ${JSON.stringify({ agent: first.id, type: "send_mail" })}`,
    "[global_meeting] Point d'équipe",
  ];
  signals.forEach((content, index) => {
    useQgStore.getState().ingestMessage({
      id: `signal-${index}`, agentId: first.id, role: "assistant", content,
      source: "qg3d-peer", attachments: [], createdAt: new Date().toISOString(),
    });
  });
  run(5);
  check(SEED_WORLD.agents.every((agent) => atDesk(agent.id)), "a signal moved someone");
  check(!useQgStore.getState().messages[first.id]?.length, "a signal shows as a message");
  check(DESKS.filter((desk) => desk.room === "leo").length === 1, "more than one agent desk in Léo's office");
}

async function main() {
  checkRule();
  await checkQueries();
  await checkThread();
  await checkStore();
  checkPlacement();
  console.log(JSON.stringify({ failures: [...new Set(failures)] }, null, 2));
  process.exit(failures.length > 0 ? 1 : 0);
}

void main();
