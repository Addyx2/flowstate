// Demo data: a fictional home-care agency. Names, places and people are made up.
import { nextRun } from "../lib/schedule";
import { PrismaClient, type SignalKind } from "@prisma/client";
import bcrypt from "bcryptjs";

import { STEPS } from "../lib/case-kinds";

const prisma = new PrismaClient();

// Deterministic "random" so every seed looks the same.
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]!;

const DAY = 86_400_000;
const at = (base: Date, days: number, hhmm: string) => {
  const d = new Date(base.getTime() + days * DAY);
  const [h, m] = hhmm.split(":").map(Number);
  d.setHours(h!, m!, 0, 0);
  return d;
};

async function main() {
  // On deploys (SEED_IF_EMPTY=1) only seed a brand-new database; never wipe real data.
  if (process.env.SEED_IF_EMPTY === "1" && (await prisma.agency.count()) > 0) {
    console.log("Database already has data; skipping the demo seed.");
    return;
  }
  if (process.env.RESET_DEMO === "1") {
    // Replace only the demo organisation (found by its admin's sign-in); every other organisation is left alone.
    const demo = await prisma.user.findUnique({
      where: { email: "admin@flowstate.demo" },
      select: { agencyId: true },
    });
    if (demo) {
      // Invoice lines keep their visits from being deleted, so invoices go first.
      await prisma.invoice.deleteMany({ where: { agencyId: demo.agencyId } });
      await prisma.agency.delete({ where: { id: demo.agencyId } });
    }
    console.log(
      demo ? "Removed the old demo organisation." : "No demo organisation yet.",
    );
  } else {
    if (
      process.env.VERCEL_ENV === "production" ||
      process.env.NODE_ENV === "production"
    )
      throw new Error(
        "Refusing to wipe a production database; use RESET_DEMO=1.",
      );
    await prisma.agency.deleteMany();
  }
  const agency = await prisma.agency.create({
    data: { name: "Northfield Home Care" },
  });
  const hash = await bcrypt.hash("flowstate123", 10);
  await prisma.user.createMany({
    data: [
      {
        agencyId: agency.id,
        email: "admin@flowstate.demo",
        name: "Ada Okafor",
        role: "ADMIN",
        passwordHash: hash,
      },
      {
        agencyId: agency.id,
        email: "coordinator@flowstate.demo",
        name: "Tom Bright",
        role: "COORDINATOR",
        passwordHash: hash,
      },
    ],
  });

  const assistant = await prisma.jobRole.create({
    data: {
      agencyId: agency.id,
      name: "Care assistant",
      requiredTraining: ["Care Certificate", "Moving and handling"],
    },
  });
  const senior = await prisma.jobRole.create({
    data: {
      agencyId: agency.id,
      name: "Senior carer",
      requiredTraining: [
        "Care Certificate",
        "Moving and handling",
        "Medication awareness",
      ],
    },
  });

  // Carers around a fictional town centre (lat/lng roughly 53.38, -1.47).
  const people = [
    ["Sarah", "Mensah", "S10 2AA", 53.381, -1.501],
    ["Mark", "Ellis", "S11 8BB", 53.365, -1.495],
    ["Priya", "Nair", "S2 4CC", 53.368, -1.457],
    ["Daniel", "Reid", "S6 3DD", 53.398, -1.497],
    ["Grace", "Owusu", "S8 0EE", 53.344, -1.476],
    ["Liam", "Carter", "S5 6FF", 53.414, -1.454],
    ["Joy", "Adeleke", "S12 2GG", 53.343, -1.402],
    ["Ben", "Walsh", "S35 1HH", 53.457, -1.469],
  ] as const;
  const carers = [];
  for (const [
    i,
    [firstName, lastName, postcode, lat, lng],
  ] of people.entries()) {
    carers.push(
      await prisma.carer.create({
        data: {
          agencyId: agency.id,
          firstName,
          lastName,
          email: `${firstName.toLowerCase()}@northfield.example`,
          // Ofcom's range for drama and testing: never a real person's phone.
          phone: `07700 900${String(100 + i).padStart(3, "0")}`,
          postcode,
          lat,
          lng,
          jobTitle: i < 3 ? "Senior carer" : "Care assistant",
          status: i === 7 ? "ONBOARDING" : "ACTIVE",
          // Fictional carers; recorded only to honour a preferred carer gender (D64).
          gender: [
            "Female",
            "Male",
            "Female",
            "Male",
            "Female",
            "Male",
            "Female",
            null,
          ][i],
        },
      }),
    );
  }

  const now = new Date();
  const year = (n: number) => new Date(now.getTime() + n * 365 * DAY);
  for (const [i, c] of carers.entries()) {
    const checks = [
      // Grace's DBS expired; Liam's right to work is due soon; Ben has no DBS yet.
      i !== 7
        ? {
            kind: "DBS" as const,
            name: "Enhanced DBS",
            expiresAt: i === 4 ? new Date(now.getTime() - 5 * DAY) : year(2),
          }
        : null,
      {
        kind: "RIGHT_TO_WORK" as const,
        name: "Right to work",
        expiresAt: i === 5 ? new Date(now.getTime() + 20 * DAY) : null,
      },
      { kind: "TRAINING" as const, name: "Care Certificate", expiresAt: null },
      i !== 6
        ? {
            kind: "TRAINING" as const,
            name: "Moving and handling",
            expiresAt: i === 3 ? new Date(now.getTime() + 30 * DAY) : year(1),
          }
        : null,
      i < 3
        ? {
            kind: "TRAINING" as const,
            name: "Medication awareness",
            expiresAt: year(1),
          }
        : null,
    ].filter(Boolean) as {
      kind: "DBS" | "RIGHT_TO_WORK" | "TRAINING";
      name: string;
      expiresAt: Date | null;
    }[];
    await prisma.check.createMany({
      data: checks.map((k) => ({ ...k, carerId: c.id, verifiedAt: now })),
    });
  }

  const packagesData = [
    {
      kind: "CARE_RECEIVER" as const,
      name: "Mrs A.",
      postcode: "S10 3JJ",
      lat: 53.378,
      lng: -1.52,
      fundingBody: "City council",
    },
    {
      kind: "CARE_RECEIVER" as const,
      name: "Mr B.",
      postcode: "S11 9KK",
      lat: 53.36,
      lng: -1.51,
      fundingBody: "Self-funded",
    },
    {
      kind: "CARE_RECEIVER" as const,
      name: "Mrs C.",
      postcode: "S2 5LL",
      lat: 53.366,
      lng: -1.45,
      fundingBody: "City council",
      preferredCarerGender: "Female",
    },
    {
      kind: "CARE_RECEIVER" as const,
      name: "Mr D.",
      postcode: "S6 4MM",
      lat: 53.402,
      lng: -1.51,
      fundingBody: "NHS continuing care",
    },
    {
      kind: "CARE_RECEIVER" as const,
      name: "Mrs E.",
      postcode: "S5 7NN",
      lat: 53.42,
      lng: -1.45,
      fundingBody: "City council",
    },
    {
      kind: "CARE_HOME" as const,
      name: "Oakwood House",
      postcode: "S8 1PP",
      lat: 53.35,
      lng: -1.48,
      fundingBody: "Oakwood House Ltd",
    },
  ];
  const packages = [];
  for (const p of packagesData) {
    packages.push(
      await prisma.package.create({
        data: {
          ...p,
          agencyId: agency.id,
          address: `${p.postcode} (demo address)`,
          accessInstructions:
            "Key safe by the front door — code held by coordinator",
          hourlyRate: 24.5,
        },
      }),
    );
  }

  // Teams: each Package has a small regular team.
  const teams: number[][] = [
    [0, 1],
    [1, 3],
    [2, 4],
    [3, 0],
    [5, 6],
    [2, 4, 6],
  ];
  for (const [p, members] of teams.entries()) {
    for (const [j, c] of members.entries()) {
      await prisma.teamMember.create({
        data: {
          packageId: packages[p]!.id,
          carerId: carers[c]!.id,
          primary: j === 0,
        },
      });
    }
  }
  await prisma.keyPerson.createMany({
    data: [
      {
        packageId: packages[0]!.id,
        name: "Helen A.",
        relationship: "Daughter",
        email: "helen@example.com",
      },
      { packageId: packages[1]!.id, name: "Peter B.", relationship: "Son" },
      { packageId: packages[2]!.id, name: "Ruth C.", relationship: "Niece" },
      {
        packageId: packages[5]!.id,
        name: "Oakwood House manager",
        relationship: "Home manager",
      },
    ],
  });

  // Rotas: morning and evening visits.
  for (const [p, pkg] of packages.entries()) {
    const rota = await prisma.rota.create({
      data: {
        agencyId: agency.id,
        packageId: pkg.id,
        name:
          pkg.kind === "CARE_HOME"
            ? "Day shifts"
            : "Morning and evening visits",
      },
    });
    for (let weekday = 0; weekday < 7; weekday++) {
      if (pkg.kind === "CARE_HOME") {
        await prisma.rotaLine.create({
          data: {
            rotaId: rota.id,
            weekday,
            startTime: "08:00",
            endTime: "20:00",
            jobRoleId: senior.id,
            carerId: carers[teams[p]![weekday % teams[p]!.length]!]!.id,
          },
        });
      } else {
        await prisma.rotaLine.create({
          data: {
            rotaId: rota.id,
            weekday,
            startTime: "08:00",
            endTime: "09:00",
            jobRoleId: assistant.id,
            carerId: carers[teams[p]![0]!]!.id,
          },
        });
        await prisma.rotaLine.create({
          data: {
            rotaId: rota.id,
            weekday,
            startTime: "18:00",
            endTime: "19:00",
            jobRoleId: assistant.id,
            carerId: carers[teams[p]![1]!]!.id,
          },
        });
      }
    }
  }

  // Three weeks of past visits, with check-ins, and the signals they produce.
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const signals: {
    kind: SignalKind;
    carerId: string;
    packageId: string;
    at: Date;
    value?: number;
  }[] = [];
  const busy = new Map<number, [number, number][]>(); // carer → booked intervals, so nobody is double-booked
  const isBusy = (c: number, a: Date, b: Date) =>
    (busy.get(c) ?? []).some(([s, e]) => s < b.getTime() && e > a.getTime());
  for (let d = -21; d <= 7; d++) {
    for (const [p, pkg] of packages.entries()) {
      const slots =
        pkg.kind === "CARE_HOME"
          ? [["08:00", "20:00"]]
          : [
              ["08:00", "09:00"],
              ["18:00", "19:00"],
            ];
      for (const [s, [start, end]] of slots.entries()) {
        const team = teams[p]!;
        // Mrs C. (package 2) sees whoever is free: poor continuity.
        let carerIdx =
          p === 2
            ? pick([0, 1, 2, 3, 4, 5, 6])
            : team[(s + Math.max(0, d)) % team.length]!;
        // Mark keeps getting moved off Mr B.'s visits.
        if (p === 1 && rand() < 0.3) carerIdx = 5;
        const startAt = at(today, d, start!);
        const endAt = at(today, d, end!);
        const past = endAt < now;
        const clash = isBusy(carerIdx, startAt, endAt);
        const open = clash || (!past && d >= 2 && rand() < 0.15);
        if (!open)
          busy.set(carerIdx, [
            ...(busy.get(carerIdx) ?? []),
            [startAt.getTime(), endAt.getTime()],
          ]);
        if (clash && past) continue;
        const late = past && (carerIdx === 3 ? rand() < 0.5 : rand() < 0.08);
        const lateMins = late
          ? 12 + Math.floor(rand() * 25)
          : Math.floor(rand() * 4);
        const noShow = past && carerIdx === 5 && rand() < 0.1;
        const shift = await prisma.shift.create({
          data: {
            agencyId: agency.id,
            packageId: pkg.id,
            carerId: open ? null : carers[carerIdx]!.id,
            jobRoleId: pkg.kind === "CARE_HOME" ? senior.id : assistant.id,
            startAt,
            endAt,
            status: open
              ? "OPEN"
              : past
                ? noShow
                  ? "CANCELLED"
                  : "COMPLETED"
                : "BOOKED",
            cancelledBy: noShow ? "CARER" : null,
            checkInAt:
              past && !noShow
                ? new Date(startAt.getTime() + lateMins * 60_000)
                : null,
            checkOutAt: past && !noShow ? endAt : null,
            carerSignedAt: past && !noShow ? endAt : null,
          },
        });
        if (past && !open) {
          const carerId = carers[carerIdx]!.id;
          if (noShow)
            signals.push({
              kind: "NO_SHOW",
              carerId,
              packageId: pkg.id,
              at: startAt,
            });
          else {
            signals.push({
              kind: "SHIFT_COMPLETED",
              carerId,
              packageId: pkg.id,
              at: endAt,
            });
            signals.push({
              kind: late ? "LATE" : "ON_TIME",
              carerId,
              packageId: pkg.id,
              at: shift.checkInAt!,
              value: lateMins,
            });
          }
        }
      }
    }
  }

  // A long day for Priya tomorrow: Shift Readiness should flag it.
  await prisma.shift.create({
    data: {
      agencyId: agency.id,
      packageId: packages[5]!.id,
      carerId: carers[2]!.id,
      jobRoleId: senior.id,
      startAt: at(today, 1, "06:00"),
      endAt: at(today, 1, "19:30"),
      status: "BOOKED",
    },
  });
  // Grace (expired DBS) is booked next week: Compliance should block it.
  await prisma.shift.create({
    data: {
      agencyId: agency.id,
      packageId: packages[2]!.id,
      carerId: carers[4]!.id,
      jobRoleId: assistant.id,
      startAt: at(today, 3, "12:00"),
      endAt: at(today, 3, "13:00"),
      status: "BOOKED",
    },
  });
  // Joy (no moving and handling) booked as a senior at Oakwood: Competence should flag it.
  await prisma.shift.create({
    data: {
      agencyId: agency.id,
      packageId: packages[5]!.id,
      carerId: carers[6]!.id,
      jobRoleId: senior.id,
      startAt: at(today, 2, "20:00"),
      endAt: at(today, 2, "23:00"),
      status: "BOOKED",
    },
  });

  // Praise from families, teammates and coordinators.
  const praise = [
    [
      0,
      0,
      "KEY_PERSON",
      "Helen A.",
      "Sarah always makes Mum laugh. Thank you.",
    ],
    [
      0,
      0,
      "KEY_PERSON",
      "Helen A.",
      "Thank you for staying a few minutes longer on Sunday.",
    ],
    [
      0,
      0,
      "COORDINATOR",
      "Tom Bright",
      "Brilliant handover notes on timings this week.",
    ],
    [
      4,
      5,
      "KEY_PERSON",
      "Oakwood House manager",
      "Grace was a great help on the busy Saturday.",
    ],
    [1, 0, "KEY_PERSON", "Helen A.", "Mark was lovely on the evening visit."],
    [
      6,
      5,
      "TEAMMATE",
      "Priya Nair",
      "Joy covered my break without being asked.",
    ],
    [
      2,
      2,
      "KEY_PERSON",
      "Ruth C.",
      "Thank you Priya, she was so pleased to see you again.",
    ],
  ] as const;
  for (const [i, [c, p, from, fromName, message]] of praise.entries()) {
    const when = new Date(now.getTime() - (i + 1) * 2 * DAY);
    await prisma.praise.create({
      data: {
        agencyId: agency.id,
        carerId: carers[c]!.id,
        packageId: packages[p]!.id,
        from,
        fromName,
        message,
        createdAt: when,
      },
    });
    signals.push({
      kind: "PRAISE",
      carerId: carers[c]!.id,
      packageId: packages[p]!.id,
      at: when,
    });
  }

  // Requests from carers, and the signals some of them carry.
  const markShift = await prisma.shift.findFirst({
    where: {
      packageId: packages[1]!.id,
      carerId: carers[1]!.id,
      startAt: { gt: now },
    },
    orderBy: { startAt: "asc" },
  });
  await prisma.shiftRequest.createMany({
    data: [
      {
        agencyId: agency.id,
        carerId: carers[1]!.id,
        kind: "SWAP",
        shiftId: markShift?.id,
        note: "Can someone swap this one with me?",
      },
      {
        agencyId: agency.id,
        carerId: carers[3]!.id,
        kind: "TIME_OFF",
        startAt: at(today, 10, "00:00"),
        endAt: at(today, 12, "23:59"),
        note: "Family wedding",
      },
      {
        agencyId: agency.id,
        carerId: carers[0]!.id,
        kind: "SHIFT",
        note: "Happy to pick up extra evenings this week",
      },
    ],
  });
  for (let i = 0; i < 3; i++)
    signals.push({
      kind: "SWAP_OFF",
      carerId: carers[1]!.id,
      packageId: packages[1]!.id,
      at: new Date(now.getTime() - (i * 5 + 1) * DAY),
    });
  signals.push({
    kind: "CHANGE_CARER_ASKED",
    carerId: carers[3]!.id,
    packageId: packages[3]!.id,
    at: new Date(now.getTime() - 4 * DAY),
  });
  for (const c of [0, 2, 4])
    signals.push({
      kind: "OFFER_ACCEPTED",
      carerId: carers[c]!.id,
      packageId: packages[2]!.id,
      at: new Date(now.getTime() - 3 * DAY),
    });
  signals.push({
    kind: "OFFER_DECLINED",
    carerId: carers[5]!.id,
    packageId: packages[1]!.id,
    at: new Date(now.getTime() - 2 * DAY),
  });

  // Residents at Oakwood House, and a hospice with its Patients (D59). Names,
  // rooms and dates only: logistics, never care records.
  const oakwood = packages[5]!;
  const residents = [
    {
      name: "Mrs F.",
      room: "3",
      unit: "Ground floor",
      startedOn: at(today, -400, "00:00"),
    },
    {
      name: "Mr G.",
      room: "7",
      unit: "Ground floor",
      startedOn: at(today, -120, "00:00"),
      language: "Punjabi",
    },
    {
      name: "Mrs H.",
      room: "12",
      unit: "First floor",
      startedOn: at(today, -45, "00:00"),
    },
    {
      name: "Mr J.",
      room: "15",
      unit: "First floor",
      startedOn: at(today, -9, "00:00"),
    },
  ];
  for (const r of residents)
    await prisma.packageMember.create({
      data: { ...r, agencyId: agency.id, packageId: oakwood.id },
    });
  const g = await prisma.packageMember.findFirst({
    where: { packageId: oakwood.id, name: "Mr G." },
  });
  await prisma.keyPerson.create({
    data: {
      packageId: oakwood.id,
      memberId: g!.id,
      name: "Amrit G.",
      relationship: "Son",
      phone: "07700 900123",
    },
  });

  const hospice = await prisma.package.create({
    data: {
      agencyId: agency.id,
      kind: "HOSPICE",
      name: "St Lukes Hospice (demo)",
      postcode: "S11 7JJ",
      lat: 53.36,
      lng: -1.5,
      address: "S11 7JJ (demo address)",
      fundingBody: "Hospice trust",
      hourlyRate: 26,
    },
  });
  packages.push(hospice);
  await prisma.teamMember.create({
    data: { packageId: hospice.id, carerId: carers[0]!.id, primary: true },
  });
  await prisma.teamMember.create({
    data: { packageId: hospice.id, carerId: carers[4]!.id, primary: false },
  });
  const patients = [
    {
      name: "Mr K.",
      room: "Bed 2",
      unit: "Ward A",
      startedOn: at(today, -6, "00:00"),
    },
    {
      name: "Mrs L.",
      room: "Bed 5",
      unit: "Ward A",
      startedOn: at(today, -2, "00:00"),
      language: "Polish",
    },
    {
      name: "Mr M.",
      room: "Room 1",
      unit: "Ward B",
      startedOn: at(today, -11, "00:00"),
      endedOn: at(today, -1, "00:00"),
    },
  ];
  for (const p of patients)
    await prisma.packageMember.create({
      data: { ...p, agencyId: agency.id, packageId: hospice.id },
    });
  const nights = await prisma.rota.create({
    data: { agencyId: agency.id, packageId: hospice.id, name: "Night shifts" },
  });
  for (let weekday = 0; weekday < 7; weekday++) {
    await prisma.rotaLine.create({
      data: {
        rotaId: nights.id,
        weekday,
        startTime: "20:00",
        endTime: "08:00",
        jobRoleId: senior.id,
        carerId: carers[weekday % 2 ? 4 : 0]!.id,
      },
    });
  }
  for (let d = 1; d <= 6; d++) {
    const c = d % 2 ? 4 : 0;
    const startAt = at(today, d, "20:00");
    const endAt = at(today, d + 1, "08:00");
    const open = d === 4 || isBusy(c, startAt, endAt);
    if (!open)
      busy.set(c, [
        ...(busy.get(c) ?? []),
        [startAt.getTime(), endAt.getTime()],
      ]);
    await prisma.shift.create({
      data: {
        agencyId: agency.id,
        packageId: hospice.id,
        carerId: open ? null : carers[c]!.id,
        jobRoleId: senior.id,
        startAt,
        endAt,
        status: open ? "OPEN" : "BOOKED",
      },
    });
  }

  // Notepads (D61): office notes between coordinators. Never care details.
  const ada = await prisma.user.findUniqueOrThrow({
    where: { email: "admin@flowstate.demo" },
  });
  const tom = await prisma.user.findUniqueOrThrow({
    where: { email: "coordinator@flowstate.demo" },
  });
  const notes = [
    {
      author: ada,
      title: "Council call back",
      body: "Ring the council brokerage team before 3pm about Mrs C.'s new evening call time.",
      everyone: true,
      hoursAgo: 2,
    },
    {
      author: tom,
      title: "Friday cover",
      body: "Mark can't do Friday evenings this month. Ask Joy or Liam first.",
      everyone: true,
      hoursAgo: 5,
    },
    {
      author: ada,
      title: "Oakwood rota",
      body: "Oakwood House want the same two seniors on nights where we can. Check before generating next week.",
      everyone: false,
      share: tom,
      hoursAgo: 26,
    },
    {
      author: tom,
      title: null,
      body: "Bank holiday rates go out with Thursday's payroll export.",
      everyone: true,
      hoursAgo: 50,
    },
    {
      author: ada,
      title: "Training day",
      body: "Moving and handling refresher on the 14th, 10:00 to 13:00. Keep those carers off the morning rota.",
      everyone: true,
      hoursAgo: 75,
    },
    {
      author: tom,
      title: "Supply agencies",
      body: "Our second supply agency can take weekend nights again from next week.",
      everyone: true,
      hoursAgo: 98,
    },
  ];
  for (const n of notes) {
    const when = new Date(now.getTime() - n.hoursAgo * 3_600_000);
    await prisma.note.create({
      data: {
        agencyId: agency.id,
        authorId: n.author.id,
        title: n.title,
        body: n.body,
        everyone: n.everyone,
        createdAt: when,
        updatedAt: when,
        shares: n.share ? { create: [{ userId: n.share.id }] } : undefined,
      },
    });
  }

  // Carer profiles (D62): HR cases and coordinators' comments. About the carer's work only.
  const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);
  await prisma.carerCase.createMany({
    data: [
      {
        agencyId: agency.id,
        carerId: carers[0]!.id,
        kind: "SUPERVISION",
        title: "Quarterly supervision",
        status: "CLOSED",
        openedById: ada.id,
        openedAt: daysAgo(40),
        closedAt: daysAgo(38),
        outcome: "Going well; next in three months",
      },
      {
        agencyId: agency.id,
        carerId: carers[0]!.id,
        kind: "SUPERVISION",
        title: "Quarterly supervision",
        openedById: ada.id,
        openedAt: daysAgo(2),
        dueOn: at(today, 12, "00:00"),
      },
      {
        agencyId: agency.id,
        carerId: carers[3]!.id,
        kind: "CONCERN",
        title: "Late to morning visits",
        detail:
          "Late to several 08:00 visits this month. Talk about travel time between visits.",
        openedById: tom.id,
        openedAt: daysAgo(6),
        dueOn: at(today, 3, "00:00"),
      },
      {
        agencyId: agency.id,
        carerId: carers[5]!.id,
        kind: "ABSENCE",
        title: "Missed visit without notice",
        openedById: tom.id,
        openedAt: daysAgo(9),
      },
      {
        agencyId: agency.id,
        carerId: carers[2]!.id,
        kind: "SPOT_CHECK",
        title: "Observed visit at Oakwood House",
        status: "CLOSED",
        openedById: ada.id,
        openedAt: daysAgo(20),
        closedAt: daysAgo(19),
        outcome: "All good",
      },
    ],
  });
  await prisma.carerComment.createMany({
    data: [
      {
        agencyId: agency.id,
        carerId: carers[0]!.id,
        authorId: tom.id,
        body: "Happy to pick up extra evenings; ask first for Mrs C.",
        createdAt: daysAgo(3),
      },
      {
        agencyId: agency.id,
        carerId: carers[3]!.id,
        authorId: ada.id,
        body: "Spoke about the mornings. Trying a later first call for two weeks.",
        createdAt: daysAgo(4),
      },
      {
        agencyId: agency.id,
        carerId: carers[2]!.id,
        authorId: tom.id,
        body: "Oakwood House asked for the same carer again on nights.",
        createdAt: daysAgo(1),
      },
    ],
  });

  // Cases (D72): incidents followed through. Who, when and the steps — never clinical detail.
  const demoCases = [
    {
      category: "ATTENDANCE" as const,
      severity: "HIGH" as const,
      stage: "INVESTIGATING" as const,
      title: "Morning visit not checked in, Mrs A.",
      summary:
        "The 08:00 visit wasn't checked in. Office rang the carer at 08:20; car broke down.",
      packageId: packages[0]!.id,
      carerId: carers[3]!.id,
      ownerId: tom.id,
      days: 1,
      done: 2,
    },
    {
      category: "MEDICATION" as const,
      severity: "HIGH" as const,
      stage: "REPORTED" as const,
      title: "Medication incident reported, Mr B.",
      summary:
        "Reported by the carer at the end of the lunchtime visit. Details recorded in the care-records system.",
      packageId: packages[1]!.id,
      carerId: carers[1]!.id,
      ownerId: ada.id,
      days: 0,
      done: 1,
      careRecordRef: "Incident 4471",
    },
    {
      category: "COMPLAINT" as const,
      severity: "MEDIUM" as const,
      stage: "ACTION" as const,
      title: "Family asked for fewer carer changes, Mrs C.",
      summary: "Ruth C. rang: five different carers last week.",
      packageId: packages[2]!.id,
      carerId: null,
      ownerId: ada.id,
      days: 5,
      done: 3,
    },
    {
      category: "ACCESS" as const,
      severity: "LOW" as const,
      stage: "RESOLVED" as const,
      title: "Key safe code shared by text, Mr D.",
      summary: "Code sent in a group text by mistake.",
      packageId: packages[3]!.id,
      carerId: null,
      ownerId: tom.id,
      days: 12,
      done: 4,
      outcome: "Code changed with the family; access instructions updated.",
    },
  ];
  for (const [i, c] of demoCases.entries()) {
    await prisma.incident.create({
      data: {
        agencyId: agency.id,
        number: i + 1,
        category: c.category,
        severity: c.severity,
        stage: c.stage,
        title: c.title,
        summary: c.summary,
        occurredAt: daysAgo(c.days),
        createdAt: daysAgo(c.days),
        packageId: c.packageId,
        carerId: c.carerId,
        ownerId: c.ownerId,
        reportedById: c.ownerId,
        careRecordRef: c.careRecordRef ?? null,
        outcome: c.outcome ?? null,
        resolvedAt: c.stage === "RESOLVED" ? daysAgo(c.days - 2) : null,
        steps: {
          create: STEPS[c.category].map((text, order) => ({
            text,
            order,
            doneAt: order < c.done ? daysAgo(c.days) : null,
            doneById: order < c.done ? c.ownerId : null,
          })),
        },
        entries: {
          create: [
            {
              authorId: c.ownerId,
              kind: "OPENED",
              body: `Reported: ${c.category.toLowerCase()} case`,
              createdAt: daysAgo(c.days),
            },
          ],
        },
      },
    });
  }

  // Rounds (D73): Ada's tasks, routines and close watches on objects.
  const day = (n: number) =>
    new Date(
      `${new Date(now.getTime() + n * DAY).toISOString().slice(0, 10)}T00:00:00Z`,
    );
  await prisma.roundTask.createMany({
    data: [
      {
        agencyId: agency.id,
        userId: ada.id,
        title: `Chase ${carers[4]!.firstName}'s DBS renewal`,
        dueOn: day(-1),
        objectKind: "carer",
        objectId: carers[4]!.id,
        objectLabel: `${carers[4]!.firstName} ${carers[4]!.lastName}`,
      },
      {
        agencyId: agency.id,
        userId: ada.id,
        title: "Ring Ruth C. about the new regular carer",
        dueOn: day(0),
        objectKind: "package",
        objectId: packages[2]!.id,
        objectLabel: packages[2]!.name,
      },
      {
        agencyId: agency.id,
        userId: ada.id,
        title: "Spot check at the next evening visit",
        dueOn: day(3),
        objectKind: "package",
        objectId: packages[3]!.id,
        objectLabel: packages[3]!.name,
      },
    ],
  });
  await prisma.routine.create({
    data: {
      agencyId: agency.id,
      userId: ada.id,
      name: "Morning cover check",
      prompt:
        "Check today's visits are all covered and checked in on time. List anything open or late, most urgent first.",
      cadence: "WEEKDAYS",
      time: "07:30",
      nextRunAt: nextRun("WEEKDAYS", null, "07:30", new Date()),
    },
  });
  await prisma.routine.create({
    data: {
      agencyId: agency.id,
      userId: ada.id,
      name: `${packages[3]!.name} weekly review`,
      prompt: `How did the week go for ${packages[3]!.name}: visits on time, carer changes, rapport? Suggest one improvement.\n\nAbout: ${packages[3]!.name} [package:${packages[3]!.id}]`,
      cadence: "WEEKLY",
      weekday: 5,
      time: "16:00",
      nextRunAt: nextRun("WEEKLY", 5, "16:00", new Date()),
      objectKind: "package",
      objectId: packages[3]!.id,
      objectLabel: packages[3]!.name,
    },
  });
  await prisma.directive.createMany({
    data: [
      {
        agencyId: agency.id,
        userId: ada.id,
        kind: "WATCH",
        watchType: "NOT_CHECKED_IN",
        packageId: packages[0]!.id,
        text: `Let me know when a visit at ${packages[0]!.name} isn't checked in on time`,
        status: "TRIGGERED",
        triggeredAt: daysAgo(0),
        note: `The 08:00 visit at ${packages[0]!.name} isn't checked in yet. Consider opening an attendance case.`,
      },
      {
        agencyId: agency.id,
        userId: ada.id,
        kind: "WATCH",
        watchType: "OPEN_SOON",
        value: 24,
        text: "Let me know when a shift is still open 24 hours before it starts",
      },
    ],
  });

  // Payers and contracts (D75): demo payers, rate cards and who funds what.
  const card = (
    name: string,
    w: number,
    we: number,
    bh: number,
    min: number,
    fee = 0,
  ) =>
    prisma.rateCard.create({
      data: {
        agencyId: agency.id,
        name,
        weekdayPence: w,
        weekendPence: we,
        bankHolidayPence: bh,
        minMinutes: min,
        roundTo: 15,
        visitFeePence: fee,
      },
    });
  const [councilRate, chcRate, privateRate] = [
    await card("Council framework", 2350, 2580, 3525, 30),
    await card("NHS continuing healthcare", 2600, 2800, 3900, 30),
    await card("Private clients", 2850, 3150, 4275, 60, 150),
  ];
  const payer = (data: {
    name: string;
    kind: string;
    email?: string;
    address?: string;
    sendBy?: string;
    paymentMethod?: string;
    reference?: string;
    contactName?: string;
  }) => prisma.payer.create({ data: { agencyId: agency.id, ...data } });
  const council = await payer({
    name: "City Council Adult Social Care",
    kind: "COUNCIL",
    email: "invoices@council.example",
    reference: "SUP-40213",
    contactName: "Commissioning team",
  });
  const icb = await payer({
    name: "NHS South Yorkshire ICB",
    kind: "NHS",
    email: "chc-invoices@icb.example",
    reference: "CHC-SUP-881",
    contactName: "Continuing healthcare team",
  });
  const mrB = await payer({
    name: "Mr B. (self-funded)",
    kind: "PRIVATE",
    sendBy: "POST",
    address: "12 Elm Road\nSheffield\nS11 9KK",
    paymentMethod: "DIRECT_DEBIT",
  });
  const ruth = await payer({
    name: "Ruth C. (niece of Mrs C.)",
    kind: "FAMILY",
    email: "ruth.c@example.com",
    paymentMethod: "DIRECT_DEBIT",
  });
  const startsOn = new Date("2026-01-01T00:00:00Z");
  const fpk = packages.map((x) => ({ id: x.id }));
  const contract = (
    payerId: string,
    pkg: number,
    rateCardId: string,
    service: string,
    cycle: string,
    weeklyHours: number | null,
    reference: string | null,
    priority = 1,
  ) =>
    prisma.contract.create({
      data: {
        agencyId: agency.id,
        payerId,
        packageId: fpk[pkg]!.id,
        rateCardId,
        service,
        cycle,
        weeklyHours,
        reference,
        priority,
        startsOn,
      },
    });
  await contract(
    council.id,
    0,
    councilRate.id,
    "Personal care",
    "FOUR_WEEKLY",
    14,
    "PO-118204",
  );
  await contract(
    council.id,
    2,
    councilRate.id,
    "Personal care",
    "FOUR_WEEKLY",
    5,
    "PO-118377",
  );
  await contract(
    ruth.id,
    2,
    privateRate.id,
    "Companionship top-up",
    "MONTHLY",
    null,
    null,
    2,
  );
  await contract(
    council.id,
    4,
    councilRate.id,
    "Personal care",
    "FOUR_WEEKLY",
    12,
    "PO-118512",
  );
  await contract(
    icb.id,
    3,
    chcRate.id,
    "Continuing healthcare",
    "FOUR_WEEKLY",
    14,
    "CHC-55120",
  );
  await contract(
    mrB.id,
    1,
    privateRate.id,
    "Personal care",
    "MONTHLY",
    null,
    null,
  );

  // Rounds history (D74): what Associate has done for Ada lately.
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const pk = packages.map((x) => ({ id: x.id, name: x.name }));
  const ck = carers.map((x) => ({
    id: x.id,
    name: `${x.firstName} ${x.lastName}`,
  }));
  const P = (
    i: number,
  ): { objectKind: string; objectId: string; objectLabel: string } => ({
    objectKind: "package",
    objectId: pk[i]!.id,
    objectLabel: pk[i]!.name,
  });
  const C = (
    i: number,
  ): { objectKind: string; objectId: string; objectLabel: string } => ({
    objectKind: "carer",
    objectId: ck[i]!.id,
    objectLabel: ck[i]!.name,
  });
  await prisma.roundEntry.createMany({
    data: [
      {
        kind: "WATCH",
        title: `A visit at ${packages[0]!.name} isn't checked in on time`,
        detail: `The 08:00 visit at ${packages[0]!.name} isn't checked in yet. Consider opening an attendance case.`,
        createdAt: hoursAgo(1),
        ...P(0),
      },
      {
        kind: "ROUTINE",
        title: "Morning cover check",
        detail:
          "9 visits today. All covered except Oakwood House 08:00–20:00, still open. Two evening visits for Mr D. start within the hour of each other: worth a check.",
        createdAt: hoursAgo(2),
      },
      {
        kind: "CHANGE",
        title: `Booked ${carers[1]!.firstName} ${carers[1]!.lastName} for ${packages[3]!.name}, Thursday 18:00–19:00`,
        detail: "Booked. They've worked with Mr D. 14 times.",
        createdAt: hoursAgo(20),
        ...P(3),
      },
      {
        kind: "CHANGE",
        title: "Moved case C-0002 to Investigating",
        detail: "Stage changed and the family call logged as an update.",
        createdAt: hoursAgo(22),
      },
      {
        kind: "TASK",
        title: "Confirm the new key-safe code with the family",
        createdAt: hoursAgo(26),
        ...P(1),
      },
      {
        kind: "ROUTINE",
        title: `${packages[3]!.name} weekly review`,
        detail:
          "4 of 5 visits on time; one ran 12 minutes late. Same two carers all week, rapport steady. Suggest: ask Liam to arrive 10 minutes earlier on Fridays.",
        createdAt: hoursAgo(44),
        ...P(3),
      },
      {
        kind: "WATCH",
        title: `${carers[4]!.firstName} ${carers[4]!.lastName}'s DBS is within 30 days of expiring`,
        detail: "Expires in 21 days.",
        createdAt: hoursAgo(50),
        ...C(4),
      },
      {
        kind: "CHANGE",
        title: "Sent the open Saturday shift to 4 carers by text",
        detail: "Pushbot started. First YES is booked.",
        createdAt: hoursAgo(52),
        ...P(2),
      },
    ].map((e) => ({ ...e, agencyId: agency.id, userId: ada.id })),
  });

  await prisma.signal.createMany({
    data: signals.map((s) => ({ ...s, agencyId: agency.id })),
  });
  console.log(
    `Seeded ${agency.name}: ${carers.length} carers, ${packages.length} packages, ${signals.length} signals.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
