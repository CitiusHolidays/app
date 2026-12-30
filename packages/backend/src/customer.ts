import { define } from "./define";
import type { DestinationPhoto, LocalContact, PlanDay, PlanStop, TripPlan } from "./types";

/**
 * The customer app's whole API surface (`@citius/backend/customer`). It is a separate entry from
 * the staff list on purpose: the customer bundle imports only this file, so no staff function
 * name ships in it. Every read starts from the caller's own Journey Entitlements on the server
 * (website ADR 0020), so a trip id that is not the caller's returns nothing.
 *
 * The shapes below name only the fields the app reads; the app keeps no other field.
 */

/** Shapes the staff Command Center returns too. Types only: no staff code ships here. */
export type { DestinationPhoto, LocalContact, PlanDay, PlanStop, TripPlan };

export type TripPhase = "upcoming" | "ongoing" | "past";

export interface TripSummary {
  /** The destination's photo, or null when Citius has no sharp enough photo of it yet. */
  cover: DestinationPhoto | null;
  destination: string;
  /** The traveller's own Travel Batch code. Missing from trips an older build saved on the phone. */
  groupCode?: string | null;
  groupName: string;
  jobCode: string;
  minorCount: number;
  phase: TripPhase;
  role: "organizer" | "traveller";
  travelEndDate: string | null;
  travelStartDate: string | null;
  travellerName: string | null;
  tripId: string;
}

export type ConsentState = "granted" | "withdrawn" | "none";

/** One tap on "Give consent" or "Withdraw consent", as the server tells taps apart. */
export type ConsentChoice = {
  /** Random, made for each tap: 16 to 64 letters, digits, dashes or underscores. */
  requestId: string;
  /** The `consentTurn` on the screen at the tap. The choice counts only while that is still the turn. */
  seenTurn: number;
};

/** `outcome` is about the tap and is final. The rest is the state now; of two states, the higher `consentTurn` is newer. */
export interface ConsentAnswer {
  consent: ConsentState;
  consentTurn: number;
  outcome: "counted" | "not_counted";
}

/** A hotel for the whole trip or the traveller's own Travel Batch. Dates are "YYYY-MM-DD". */
export interface TripStay {
  address: string | null;
  checkInDate: string | null;
  checkOutDate: string | null;
  city: string | null;
  id: string;
  /** Words for a maps search; null: offer no map. */
  mapPlace: string | null;
  name: string;
  note: string | null;
  phone: string | null;
}

export interface TripFlight {
  airline: string;
  arriveTime: string | null;
  /** "YYYY-MM-DD" when the record holds a real date. */
  date: string | null;
  /** The date as the airline sheet wrote it, when it is not a real one. */
  dateLabel: string | null;
  departTime: string | null;
  flightNumber: string;
  from: string | null;
  id: string;
  to: string | null;
}

export type ChecklistState = "todo" | "done" | "not_needed";

/** One row for one traveller. `id` is unique per traveller only: key rows by `travellerId` and `id`. */
export interface ChecklistItem {
  /** "YYYY-MM-DD" */
  dueDate: string | null;
  id: string;
  /** Only "traveller" rows can be ticked. */
  kind: "citius" | "traveller";
  note: string | null;
  /** The document this row follows; missing for the others. */
  source?: "passport" | "visa" | "ticket";
  state: ChecklistState;
  title: string;
  travellerId: string;
  /** When the state was set; null for "todo" and for the passport, visa and ticket rows. */
  updatedAt: number | null;
}

export interface TripFeedbackStatus {
  closesAt: number | null;
  state: "closed" | "open" | "sent";
}

export type DestinationSectionKind =
  | "gettingAround"
  | "money"
  | "food"
  | "dressAndCustoms"
  | "plugsAndPhone"
  | "usefulWords"
  | "emergencyNumbers"
  | "places";

export interface DestinationSection {
  /** May be empty when the section has `places` or `rows`. */
  body: string;
  /** A kind this build does not know is shown as a plain section. */
  kind: DestinationSectionKind | (string & {});
  places?: { mapQuery: string; name: string }[];
  /**
   * Only on "usefulWords" (what to say, the local word) and "emergencyNumbers" (the service, its
   * number: remove spaces, dashes and brackets before dialling).
   */
  rows?: { label: string; value: string }[];
  title: string;
}

export interface DestinationInfo {
  intro: string;
  sections: DestinationSection[];
  title: string;
  /** What Operations added for this trip alone. */
  tripNote: string | null;
  updatedAt: number;
}

/**
 * Every optional field is missing from an older server and from trips an older build saved on the
 * phone. Missing means the screen looks as it did before the field existed.
 */
export interface TripDetail {
  announcements: { authorName: string; body: string; id: string; sharedAt: number }[];
  /**
   * The caller's rows first, then each minor's in their care. Missing: no list is published. Empty: a
   * list exists but the caller is not travelling (an organizer).
   */
  checklist?: ChecklistItem[];
  contacts: {
    id: string;
    name: string;
    phone: string | null;
    reportingInstructions: string | null;
    scope: "trip" | "group";
  }[];
  /** Missing: the trip has no published destination page. */
  destinationInfo?: DestinationInfo;
  /** The caller's row, then one per minor in their care. */
  documents: {
    fullName: string;
    isMinor: boolean;
    passportStatus: string | null;
    ticketStatus: string | null;
    travellerId: string;
    visaRequired: boolean;
    visaStatus: string | null;
  }[];
  feedback?: TripFeedbackStatus;
  /** Empty: nothing to show. */
  flights?: TripFlight[];
  /** Only those marked for travellers. `contacts` keeps tour managers only. */
  localContacts?: LocalContact[];
  me: { fullName: string; groupCode: string | null; travellerId: string } | null;
  minors: {
    consent: ConsentState;
    /** Goes up with every choice that counted or was closed. Send it back as it came. */
    consentTurn?: number;
    fullName: string;
    travellerId: string;
  }[];
  plan: TripPlan | null;
  /** Empty: nothing to show. */
  stays?: TripStay[];
  trip: TripSummary;
  updatedAt: number;
}

export type InvitePreview =
  | { status: "invalid" | "expired" | "used" }
  | { status: "claimed_by_you"; tripId: string }
  | {
      firstName: string;
      minors: { firstName: string; travellerId: string }[];
      status: "valid";
      trip: {
        cover: DestinationPhoto | null;
        destination: string;
        /**
         * The invited traveller's Travel Batch code. Optional: the website's `previewInvite` does
         * not send it yet, and the invite pass leaves the chip out until it does.
         */
        groupCode?: string | null;
        travelEndDate: string | null;
        travelStartDate: string | null;
      } | null;
    };

export interface CustomerProfile {
  email: string;
  name: string;
  phoneNumber: string;
}

export type DeletionEligibility =
  | null
  | { status: "staff_account" }
  | { status: "reauthentication_required" }
  | { reauthenticateBy: number; status: "ready" };

/** The guardian consent wording version the app shows; the server accepts only known versions. */
export const PARENTAL_CONSENT_TEXT_VERSION = "2026-11-07";

/** The header that carries the phone's sign-in secret when the app opens an email link. */
export const SIGN_IN_DEVICE_HEADER = "x-citius-sign-in-device";

/** The six boxes of the feedback form, in the server's names. */
export const FEEDBACK_CATEGORIES = [
  "overall",
  "whatWentWell",
  "improvements",
  "itinerary",
  "hotel",
  "food",
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

/** All six are sent as strings; at least one is not blank. */
export type FeedbackComments = Record<FeedbackCategory, string>;

/** The longest comment the server accepts, counted after trimming. */
export const FEEDBACK_COMMENT_MAX_LENGTH = 2000;

export interface FeedbackResult {
  photoCount: number;
  success: boolean;
}

/**
 * Feedback photos: one POST per photo to this path on EXPO_PUBLIC_CONVEX_SITE_URL, after
 * `sendFeedback`. The body is the file itself. A 201 answers `FeedbackResult`, anything else
 * `FeedbackPhotoError`. The same file sent again adds nothing.
 */
export const FEEDBACK_PHOTO_PATH = "/customer-app/feedback-photo";
export const FEEDBACK_PHOTO_LIMIT = 8;
/** 4 MB, read as the smaller 4,000,000 so a file at the limit is never refused. */
export const FEEDBACK_PHOTO_MAX_BYTES = 4_000_000;
/** HEIC is turned into JPEG on the phone first. */
export const FEEDBACK_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type FeedbackPhotoType = (typeof FEEDBACK_PHOTO_TYPES)[number];

export type FeedbackPhotoHeaders = {
  /** `Bearer <the Convex token>` */
  Authorization: string;
  "Content-Type": FeedbackPhotoType;
  /** The server reads a missing category as "overall". */
  "X-Feedback-Category"?: FeedbackCategory;
  /** The trip id. */
  "X-Feedback-Trip": string;
  /** `encodeURIComponent(name)` */
  "X-File-Name"?: string;
};

/** One of `CUSTOMER_ERRORS`, or on a 400 a sentence to show. */
export interface FeedbackPhotoError {
  error: string;
}

/**
 * A trip's map, cut out of our own map of the world. `askForTripMap` says which squares, `getTripMap` whether the piece is
 * there, and a GET to this path on EXPO_PUBLIC_CONVEX_SITE_URL, with `trip` and `key` in its query and
 * `Authorization: Bearer <the Convex token>`, answers with the file: 401 for a token that has run out, 404 when there is
 * nothing for this caller, 429 when this person has had all of the day's downloads, 503 for trouble that passes. The app takes the file apart in `features/map/piece-file.ts`.
 */
export const TRIP_MAP_PATH = "/customer/trip-map";

/** Error data the server throws (ConvexError) that the app turns into words. */
export const CUSTOMER_ERRORS = {
  accountDeleted: "ACCOUNT_DELETED",
  alreadyOnTrip: "TRIP_INVITE_ALREADY_ON_TRIP",
  /** The row cannot be ticked by this traveller: drop the tick and read the trip again. */
  checklistNotYours: "CHECKLIST_ITEM_NOT_YOURS",
  /** A malformed request id, or a turn the server never gave. */
  consentChoiceInvalid: "PARENTAL_CONSENT_CHOICE_INVALID",
  consentNotGuardian: "PARENTAL_CONSENT_NOT_GUARDIAN",
  /** The request id counted for another child or the other action. */
  consentRequestReused: "PARENTAL_CONSENT_REQUEST_REUSED",
  /** Giving only: the server no longer takes the wording this app shows. */
  consentTextVersion: "PARENTAL_CONSENT_TEXT_VERSION",
  deletionConfirmation: "ACCOUNT_DELETION_CONFIRMATION_REQUIRED",
  deletionReauth: "REAUTHENTICATION_REQUIRED",
  deletionStaff: "STAFF_ACCOUNT_DELETION_REFUSED",
  feedbackAlreadySent: "FEEDBACK_ALREADY_SENT",
  feedbackClosed: "FEEDBACK_CLOSED",
  /** Photo upload only: the comments go first. */
  feedbackNotSent: "FEEDBACK_NOT_SENT",
  feedbackNotYours: "FEEDBACK_NOT_YOURS",
  inviteInvalid: "TRIP_INVITE_INVALID",
  inviteMinor: "TRIP_INVITE_MINOR",
  unauthorized: "UNAUTHORIZED",
} as const;

/** The word the server expects before it deletes an account. */
export const ACCOUNT_DELETION_CONFIRMATION = "DELETE";

export const customerApi = {
  askForTripMap: define<"mutation", { heights?: string[]; tiles: string[]; tripId: string }, { key: string } | null>(
    "mutation",
    "customerTripMap",
    "ask",
    "the caller's own active entitlement; the list is checked and sorted, and the server makes the key; null when it is refused"
  ),
  claimInvite: define<
    "mutation",
    { consent?: { minorTravellerIds: string[]; textVersion: string }; token: string },
    { tripId: string }
  >(
    "mutation",
    "customerApp",
    "claimInvite",
    "signed in; single-use invite token (SHA-256 stored), pending and unexpired; adult Traveller not held by another account; consent only for minors naming the invited Traveller as guardian"
  ),
  closeParentalConsentChoice: define<
    "mutation",
    ConsentChoice & { minorTravellerId: string; tripId: string },
    ConsentAnswer
  >(
    "mutation",
    "customerApp",
    "closeParentalConsentChoice",
    "the caller's own grant, open or not; says whether the choice counted and refuses it from then on"
  ),
  deleteMyAccount: define<"mutation", { confirmation: string }, { deletedAt: number; reference: string; status: "deleted" }>(
    "mutation",
    "accountDeletion",
    "deleteMyAccount",
    "signed in; refuses staff logins; confirmation word; session signed in within the last 10 minutes (website ADR 0019)"
  ),
  ensureMyProfile: define<"mutation", Record<string, never>, CustomerProfile>(
    "mutation",
    "userProfiles",
    "ensureMyProfile",
    "signed in; links the canonical identity and creates or returns the caller's own profile"
  ),
  getMyAccountDeletionEligibility: define<"query", { referenceNow: number }, DeletionEligibility>(
    "query",
    "accountDeletion",
    "getMyAccountDeletionEligibility",
    "signed in; the caller's own login and session only"
  ),
  getMyProfile: define<"query", Record<string, never>, CustomerProfile | null>(
    "query",
    "userProfiles",
    "getMyProfile",
    "signed in; the caller's own profile only"
  ),
  getMyTrip: define<"query", { referenceNow: number; tripId: string }, TripDetail | null>(
    "query",
    "customerApp",
    "getMyTrip",
    "the caller's own active entitlement; Job Card app pilot on; own Traveller row and the minors naming it as guardian; status words only, no files or prices"
  ),
  getTripMap: define<"query", { key: string; tripId: string }, { bytes: number; version: string } | null>(
    "query",
    "customerTripMap",
    "get",
    "the caller's own active entitlement; null while there is no piece, and for anyone who may not see it"
  ),
  listMyTrips: define<"query", { referenceNow: number }, TripSummary[]>(
    "query",
    "customerApp",
    "listMyTrips",
    "the caller's own active entitlements; only Job Cards whose app pilot is on"
  ),
  previewInvite: define<"query", { referenceNow: number; token: string }, InvitePreview>(
    "query",
    "customerApp",
    "previewInvite",
    "holding the token; first names only; the trip only once its app pilot is on"
  ),
  sendFeedback: define<
    "mutation",
    {
      /**
       * Made once when the form opens and kept for retries: 1 to 128 letters, digits, dots, colons,
       * dashes or underscores.
       */
      clientFeedbackId: string;
      comments: FeedbackComments;
      tripId: string;
    },
    FeedbackResult
  >(
    "mutation",
    "customerTripFeedback",
    "send",
    "the caller's own trip and Traveller row, while feedback is open; one response each, replayed by clientFeedbackId; name and email come from the Traveller row"
  ),
  setMyChecklistItem: define<
    "mutation",
    { done: boolean; itemId: string; travellerId: string; tripId: string },
    { state: ChecklistState; updatedAt: number | null }
  >(
    "mutation",
    "customerApp",
    "setMyChecklistItem",
    "the caller's own open trip; a published traveller item, for the caller's row or a minor in their care; an item staff marked not needed stays so"
  ),
  setParentalConsent: define<
    "mutation",
    {
      action: "granted" | "withdrawn";
      /** Only for a server that sends `consentTurn`: an older one refuses the field. */
      choice?: ConsentChoice;
      minorTravellerId: string;
      textVersion: string;
      tripId: string;
    },
    /** Null without `choice`. */
    ConsentAnswer | null
  >(
    "mutation",
    "customerApp",
    "setParentalConsent",
    "the caller's own trip; the minor names the caller's Traveller row as a guardian; append-only record"
  ),
} as const;

export type CustomerApi = typeof customerApi;

/**
 * Functions built in website PRs that may land after this app. The contract test checks them only
 * once the website has them. Empty when every function is on the website. The app still shows
 * the support email if a deployment answers "Could not find public function".
 */
export const CUSTOMER_FUNCTIONS_PENDING_ON_WEBSITE = new Set<keyof CustomerApi>([
  "askForTripMap",
  "getTripMap",
  "sendFeedback",
  "setMyChecklistItem",
]);

export const customerFunctionManifest = (Object.keys(customerApi) as (keyof CustomerApi)[]).map((key) => ({
  key,
  kind: customerApi[key].kind,
  module: customerApi[key].module,
  name: customerApi[key].name,
  pendingOnWebsite: CUSTOMER_FUNCTIONS_PENDING_ON_WEBSITE.has(key),
  serverCheck: customerApi[key].serverCheck,
}));
