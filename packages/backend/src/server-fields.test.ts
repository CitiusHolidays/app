/**
 * The new server fields (day plans, hotels, flights, contacts, office announcements, checklist,
 * feedback, destination information) are optional: an answer from an older server has none of them.
 * The answers below are checked against the types by `bun run typecheck`, which is what fails when a
 * new field stops being optional. All names and numbers are invented.
 */
import type { TripDetail } from "./customer";
import { customerApi, FEEDBACK_CATEGORIES } from "./customer";
import type { CommandCenter, TravellerRow } from "./types";

/** `getMyTrip` as the website answers it today. */
const oldTrip: TripDetail = {
  announcements: [],
  contacts: [],
  documents: [],
  me: { fullName: "Asha Example", groupCode: "K02", travellerId: "t_1" },
  minors: [],
  plan: { content: "Day 1: Arrive.", title: "Kashmir", updatedAt: 1, version: 4 },
  trip: {
    cover: { path: "/gallery/kashmir.webp", placeholder: "L00000" },
    destination: "Kashmir",
    groupName: "Example Dealers",
    jobCode: "JC-TEST-001",
    minorCount: 0,
    phase: "upcoming",
    role: "traveller",
    travelEndDate: null,
    travelStartDate: null,
    travellerName: "Asha Example",
    tripId: "jc_1",
  },
  updatedAt: 1,
};

const newTrip: TripDetail = {
  ...oldTrip,
  checklist: [
    { dueDate: null, id: "passport", kind: "citius", note: null, source: "passport", state: "done", title: "Passport", travellerId: "t_1", updatedAt: null },
    { dueDate: "2026-12-05", id: "c_1", kind: "traveller", note: "Warm ones", state: "todo", title: "Pack gloves", travellerId: "t_1", updatedAt: null },
  ],
  destinationInfo: {
    intro: "A valley.",
    sections: [
      { body: "", kind: "usefulWords", rows: [{ label: "Thank you", value: "Shukriya" }], title: "Useful words" },
      { body: "", kind: "places", places: [{ mapQuery: "Dal Lake", name: "Dal Lake" }], title: "Places" },
      // A kind added to the website after this build shipped.
      { body: "Snow boots can be hired.", kind: "snowGear", title: "Snow gear" },
    ],
    title: "Kashmir",
    tripNote: null,
    updatedAt: 2,
  },
  feedback: { closesAt: null, state: "open" },
  flights: [
    { airline: "Example Air", arriveTime: null, date: null, dateLabel: "9 Dec", departTime: "06:10", flightNumber: "EX 101", from: "DEL", id: "f_1", to: "SXR" },
  ],
  localContacts: [{ id: "lc_1", name: "Bina Example", phone: "+91 90000 00000", role: "Guide" }],
  plan: {
    changeNote: null,
    content: "Day 1 (2026-12-09): 08:30 Coaches leave.",
    days: [
      {
        date: "2026-12-09",
        day: 1,
        stops: [{ endTime: null, id: "s_1", mapPlace: null, meetingPoint: "Hotel lobby", note: null, place: "Coaches leave", time: "08:30" }],
        title: null,
      },
    ],
    scope: "group",
    title: "Kashmir",
    updatedAt: 2,
    version: 1,
  },
  stays: [
    { address: null, checkInDate: "2026-12-09", checkOutDate: null, city: "Srinagar", id: "h_1", mapPlace: null, name: "Example Hotel", note: null, phone: null },
  ],
  trip: { ...oldTrip.trip, cover: { focus: { x: 0.4, y: 0.6 }, height: 1200, path: "/trip-photo/a1.webp", placeholder: "L00000", width: 1800 } },
};

const oldCenter: Omit<CommandCenter, "jobCard"> = { destinationCover: null, proposal: null };
const newCenter: Omit<CommandCenter, "jobCard"> = {
  ...oldCenter,
  localContacts: [{ id: "lc_1", name: "Bina Example", phone: "+91 90000 00000", role: "Guide", shownToTravellers: false }],
  officeAnnouncements: [{ authorName: "Ops Person", body: "Bring gloves.", groupCode: null, id: "a_1", recipientCount: 38, sharedAt: 1 }],
  plans: [
    { content: "Day 1: Arrive.", groupCode: null, title: "Kashmir", travelBatchId: null, updatedAt: 1, version: 4 },
    { content: "Day 1: Arrive late.", groupCode: "K02", scope: "group", title: "Kashmir", travelBatchId: "tb_2", updatedAt: 2, version: 1 },
  ],
};

const oldRow: TravellerRow = {
  callingStatus: "Pending",
  cancellation: false,
  contactNo: "",
  fullName: "Chand Example",
  guestType: "Client",
  id: "t_2",
  jobCardId: "jc_1",
  lastMinuteDrop: false,
  passportStatus: "Pending",
  travelBatchCode: "K02",
  travelBatchId: "tb_2",
  visaStatus: "Pending",
};
const newRow: TravellerRow = { ...oldRow, guardians: [{ fullName: "Asha Example", id: "t_1" }], isMinor: true };

describe("new server fields", () => {
  it("are absent from an older server's answers, which still satisfy the types", () => {
    for (const key of ["checklist", "destinationInfo", "feedback", "flights", "localContacts", "stays"] as const) {
      expect(oldTrip[key]).toBeUndefined();
      expect(newTrip[key]).toBeDefined();
    }
    for (const key of ["localContacts", "officeAnnouncements", "plans"] as const) {
      expect(oldCenter[key]).toBeUndefined();
      expect(newCenter[key]).toBeDefined();
    }
    expect(oldRow.isMinor).toBeUndefined();
    expect({ ...newRow, isMinor: null } satisfies TravellerRow).toMatchObject({ guardians: [{ id: "t_1" }] });
  });

  it("read a section of an unknown kind like any other", () => {
    expect(newTrip.destinationInfo?.sections.map((section) => section.kind)).toEqual(["usefulWords", "places", "snowGear"]);
  });

  it("name the two new mutations as the website does", () => {
    const path = (spec: { kind: string; module: string; name: string }) => `${spec.kind} ${spec.module}:${spec.name}`;
    expect(path(customerApi.setMyChecklistItem)).toBe("mutation customerApp:setMyChecklistItem");
    expect(path(customerApi.sendFeedback)).toBe("mutation customerTripFeedback:send");
    expect([...FEEDBACK_CATEGORIES].sort()).toEqual(["food", "hotel", "improvements", "itinerary", "overall", "whatWentWell"]);
  });
});
