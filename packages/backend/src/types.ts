/**
 * Hand-written shapes for the fields Citius Connect reads. The server returns more fields than
 * these; the app maps each response to its own model before caching anything, so a field that
 * is not named here never reaches the device store.
 */

export interface PaginationOpts {
  cursor: string | null;
  numItems: number;
}

export interface PaginationResult<Row> {
  continueCursor: string;
  isDone: boolean;
  page: Row[];
}

export interface IdResult {
  id: string;
}

export interface PortalAccess {
  allowed: boolean;
  email: string;
  name: string;
  permissions: string[];
  reason?: "UNAUTHENTICATED" | "NOT_STAFF";
  roles: string[];
  staffId?: string;
}

export interface JobCardRow {
  clientName: string;
  confirmedPax: number;
  destination: string;
  id: string;
  jobCode: string;
  operationsOwnerName: string;
  status: string;
  ticketingOwnerName: string;
  tourManagerName: string;
  travelBatchCount: number;
  travelEndDate: string;
  travelStartDate: string;
  updatedAt: string;
}

/** A destination photo on the website: its path and the BlurHash shown before any byte loads. */
export interface DestinationPhoto {
  /**
   * What must stay in view, as shares of the photo from its top left (0 to 1). Missing from an older
   * server and from photos nobody has marked yet: crop from the centre. It is a point in the photo,
   * not a CSS or expo-image percent position.
   */
  focus?: { x: number; y: number };
  height?: number;
  path: string;
  placeholder: string;
  width?: number;
}

/** One stop of a day plan. Times are "HH:MM", local time at the place. */
export interface PlanStop {
  endTime: string | null;
  /** Stays the same across plan versions while the stop does. */
  id: string;
  /** Words for a maps search; null: offer no map. */
  mapPlace: string | null;
  meetingPoint: string | null;
  note: string | null;
  /** What happens or where: "Gulmarg gondola to Kongdoori". */
  place: string;
  time: string | null;
}

export interface PlanDay {
  /** "YYYY-MM-DD" */
  date: string | null;
  /** From 1. */
  day: number;
  stops: PlanStop[];
  title: string | null;
}

/** A published plan: the trip's, or one Travel Batch's. Drafts are never sent. */
export interface TripPlan {
  /** What changed in this version; null for the first. Missing from an older server. */
  changeNote?: string | null;
  /** The whole plan as text, one line per day. Always sent. */
  content: string;
  /** Missing from an older server and from older plans: read `content`. */
  days?: PlanDay[];
  /** "group": the plan of the traveller's own Travel Batch. */
  scope?: "trip" | "group";
  title: string;
  updatedAt: number;
  /**
   * Counts per plan (trip or batch). It can go down when a group returns to the trip's plan, so a
   * lower version is never older data.
   */
  version: number;
}

/** A plan as Connect gets it: which group it is for, or null for the trip's. */
export interface StaffTripPlan extends TripPlan {
  groupCode: string | null;
  travelBatchId: string | null;
}

/** Someone at the destination a traveller can call. */
export interface LocalContact {
  id: string;
  name: string;
  phone: string;
  role: string;
}

export interface StaffLocalContact extends LocalContact {
  shownToTravellers: boolean;
}

/** An announcement the office sent. Connect cannot edit it or mark it seen. */
export interface OfficeAnnouncement {
  authorName: string;
  body: string;
  groupCode: string | null;
  id: string;
  /** Counts only the travellers in the caller's groups. */
  recipientCount: number;
  sharedAt: number;
}

/** Every optional field is missing from an older server. */
export interface CommandCenter {
  /**
   * The trip's destination photo on the website, or null when none matches. Optional so a client
   * still reads a server from before the field existed.
   */
  destinationCover?: DestinationPhoto | null;
  jobCard: JobCardRow;
  /** All of the trip's local contacts, with whether travellers see each one. */
  localContacts?: StaffLocalContact[];
  /** Newest first, at most 50. Sent only with `surface: "connect"`. */
  officeAnnouncements?: OfficeAnnouncement[];
  /** The trip's plan and those of the caller's own groups. */
  plans?: StaffTripPlan[];
  /** Null when the Job Card has no linked proposal, even when `plans` has a plan. */
  proposal: {
    itinerarySummary: string;
    proposalCode: string;
  } | null;
}

export interface TravelBatchRow {
  batchCode: string;
  batchReference: string;
  confirmedPax: number;
  destination: string;
  id: string;
  jobCardId: string;
  travelEndDate: string;
  travelStartDate: string;
}

export interface TravellerRow {
  callingStatus: string;
  cancellation: boolean;
  contactNo: string;
  fullName: string;
  /** A minor's guardians on the trip, at most two. Missing from an older server. */
  guardians?: { fullName: string; id: string }[];
  guestType: string;
  id: string;
  /** Null when the office has not recorded it. Missing from an older server. */
  isMinor?: boolean | null;
  jobCardId: string;
  lastMinuteDrop: boolean;
  passportStatus: string;
  travelBatchCode: string;
  travelBatchId: string;
  visaStatus: string;
}

export interface TourManagerRow {
  id: string;
  jobCardId: string | null;
  name: string;
  phone: string;
  reportingInstructions: string;
  status: string;
  travelBatchId: string | null;
}

export interface ExpenseRow {
  amount: number;
  approvalStatus: string;
  category: string;
  createdAt: string;
  currency: string;
  expenseDate: string;
  id: string;
  jobCardId: string | null;
  jobCode: string;
  managerReviewStatus: string;
  notes: string;
  particulars: string;
  proofAttachment: unknown;
  submittedForApprovalAt: string | null;
}

export interface CreateExpenseArgs {
  [key: string]: unknown;
  amount: number;
  category: string;
  currency: ExpenseCurrency;
  expenseDate: string;
  jobCardId: string;
  notes?: string;
  /**
   * The outbox item's own id. The server returns the first expense for the same author and ref,
   * so a create that is sent twice files once.
   */
  clientRef?: string;
  paidBy: string;
  particulars?: string;
}

/** `crm/expenseAttachments:startProofUpload`. The same person, expense and file get the same upload back. */
export interface StartProofUploadArgs {
  [key: string]: unknown;
  expenseId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  /** The receipt the person agreed to replace, from an earlier `hasReceipt`. */
  replaces?: string;
  /** 64 lower-case hex digits, of the whole file. */
  sha256: string;
}

/** The expense has another receipt, which the person must agree to replace first. */
export interface HasReceipt {
  attachmentId: string;
  state: "hasReceipt";
}

export type StartedPartUpload =
  | { expiresAt: number; missingParts: number[]; partBytes: number; state: "open"; uploadId: string }
  | { state: "finished" }
  | HasReceipt;

export type FinishedPartUpload =
  | { missingParts: number[]; state: "incomplete" }
  | { state: "damaged" }
  | { state: "finished" }
  | HasReceipt;

/** On the Convex site address: one part of an upload as raw bytes, with the Convex token as bearer. */
export const UPLOAD_PART_PATH = "/upload-part";
export const UPLOAD_ID_HEADER = "X-Upload-Id";
export const UPLOAD_PART_HEADER = "X-Upload-Part";

/** The largest file the server joins from parts. A larger one goes whole. */
export const MAX_PART_UPLOAD_BYTES = 8 * 1024 * 1024;

/** What the server says about an upload in parts, word for word. */
export const PART_UPLOAD_ERRORS = {
  conflict: "UPLOAD_PART_CONFLICT",
  invalid: "UPLOAD_PART_INVALID",
  limit: "UPLOAD_LIMIT_REACHED",
  notFound: "UPLOAD_NOT_FOUND",
  tooLarge: "UPLOAD_TOO_LARGE_FOR_PARTS",
  unauthorized: "UNAUTHORIZED",
} as const;

export interface NotificationRow {
  body: string;
  createdAt: string;
  entityId: string;
  entityType: string;
  id: string;
  readAt: string | null;
  title: string;
}

/** Answer to a field sync push. `applied` is false when the server holds a newer copy. */
export interface FieldPushResult {
  applied: boolean;
  id: string;
  /** How many of the pushed traveller ids the server dropped (outside the group, unknown or deleted). */
  ignoredTravellerIds: number;
}

/** One headcount stop as the phone has it. Ids are 1 to 128 of `A-Z a-z 0-9 . : - _`. */
export type HeadcountStopArgs = {
  clientStopId: string;
  /** The phone's clock when this state of the stop was made. */
  clientUpdatedAt?: number;
  /** The tour manager's local day, YYYY-MM-DD. */
  day: string;
  jobCardId: string;
  label: string;
  presentTravellerIds: string[];
  startedAt: number;
  /** Without it the stop covers the tour manager's whole group. */
  travelBatchId?: string;
};

/** One shared announcement. Body and batch are fixed once recorded; `seenByTravellerIds` updates. */
export type AnnouncementArgs = {
  /**
   * "trip": sent to the whole trip. The server keeps it only from a whole-Job-Card grant, with no
   * Travel Batch and every travelling traveller a recipient; the customer app shows organizers
   * only these (website ADR 0020).
   */
  audience?: "trip";
  body: string;
  clientAnnouncementId: string;
  clientUpdatedAt?: number;
  jobCardId: string;
  recipientTravellerIds: string[];
  seenByTravellerIds: string[];
  sharedAt: number;
  travelBatchId?: string;
};

/** Passport availability for one traveller in the caller's group. Window times are ms. */
export interface FieldPassportRow {
  available: boolean;
  closesAt: number | null;
  hasPassportScan: boolean;
  /** The scan's file type ("image/jpeg", "application/pdf"), or null when there is no scan. */
  mimeType: string | null;
  opensAt: number | null;
  travellerId: string;
}

export interface FieldPassports {
  /** The zone the window is drawn in (the office's, "Asia/Kolkata"). */
  timeZone: string;
  travellers: FieldPassportRow[];
}

/**
 * One read of a traveller's passport scan. Asked for `variant: "preview"`, an image comes back as a
 * small JPEG (about 900 px, tens of KB) to show at once; a PDF or unreadable file answers
 * `{ variant: "none" }` and the app asks for the full file. A call without `variant` gets the
 * original shape, without the `variant` field.
 */
export type FieldPassportFile =
  | { bytes: ArrayBuffer; fileName: string; mimeType: string }
  | { bytes: ArrayBuffer; fileName: string; height?: number; mimeType: string; variant: "full"; width?: number }
  | {
      bytes: ArrayBuffer;
      fileName: string;
      fullMimeType: string;
      height: number;
      mimeType: string;
      variant: "preview";
      width: number;
    }
  | { variant: "none" };

/** Same lists as the website's portal constants; the contract test checks the currencies. */
export const EXPENSE_CURRENCIES = ["INR", "USD", "AED", "EUR", "THB", "SGD"] as const;
export type ExpenseCurrency = (typeof EXPENSE_CURRENCIES)[number];

export const EXPENSE_CATEGORIES = [
  "F&B",
  "Transport",
  "Hotel",
  "Activity",
  "Visa",
  "Tips",
  "Miscellaneous",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CALLING_STATUSES = ["Pending", "Done", "No response"] as const;

export const TOUR_MANAGER_ROLE = "Tour Manager";
