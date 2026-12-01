/**
 * Unified transit types for HK Smart Transit.
 * Import from `@/lib/types`.
 */

export {
  HK_TIMEZONE,
  HK_UTC_OFFSET,
  HURRY_TO_CATCH_SLACK_MIN,
  MTR_ENTRY_BUFFER_MIN,
  MTR_MAX_UPCOMING_TRAINS,
  TRAFFIC_LIGHT_BUFFER_MIN,
} from "./constants";

export type { HongKongTimezone } from "./constants";

export {
  GMB_REGIONS,
  MTR_FORK_TERMINALS,
  MTR_LINE_LABELS,
  MTR_LINES,
  OPERATORS,
  directionToKmbBound,
  kmbBoundToDirection,
  routeIdentityKey,
} from "./operators";

export type {
  BusDirection,
  CtbRouteIdentity,
  GmbRegion,
  GmbRouteIdentity,
  KmbRouteIdentity,
  LocalizedText,
  MtrDirection,
  MtrLineCode,
  MtrRouteIdentity,
  MtrServiceStatus,
  MultiOperatorRouteNumber,
  Operator,
  RouteIdentity,
} from "./operators";

export type { GeoPoint } from "./geo";

export type {
  EtaApiResponse,
  NearbyApiResponse,
  NearbyStop,
  OperatorError,
  OperatorNotice,
  RealtimeDeparture,
} from "./departure";

export type {
  PlanApiResponse,
  PlanLegGeometry,
  PlanOmitted,
  PlanRouteStop,
  PlanStopRole,
  PlannedJourney,
} from "./plan";

export { JOURNEY_TAGS } from "./journey";

export type {
  AssembleCatchableJourneyInput,
  BoardingCatchability,
  Catchability,
  CatchableJourneyLeg,
  CatchableJourneyResult,
  CatchableLegDraft,
  JourneyPlanRequest,
  JourneyTag,
  MtrLegDraft,
  MtrLegInfo,
  SurfaceLegDraft,
} from "./journey";

export { asMtrUpcomingTrains } from "./mtr";

export type {
  MtrDirectionBoard,
  MtrStationBoard,
  MtrTrainEta,
  MtrUpcomingTrains,
} from "./mtr";

export { formatHongKongIso } from "./time";

export { assembleCatchableJourney, assessCatchability } from "./catchability";
