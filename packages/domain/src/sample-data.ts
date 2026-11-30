import type {
  Department,
  DepartmentKind,
  LedgerCode,
  Organisation,
  ParkingEvent,
  Permit,
  PermitType,
  ReferenceCode,
} from "./types";

/**
 * Deterministic sample data: three organisations, their departments, ledger
 * and reference codes, events, and about a thousand permits issued between
 * 1 September and 29 November 2026. The same dataset seeds MySQL and the
 * in-memory store, so both show identical numbers.
 *
 * Every name here is invented for the concept.
 */
export interface SampleDataset {
  organisations: Organisation[];
  departments: Department[];
  ledgerCodes: LedgerCode[];
  referenceCodes: ReferenceCode[];
  events: ParkingEvent[];
  permits: Permit[];
}

/** The moment the sample data is "as of". Permits after this are still active. */
export const SAMPLE_AS_OF = new Date("2026-11-30T15:00:00.000Z");

// ---------------------------------------------------------------------------
// Small deterministic helpers

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = ReturnType<typeof mulberry32>;

const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
const between = (random: Random, min: number, max: number) => min + Math.floor(random() * (max - min + 1));

/** Saskatchewan does not observe daylight saving: local time is always UTC-6. */
const REGINA_OFFSET_HOURS = 6;

function regina(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour + REGINA_OFFSET_HOURS, minute));
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
const DIGITS = "0123456789";
const CONFIRMATION_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function chars(random: Random, alphabet: string, count: number): string {
  let out = "";
  for (let i = 0; i < count; i++) out += alphabet[Math.floor(random() * alphabet.length)];
  return out;
}

/** Plate formats by province, roughly in the mix a Regina campus sees. */
function plate(random: Random): { plate: string; region: string } {
  const roll = random();
  if (roll < 0.74) return { plate: `${chars(random, DIGITS, 3)} ${chars(random, LETTERS, 3)}`, region: "SK" };
  if (roll < 0.86) return { plate: `${chars(random, LETTERS, 3)}-${chars(random, DIGITS, 4)}`, region: "AB" };
  if (roll < 0.94) return { plate: `${chars(random, LETTERS, 3)} ${chars(random, DIGITS, 3)}`, region: "MB" };
  if (roll < 0.98) return { plate: `${chars(random, LETTERS, 4)} ${chars(random, DIGITS, 3)}`, region: "ON" };
  return {
    plate: `${chars(random, DIGITS, 1)}${chars(random, LETTERS, 3)}${chars(random, DIGITS, 3)}`,
    region: "ND",
  };
}

// ---------------------------------------------------------------------------
// Organisation blueprints

interface CodeSpec {
  ref: string;
  description: string;
  type: PermitType;
  /** Typical permits per week outside events. */
  weekly: number;
  amountCents: number;
  lots: readonly string[];
  /** Multi-day permits: how many days, inclusive range. */
  days?: readonly [number, number];
  weekdaysOnly?: boolean;
}

interface DepartmentSpec {
  name: string;
  kind: DepartmentKind;
  contactName: string;
  contactEmail: string;
  ledger: { code: string; description: string; refs: CodeSpec[] }[];
}

interface EventSpec {
  name: string;
  host: string;
  ref: string;
  location: string;
  lots: readonly string[];
  /** Local date and start/end hours. */
  date: readonly [number, number, number];
  hours: readonly [number, number];
  days?: number;
  guests: number;
  amountCents: number;
}

interface OrganisationSpec {
  organisation: Organisation;
  seed: number;
  departments: DepartmentSpec[];
  events: EventSpec[];
}

const QVU_LOTS = ["Lot 3 (Kinesiology)", "Lot 9 East", "North Parkade", "Lot 15M", "Visitor Lot B"] as const;

const specs: OrganisationSpec[] = [
  {
    seed: 20261130,
    organisation: {
      id: "qvu-main",
      name: "Qu'Appelle Valley University",
      site: "Main campus",
      invoicePrefix: "QVU",
      timezone: "America/Regina",
      currency: "CAD",
      paymentTermsDays: 30,
      gstNumber: "84125 3307 RT0001",
      remitTo: "Parking Services, Qu'Appelle Valley University\n3737 Wascana Parkway\nRegina SK S4S 0A2",
    },
    departments: [
      {
        name: "Athletics",
        kind: "internal",
        contactName: "Marcus Delorme",
        contactEmail: "m.delorme@qvu.example.ca",
        ledger: [
          {
            code: "1-20410-6120",
            description: "Athletics, event operations",
            refs: [
              {
                ref: "ATH-RECRUIT",
                description: "Recruit and family visits",
                type: "daily_visitor",
                weekly: 6,
                amountCents: 1200,
                lots: ["Lot 3 (Kinesiology)"],
              },
              {
                ref: "ATH-OFFICIALS",
                description: "Game officials",
                type: "event",
                weekly: 3,
                amountCents: 1000,
                lots: ["Lot 3 (Kinesiology)"],
              },
            ],
          },
        ],
      },
      {
        name: "Admissions and Recruitment",
        kind: "internal",
        contactName: "Priya Raman",
        contactEmail: "admissions.finance@qvu.example.ca",
        ledger: [
          {
            code: "1-11020-6115",
            description: "Student recruitment, campus visits",
            refs: [
              {
                ref: "ADM-TOUR",
                description: "Campus tour guests",
                type: "daily_visitor",
                weekly: 22,
                amountCents: 750,
                lots: ["Visitor Lot B"],
                weekdaysOnly: true,
              },
            ],
          },
        ],
      },
      {
        name: "Conference and Event Services",
        kind: "internal",
        contactName: "Helen Sawchuk",
        contactEmail: "h.sawchuk@qvu.example.ca",
        ledger: [
          {
            code: "1-30500-6140",
            description: "Conference services, delegate parking",
            refs: [
              {
                ref: "CES-DELEGATE",
                description: "Conference delegates",
                type: "multi_day",
                weekly: 9,
                amountCents: 1150,
                lots: ["North Parkade"],
                days: [2, 4],
              },
            ],
          },
          {
            code: "1-30510-6140",
            description: "Room bookings, external clients",
            refs: [
              {
                ref: "CES-ROOMBOOK",
                description: "Room booking guests",
                type: "daily_visitor",
                weekly: 7,
                amountCents: 1200,
                lots: ["North Parkade", "Lot 9 East"],
              },
            ],
          },
        ],
      },
      {
        name: "Faculty of Engineering and Applied Science",
        kind: "internal",
        contactName: "Dr. Tomasz Wiebe",
        contactEmail: "engg.admin@qvu.example.ca",
        ledger: [
          {
            code: "1-42100-6115",
            description: "Engineering, visiting speakers and industry partners",
            refs: [
              {
                ref: "ENG-VISITOR",
                description: "Visiting speakers and partners",
                type: "daily_visitor",
                weekly: 5,
                amountCents: 1200,
                lots: ["Lot 9 East"],
                weekdaysOnly: true,
              },
            ],
          },
        ],
      },
      {
        name: "Facilities Management",
        kind: "internal",
        contactName: "Darren Kowalchuk",
        contactEmail: "fm.contracts@qvu.example.ca",
        ledger: [
          {
            code: "1-60200-7210",
            description: "Capital projects, contractor access",
            refs: [
              {
                ref: "FM-CONTRACTOR",
                description: "Contractors on capital projects",
                type: "contractor",
                weekly: 16,
                amountCents: 1475,
                lots: ["Lot 15M"],
                weekdaysOnly: true,
              },
            ],
          },
        ],
      },
      {
        name: "Alumni and Advancement",
        kind: "internal",
        contactName: "Colleen Fiddler",
        contactEmail: "alumni.events@qvu.example.ca",
        ledger: [
          {
            code: "1-80110-6130",
            description: "Alumni events and donor visits",
            refs: [
              {
                ref: "ALU-DONOR",
                description: "Donor and alumni guests",
                type: "daily_visitor",
                weekly: 2,
                amountCents: 1200,
                lots: ["Visitor Lot B"],
              },
            ],
          },
        ],
      },
      {
        name: "Prairie Robotics League",
        kind: "external",
        contactName: "Jenna Okafor",
        contactEmail: "treasurer@prairierobotics.example.org",
        ledger: [
          {
            code: "2-90010-4410",
            description: "External event parking revenue",
            refs: [],
          },
        ],
      },
      {
        name: "Northern Lights Volleyball Club",
        kind: "external",
        contactName: "Ray Lafontaine",
        contactEmail: "events@nlvolleyball.example.org",
        ledger: [
          {
            code: "2-90020-4410",
            description: "External tournament parking revenue",
            refs: [],
          },
        ],
      },
    ],
    events: [
      {
        name: "Coyotes Homecoming vs. Saskatoon",
        host: "Athletics",
        ref: "ATH-HOMECOMING",
        location: "Coyote Field",
        lots: QVU_LOTS,
        date: [2026, 9, 26],
        hours: [11, 18],
        guests: 96,
        amountCents: 1000,
      },
      {
        name: "Engineering Industry Career Fair",
        host: "Faculty of Engineering and Applied Science",
        ref: "ENG-CAREERFAIR",
        location: "Research and Innovation Centre",
        lots: ["Lot 9 East"],
        date: [2026, 10, 7],
        hours: [9, 16],
        guests: 38,
        amountCents: 1200,
      },
      {
        name: "Fall Open House",
        host: "Admissions and Recruitment",
        ref: "ADM-OPENHOUSE",
        location: "Campus-wide",
        lots: ["Visitor Lot B", "North Parkade"],
        date: [2026, 10, 17],
        hours: [9, 15],
        guests: 74,
        amountCents: 750,
      },
      {
        name: "Prairie Robotics League Regional Qualifier",
        host: "Prairie Robotics League",
        ref: "PRL-REGIONAL",
        location: "Kinesiology Building",
        lots: ["Lot 3 (Kinesiology)"],
        date: [2026, 11, 14],
        hours: [8, 18],
        guests: 41,
        amountCents: 1000,
      },
      {
        name: "Northern Lights U17 Volleyball Tournament",
        host: "Northern Lights Volleyball Club",
        ref: "NLV-U17",
        location: "Kinesiology Building",
        lots: ["Lot 3 (Kinesiology)", "North Parkade"],
        date: [2026, 11, 21],
        hours: [8, 19],
        days: 2,
        guests: 58,
        amountCents: 1000,
      },
      {
        name: "Fall Convocation",
        host: "Alumni and Advancement",
        ref: "ALU-CONVOCATION",
        location: "Centre for Performing Arts",
        lots: ["North Parkade", "Visitor Lot B", "Lot 9 East"],
        date: [2026, 10, 23],
        hours: [9, 17],
        guests: 112,
        amountCents: 1000,
      },
    ],
  },
  {
    seed: 4161,
    organisation: {
      id: "qvu-mj",
      name: "Qu'Appelle Valley University",
      site: "Moose Jaw campus",
      invoicePrefix: "QVM",
      timezone: "America/Regina",
      currency: "CAD",
      paymentTermsDays: 30,
      gstNumber: "84125 3307 RT0001",
      remitTo: "Parking Services, QVU Moose Jaw Campus\n600 Saskatchewan Street West\nMoose Jaw SK S6H 4R4",
    },
    departments: [
      {
        name: "Continuing Education",
        kind: "internal",
        contactName: "Gail Pederson",
        contactEmail: "coned.mj@qvu.example.ca",
        ledger: [
          {
            code: "1-51030-6115",
            description: "Continuing education, evening learners",
            refs: [
              {
                ref: "CE-EVENING",
                description: "Evening course learners",
                type: "daily_visitor",
                weekly: 8,
                amountCents: 600,
                lots: ["South Lot"],
                weekdaysOnly: true,
              },
            ],
          },
        ],
      },
      {
        name: "Campus Operations",
        kind: "internal",
        contactName: "Luc Bernier",
        contactEmail: "ops.mj@qvu.example.ca",
        ledger: [
          {
            code: "1-60900-7210",
            description: "Moose Jaw campus maintenance",
            refs: [
              {
                ref: "OPS-CONTRACTOR",
                description: "Maintenance contractors",
                type: "contractor",
                weekly: 3,
                amountCents: 1100,
                lots: ["Service Lot"],
                weekdaysOnly: true,
              },
            ],
          },
        ],
      },
    ],
    events: [],
  },
  {
    seed: 77,
    organisation: {
      id: "wrh",
      name: "Wascana Regional Hospital",
      site: "Visitor and staff parking",
      invoicePrefix: "WRH",
      timezone: "America/Regina",
      currency: "CAD",
      paymentTermsDays: 45,
      gstNumber: null,
      remitTo: "Accounts Receivable, Wascana Regional Hospital\n1440 14th Avenue\nRegina SK S4P 0W5",
    },
    departments: [
      {
        name: "Oncology Day Clinic",
        kind: "internal",
        contactName: "Nadia Haddad",
        contactEmail: "oncology.admin@wrh.example.ca",
        ledger: [
          {
            code: "7730-210-5520",
            description: "Patient support, validated parking",
            refs: [
              {
                ref: "ONC-PATIENT",
                description: "Patients in treatment",
                type: "daily_visitor",
                weekly: 11,
                amountCents: 850,
                lots: ["P1 Parkade"],
                weekdaysOnly: true,
              },
            ],
          },
        ],
      },
      {
        name: "Volunteer Services",
        kind: "internal",
        contactName: "Bev Tremblay",
        contactEmail: "volunteers@wrh.example.ca",
        ledger: [
          {
            code: "7710-105-5520",
            description: "Volunteer program",
            refs: [
              {
                ref: "VOL-SHIFT",
                description: "Volunteer shifts",
                type: "daily_visitor",
                weekly: 9,
                amountCents: 600,
                lots: ["P2 Surface Lot"],
              },
            ],
          },
        ],
      },
    ],
    events: [],
  },
];

// ---------------------------------------------------------------------------

const FIRST_DAY = regina(2026, 9, 1);
const LAST_DAY = regina(2026, 11, 29);

/** Builds the dataset. Pure: the same call always returns the same data. */
export function buildSampleData(): SampleDataset {
  const data: SampleDataset = {
    organisations: [],
    departments: [],
    ledgerCodes: [],
    referenceCodes: [],
    events: [],
    permits: [],
  };
  const usedConfirmations = new Set<string>();
  let departmentId = 0;
  let ledgerId = 0;
  let referenceId = 0;
  let eventId = 0;
  let permitId = 0;

  for (const spec of specs) {
    const random = mulberry32(spec.seed);
    const org = spec.organisation;
    data.organisations.push(org);

    const departmentsByName = new Map<string, Department>();
    const ledgerByDepartment = new Map<number, LedgerCode>();

    const addPermit = (
      fields: Omit<Permit, "id" | "organisationId" | "confirmationNumber" | "plate" | "region">,
    ) => {
      let confirmationNumber: string;
      do confirmationNumber = `${org.invoicePrefix.slice(0, 2)}${chars(random, CONFIRMATION_ALPHABET, 6)}`;
      while (usedConfirmations.has(confirmationNumber));
      usedConfirmations.add(confirmationNumber);
      data.permits.push({
        id: ++permitId,
        organisationId: org.id,
        confirmationNumber,
        ...plate(random),
        ...fields,
      });
    };

    const statusFor = (endsAt: Date) => {
      if (random() < 0.03) return "voided" as const;
      return endsAt.getTime() > SAMPLE_AS_OF.getTime() ? ("active" as const) : ("expired" as const);
    };

    for (const d of spec.departments) {
      const department: Department = {
        id: ++departmentId,
        organisationId: org.id,
        name: d.name,
        kind: d.kind,
        contactName: d.contactName,
        contactEmail: d.contactEmail,
      };
      data.departments.push(department);
      departmentsByName.set(d.name, department);

      for (const l of d.ledger) {
        const ledger: LedgerCode = {
          id: ++ledgerId,
          organisationId: org.id,
          departmentId: department.id,
          code: l.code,
          description: l.description,
        };
        data.ledgerCodes.push(ledger);
        if (!ledgerByDepartment.has(department.id)) ledgerByDepartment.set(department.id, ledger);

        for (const r of l.refs) {
          const reference: ReferenceCode = {
            id: ++referenceId,
            organisationId: org.id,
            ledgerCodeId: ledger.id,
            code: r.ref,
            description: r.description,
          };
          data.referenceCodes.push(reference);

          // Day-to-day permits: walk every day, draw a count around the weekly rate.
          for (let day = FIRST_DAY; day <= LAST_DAY; day = addDays(day, 1)) {
            const weekday = new Date(day.getTime() - REGINA_OFFSET_HOURS * 3_600_000).getUTCDay();
            const weekend = weekday === 0 || weekday === 6;
            if (r.weekdaysOnly && weekend) continue;
            const perDay = r.weekly / (r.weekdaysOnly ? 5 : 7);
            let count = Math.floor(perDay);
            if (random() < perDay - count) count++;
            for (let i = 0; i < count; i++) {
              const startHour = between(random, 7, 15);
              const startsAt = new Date(
                day.getTime() + startHour * 3_600_000 + between(random, 0, 3) * 900_000,
              );
              const days = r.days ? between(random, r.days[0], r.days[1]) : 1;
              const endsAt =
                days > 1
                  ? new Date(addDays(day, days - 1).getTime() + 22 * 3_600_000)
                  : new Date(startsAt.getTime() + between(random, 2, 9) * 3_600_000);
              addPermit({
                permitType: r.type,
                location: pick(random, r.lots),
                referenceCodeId: reference.id,
                eventId: null,
                startsAt,
                endsAt,
                amountCents: r.amountCents * days,
                status: statusFor(endsAt),
                invoiceId: null,
              });
            }
          }
        }
      }
    }

    for (const e of spec.events) {
      const host = departmentsByName.get(e.host);
      if (!host) throw new Error(`Unknown host department ${e.host}`);
      const ledger = ledgerByDepartment.get(host.id)!;
      const reference: ReferenceCode = {
        id: ++referenceId,
        organisationId: org.id,
        ledgerCodeId: ledger.id,
        code: e.ref,
        description: e.name,
      };
      data.referenceCodes.push(reference);

      const [y, m, d] = e.date;
      const days = e.days ?? 1;
      const event: ParkingEvent = {
        id: ++eventId,
        organisationId: org.id,
        departmentId: host.id,
        name: e.name,
        location: e.location,
        startsAt: regina(y, m, d, e.hours[0]),
        endsAt: regina(y, m, d + days - 1, e.hours[1]),
      };
      data.events.push(event);

      for (let i = 0; i < e.guests; i++) {
        const dayOffset = between(random, 0, days - 1);
        const startsAt = regina(y, m, d + dayOffset, e.hours[0] - 1, between(random, 0, 3) * 15);
        const endsAt = regina(y, m, d + dayOffset, e.hours[1]);
        addPermit({
          permitType: "event",
          location: pick(random, e.lots),
          referenceCodeId: reference.id,
          eventId: event.id,
          startsAt,
          endsAt,
          amountCents: e.amountCents,
          status: statusFor(endsAt),
          invoiceId: null,
        });
      }
    }
  }

  data.permits.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id - b.id);
  return data;
}
