"use client";

import { ArrowLeft, PersonSimpleWalk } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";

import type { GeoPoint, PlannedJourney } from "@/lib/types";
import { formatWalkMinutes } from "@/lib/maps/navigate";

import { EtaRow, etaWarningFromTags } from "./eta-row";
import { placeName } from "./place";
import { journeyTimeline } from "./selection";
import { StopTimeline } from "./stop-timeline";
import { WarningList } from "./warnings";

interface DepartureScreenProps {
  item: PlannedJourney | null;
  generatedAt: string | null;
  refreshing: boolean;
  sample: boolean;
  missing: boolean;
  navigateFrom: GeoPoint | null;
  selectedStopId?: string | null;
  onBack: () => void;
  onHighlightStop?: (id: string) => void;
}

function freshness(refreshing: boolean, updated: string): string {
  if (refreshing) {
    return "正在更新班次。";
  }
  if (updated) {
    return `每 30 秒更新。已更新 ${updated}。`;
  }
  return "每 30 秒更新。";
}

function clock(iso: string): string {
  return /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? "";
}

export function DepartureScreen({
  item,
  generatedAt,
  refreshing,
  sample,
  missing,
  navigateFrom,
  selectedStopId = null,
  onBack,
  onHighlightStop,
}: DepartureScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const journeyId = item?.journey.id ?? "none";
  useEffect(() => {
    headingRef.current?.focus();
  }, [journeyId]);

  const leg = item?.journey.legs[0];
  const board = item?.geometry[0];
  const nextLeg = item?.journey.legs[1];
  const boardName = board ? placeName(board.boardName) : "車站";
  const destination = leg ? placeName(leg.destinationLabel) || placeName(board?.alightName) : "";
  const updated = generatedAt ? clock(generatedAt) : "";
  const stopId = leg && board ? `${leg.operator}:${board.boardStopId}` : null;
  const stops = item ? journeyTimeline(item) : [];

  return (
    <div className="departure">
      <button type="button" className="choice choice-quiet back-trip" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        返回班次
      </button>
      {leg && item && board ? (
        <>
          <h2 ref={headingRef} tabIndex={-1} className="sr-only">
            往 {destination || boardName}，{formatWalkMinutes(leg.catchableEtaMin)}後開出
          </h2>
          <EtaRow
            operator={leg.operator}
            route={leg.route}
            destination={destination || boardName}
            stopName={boardName}
            etaMin={leg.catchableEtaMin}
            signal={sample ? "sample" : "live"}
            warning={etaWarningFromTags(leg.tags)}
          />
          {nextLeg ? (
            <EtaRow
              operator={nextLeg.operator}
              route={nextLeg.route}
              destination={placeName(nextLeg.destinationLabel) || "轉車"}
              stopName="轉車"
              etaMin={nextLeg.catchableEtaMin}
              signal={sample ? "sample" : "live"}
              warning={etaWarningFromTags(nextLeg.tags)}
            />
          ) : null}
          {sample ? <p className="status-row"><span className="status-pill status-pill-sample">樣本</span></p> : null}
          <p className="freshness" role="status" aria-atomic="true">
            {freshness(refreshing, updated)}
          </p>
          <p className="walk-line">
            <PersonSimpleWalk size={20} aria-hidden="true" />
            <span>
              {leg.operator === "MTR"
                ? `約 ${formatWalkMinutes(item.journey.walkToStopMin)} 到達${boardName}，包括前往月台的時間。`
                : `步行 ${formatWalkMinutes(item.journey.walkToStopMin)} 到${boardName}。`}
            </span>
          </p>
          <StopTimeline
            stops={stops}
            selectedId={selectedStopId ?? stopId}
            navigateFrom={navigateFrom}
            onSelect={(stop) => onHighlightStop?.(stop.id)}
          />
          <p className="walk-hint">地圖虛線是步行方向。前往會開啟 Google 地圖步行路線。</p>
          <WarningList tags={item.journey.tags} />
        </>
      ) : (
        <>
          <h2 ref={headingRef} tabIndex={-1} className="departure-title">
            {missing ? "這班車已經趕不及。" : "正在查看這班車。"}
          </h2>
          {missing ? (
            <p className="status">返回班次，查看仍趕得及的行程。</p>
          ) : null}
          <p className="freshness" role="status" aria-atomic="true">
            {freshness(refreshing, "")}
          </p>
        </>
      )}
    </div>
  );
}
