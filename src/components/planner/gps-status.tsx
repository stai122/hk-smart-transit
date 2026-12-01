"use client";

import { GPS_COPY, failureMessage, gpsBadgeLabel, isPoorAccuracy } from "@/lib/maps/locate";
import type { LiveFailure, LiveFix } from "@/lib/maps/locate";

export function GpsStatus({
  fix,
  failure,
}: {
  fix: LiveFix | null;
  failure: LiveFailure | null;
}) {
  const poor = fix !== null && failure === null && isPoorAccuracy(fix.accuracyM);
  if (!fix && !failure) {
    return null;
  }
  return (
    <>
      {fix ? (
        <p className="gps-badge" data-accuracy-m={Math.round(fix.accuracyM)}>
          {gpsBadgeLabel(fix.accuracyM)}
        </p>
      ) : null}
      {failure ? (
        <p className="gps-warn" role="alert">
          {failureMessage(failure)}
        </p>
      ) : null}
      {poor ? (
        <p className="gps-warn" role="status">
          {GPS_COPY.poor}
        </p>
      ) : null}
    </>
  );
}
