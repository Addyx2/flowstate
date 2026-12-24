import {
  RAPPORT_STEP,
  rapportScore,
  WATCH_TYPES,
  type WatchType,
} from "./associate";
import { recordAudit } from "./audit";
import { prisma } from "./db";
import { fullName } from "./format";
import { objectHref, objectLabel } from "./objects";
import { rapportLevel } from "./qualifiers";
import { describeSchedule, nextRun, parseTime, type Cadence } from "./schedule";

/**
 * Rounds (D74): the history of what Associate has done for one coordinator —
 * changes they confirmed, routine runs, close watches that came true, tasks
 * done — each maybe on an object (a carer, Package, shift, Case, rota or
 * request). What's still to come (open tasks, routines, active watches) is
 * "coming up" (D73). Cases stay incidents (D72); a round can be about a Case.
 */

type Actor = { id: string; agencyId: string; email: string };
type Done =
  | { ok: true; message: string; id: string }
  | { ok: false; error: string };

export const MAX_ROUTINES = 10;
export const MAX_WATCHES = 20;
export const MAX_TASKS = 100;

async function object(actor: Actor, kind?: string | null, id?: string | null) {
  if (!kind || !id)
    return { objectKind: null, objectId: null, objectLabel: null };
  const label = await objectLabel(actor.agencyId, kind, id);
  if (!label) throw new Error("That isn't one of your organisation's.");
  return { objectKind: kind, objectId: id, objectLabel: label.slice(0, 120) };
}

export async function createTask(
  actor: Actor,
  input: {
    title: string;
    dueOn?: Date | null;
    objectKind?: string | null;
    objectId?: string | null;
  },
): Promise<Done> {
  const title = input.title.trim().slice(0, 160);
  if (title.length < 2) return { ok: false, error: "Say what the task is." };
  if (
    (await prisma.roundTask.count({
      where: { userId: actor.id, doneAt: null },
    })) >= MAX_TASKS
  )
    return {
      ok: false,
      error: `You have ${MAX_TASKS} open tasks. Close some first.`,
    };
  try {
    const o = await object(actor, input.objectKind, input.objectId);
    const task = await prisma.roundTask.create({
      data: {
        agencyId: actor.agencyId,
        userId: actor.id,
        title,
        dueOn: input.dueOn ?? null,
        ...o,
      },
    });
    await recordAudit(actor, {
      action: "routine.task",
      summary: `Added a task to Rounds: "${title}"${o.objectLabel ? ` (${o.objectLabel})` : ""}`,
      targetType: "RoundTask",
      targetId: task.id,
    });
    return { ok: true, message: "Added to your Rounds.", id: task.id };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "That didn't work.",
    };
  }
}

export async function setTaskDone(actor: Actor, id: string, done: boolean) {
  const task = await prisma.roundTask.findFirst({
    where: { id, userId: actor.id },
  });
  if (!task) return false;
  await prisma.roundTask.update({
    where: { id },
    data: { doneAt: done ? new Date() : null },
  });
  await recordAudit(actor, {
    action: "routine.task_done",
    summary: `${done ? "Done" : "Reopened"}: "${task.title}"`,
    targetType: "RoundTask",
    targetId: id,
  });
  return true;
}

export async function createRoutine(
  actor: Actor,
  input: {
    name: string;
    prompt: string;
    cadence: Cadence;
    time: string;
    weekday?: number | null;
    emailResult?: boolean;
    objectKind?: string | null;
    objectId?: string | null;
  },
): Promise<Done> {
  const name = input.name.trim().slice(0, 60);
  const prompt = input.prompt.trim().slice(0, 1000);
  if (name.length < 2) return { ok: false, error: "Name the routine." };
  if (prompt.length < 5)
    return { ok: false, error: "Say what Associate should do." };
  if (parseTime(input.time) === null)
    return { ok: false, error: "Choose a time like 07:30." };
  if (
    (await prisma.routine.count({ where: { userId: actor.id } })) >=
    MAX_ROUTINES
  )
    return { ok: false, error: `You can have up to ${MAX_ROUTINES} routines.` };
  try {
    const o = await object(actor, input.objectKind, input.objectId);
    const weekday = input.cadence === "WEEKLY" ? (input.weekday ?? 1) : null;
    const routine = await prisma.routine.create({
      data: {
        agencyId: actor.agencyId,
        userId: actor.id,
        name,
        // A routine about one object says so to Associate each time it runs.
        prompt: o.objectLabel
          ? `${prompt}\n\nAbout: ${o.objectLabel} [${o.objectKind}:${o.objectId}]`
          : prompt,
        cadence: input.cadence,
        weekday,
        time: input.time,
        emailResult: input.emailResult ?? true,
        nextRunAt: nextRun(input.cadence, weekday, input.time, new Date()),
        ...o,
      },
    });
    const schedule = describeSchedule(input.cadence, weekday, input.time);
    await recordAudit(actor, {
      action: "routine.create",
      summary: `Set up routine "${name}" (${schedule})`,
      targetType: "Routine",
      targetId: routine.id,
    });
    return {
      ok: true,
      message: `Routine saved: ${schedule.toLowerCase()}.`,
      id: routine.id,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "That didn't work.",
    };
  }
}

/** A close watch, checked every 15 minutes; it fires once and tells its owner. */
export async function createWatch(
  actor: Actor,
  input: {
    watchType: WatchType;
    carerId?: string | null;
    packageId?: string | null;
    hours?: number | null;
    days?: number | null;
  },
): Promise<Done> {
  if (
    (await prisma.directive.count({
      where: { userId: actor.id, kind: "WATCH" },
    })) >= MAX_WATCHES
  )
    return { ok: false, error: `You can have up to ${MAX_WATCHES} watches.` };
  const [carer, pkg] = await Promise.all([
    input.carerId
      ? prisma.carer.findFirst({
          where: { id: input.carerId, agencyId: actor.agencyId },
        })
      : null,
    input.packageId
      ? prisma.package.findFirst({
          where: { id: input.packageId, agencyId: actor.agencyId },
        })
      : null,
  ]);
  if ((input.carerId && !carer) || (input.packageId && !pkg))
    return { ok: false, error: "Choose from the lists." };

  let text: string;
  let value: number | null = null;
  const t = input.watchType;
  if (t === "RAPPORT_UP" || t === "RAPPORT_DOWN") {
    if (!carer || !pkg)
      return { ok: false, error: "Choose a carer and a Package." };
    const pair = await rapportScore(actor.agencyId, carer.id, pkg.id);
    if (!pair)
      return {
        ok: false,
        error: `${fullName(carer)} and ${pkg.name} haven't worked together yet, so there's no rapport to watch. Add them to the team first.`,
      };
    value = pair.rapport.score;
    const level = rapportLevel(value).toLowerCase();
    if (t === "RAPPORT_UP" && value > 100 - RAPPORT_STEP)
      return {
        ok: false,
        error: `${fullName(carer)} and ${pkg.name} are already ${level}, as high as it goes. Watch for a drop instead.`,
      };
    if (t === "RAPPORT_DOWN" && value < RAPPORT_STEP)
      return {
        ok: false,
        error: `${fullName(carer)} and ${pkg.name} are already ${level}. Watch for an improvement instead.`,
      };
    text = `Let me know when ${fullName(carer)} and ${pkg.name} have a ${t === "RAPPORT_UP" ? "better" : "worse"} rapport (now ${level})`;
  } else if (t === "OPEN_SOON") {
    value = input.hours ?? 24;
    text = `Let me know when a shift${pkg ? ` for ${pkg.name}` : ""} is still open ${value} hours before it starts`;
  } else if (t === "NOT_CHECKED_IN") {
    if (!carer && !pkg)
      return {
        ok: false,
        error: "Choose a carer or a Package to keep a close watch on.",
      };
    text = `Let me know when a visit${pkg ? ` at ${pkg.name}` : ""}${carer ? ` by ${fullName(carer)}` : ""} isn't checked in on time`;
  } else {
    value = input.days ?? 30;
    text = `Let me know when ${carer ? `${fullName(carer)}'s` : "anyone's"} DBS or right to work is within ${value} days of expiring`;
  }
  const watch = await prisma.directive.create({
    data: {
      agencyId: actor.agencyId,
      userId: actor.id,
      kind: "WATCH",
      text,
      watchType: t,
      carerId: carer?.id ?? null,
      packageId: pkg?.id ?? null,
      value,
    },
  });
  await recordAudit(actor, {
    action: "directive.watch",
    summary: `Added a watch: "${text}"`,
    targetType: "Directive",
    targetId: watch.id,
  });
  return {
    ok: true,
    message: `Watching. ${WATCH_TYPES[t].label}: checked every 15 minutes.`,
    id: watch.id,
  };
}

export interface Upcoming {
  id: string;
  type: "task" | "routine" | "watch";
  title: string;
  detail: string;
  state: "due" | "overdue" | "fired" | "active" | "paused" | "done";
  object: { kind: string; label: string; href: string | null } | null;
  when: Date | null;
}

const dueFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const ukDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);

/** What's still to come on one person's Rounds, most pressing first. */
export async function comingUp(
  user: { id: string; agencyId: string },
  now = new Date(),
): Promise<Upcoming[]> {
  const [tasks, routines, watches] = await Promise.all([
    prisma.roundTask.findMany({
      where: {
        userId: user.id,
        OR: [
          { doneAt: null },
          { doneAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
        ],
      },
      orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }],
    }),
    prisma.routine.findMany({
      where: { userId: user.id },
      orderBy: { nextRunAt: "asc" },
    }),
    prisma.directive.findMany({
      where: { userId: user.id, kind: "WATCH" },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const ids = [
    ...new Set(
      watches
        .flatMap((w) => [w.carerId, w.packageId])
        .filter(Boolean) as string[],
    ),
  ];
  const [carers, pkgs] = ids.length
    ? await Promise.all([
        prisma.carer.findMany({ where: { id: { in: ids } } }),
        prisma.package.findMany({ where: { id: { in: ids } } }),
      ])
    : [[], []];
  const today = ukDay(now);
  const obj = (kind: string | null, id: string | null, label: string | null) =>
    kind && id && label ? { kind, label, href: objectHref(kind, id) } : null;

  const rounds: Upcoming[] = [
    ...tasks.map((t): Upcoming => {
      const day = t.dueOn ? t.dueOn.toISOString().slice(0, 10) : null;
      return {
        id: t.id,
        type: "task",
        title: t.title,
        detail: t.doneAt
          ? "Done"
          : day
            ? day < today
              ? "Overdue"
              : day === today
                ? "Due today"
                : `Due ${dueFmt.format(t.dueOn!)}`
            : "No due date",
        state: t.doneAt ? "done" : day && day < today ? "overdue" : "due",
        object: obj(t.objectKind, t.objectId, t.objectLabel),
        when: t.dueOn,
      };
    }),
    ...watches.map((w): Upcoming => {
      const p = pkgs.find((x) => x.id === w.packageId);
      const c = carers.find((x) => x.id === w.carerId);
      return {
        id: w.id,
        type: "watch",
        title: w.text
          .replace(/^Let me know when /, "")
          .replace(/^./, (m) => m.toUpperCase()),
        detail:
          w.status === "TRIGGERED"
            ? (w.note ?? "Came true")
            : "Checked every 15 minutes",
        state: w.status === "TRIGGERED" ? "fired" : "active",
        object: p
          ? obj("package", p.id, p.name)
          : c
            ? obj("carer", c.id, fullName(c))
            : null,
        when: w.triggeredAt ?? w.createdAt,
      };
    }),
    ...routines.map(
      (r): Upcoming => ({
        id: r.id,
        type: "routine",
        title: r.name,
        detail: `${describeSchedule(r.cadence as Cadence, r.weekday, r.time)}${r.lastStatus === "FAILED" ? " · last run failed" : ""}`,
        state: r.enabled ? "active" : "paused",
        object: obj(r.objectKind, r.objectId, r.objectLabel),
        when: r.enabled ? r.nextRunAt : null,
      }),
    ),
  ];
  const order: Record<Upcoming["state"], number> = {
    fired: 0,
    overdue: 1,
    due: 2,
    active: 3,
    paused: 4,
    done: 5,
  };
  return rounds.sort(
    (a, b) =>
      order[a.state] - order[b.state] ||
      (a.when?.getTime() ?? Infinity) - (b.when?.getTime() ?? Infinity),
  );
}

// ── History ────────────────────────────────────────────────────────────────

export type RoundKind = "CHANGE" | "ROUTINE" | "WATCH" | "TASK";
export const ROUND_KINDS: Record<RoundKind, string> = {
  CHANGE: "Change made",
  ROUTINE: "Routine run",
  WATCH: "Close watch came true",
  TASK: "Task done",
};

/** Write one round to the history. Never throws: history mustn't break the work. */
export async function logRound(
  user: { id: string; agencyId: string },
  e: {
    kind: RoundKind;
    title: string;
    detail?: string | null;
    ok?: boolean;
    objectKind?: string | null;
    objectId?: string | null;
    objectLabel?: string | null;
    chatId?: string | null;
    at?: Date;
  },
) {
  try {
    await prisma.roundEntry.create({
      data: {
        agencyId: user.agencyId,
        userId: user.id,
        kind: e.kind,
        title: e.title.slice(0, 200),
        detail: e.detail?.slice(0, 2000) ?? null,
        ok: e.ok ?? true,
        objectKind: e.objectKind && e.objectId ? e.objectKind : null,
        objectId: e.objectKind && e.objectId ? e.objectId : null,
        objectLabel:
          e.objectKind && e.objectId
            ? (e.objectLabel?.slice(0, 120) ?? null)
            : null,
        chatId: e.chatId ?? null,
        ...(e.at ? { createdAt: e.at } : {}),
      },
    });
  } catch (err) {
    console.error("rounds: couldn't log", err);
  }
}

/** The object a confirmed proposal was about, from its input. */
export async function objectOfInput(
  agencyId: string,
  input: Record<string, unknown>,
) {
  const pairs: [string, unknown][] = [
    [String(input.objectKind ?? ""), input.objectId],
    ["case", input.caseId],
    ["shift", input.shiftId],
    ["package", input.packageId],
    ["carer", input.carerId],
    ["rota", input.rotaId],
    ["request", input.requestId],
  ];
  for (const [kind, id] of pairs) {
    if (!kind || typeof id !== "string" || !id) continue;
    const label = await objectLabel(agencyId, kind, id).catch(() => null);
    if (label) return { objectKind: kind, objectId: id, objectLabel: label };
  }
  return {};
}

export interface HistoryEntry {
  id: string;
  kind: RoundKind;
  title: string;
  detail: string | null;
  ok: boolean;
  object: { kind: string; label: string; href: string | null } | null;
  chatHref: string | null;
  at: Date;
}

/** One person's Rounds history, newest first. */
export async function historyFor(
  user: { id: string },
  opts: { kind?: RoundKind; take?: number; since?: Date } = {},
): Promise<HistoryEntry[]> {
  const rows = await prisma.roundEntry.findMany({
    where: {
      userId: user.id,
      ...(opts.kind ? { kind: opts.kind } : {}),
      ...(opts.since ? { createdAt: { gte: opts.since } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: opts.take ?? 100,
  });
  const chats = rows.some((r) => r.chatId)
    ? await prisma.assistConversation.findMany({
        where: {
          id: { in: rows.flatMap((r) => (r.chatId ? [r.chatId] : [])) },
          userId: user.id,
        },
        select: { id: true, mode: true },
      })
    : [];
  return rows.map((r) => {
    const chat = chats.find((c) => c.id === r.chatId);
    return {
      id: r.id,
      kind: (r.kind in ROUND_KINDS ? r.kind : "CHANGE") as RoundKind,
      title: r.title,
      detail: r.detail,
      ok: r.ok,
      object:
        r.objectKind && r.objectId && r.objectLabel
          ? {
              kind: r.objectKind,
              label: r.objectLabel,
              href: objectHref(r.objectKind, r.objectId),
            }
          : null,
      chatHref: chat
        ? chat.mode === "ASSOCIATE"
          ? `/persona/c/${chat.id}`
          : `/persona/assist/c/${chat.id}`
        : null,
      at: r.createdAt,
    };
  });
}
