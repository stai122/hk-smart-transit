"use client";

import { useCallback, useEffect, useState } from "react";

import {
  EMPTY_PLACE_MEMORY,
  PLACE_MEMORY_KEY,
  readPlaceMemory,
  rememberPlace,
  toggleBookmark,
  writePlaceMemory,
  type PlaceMemory,
} from "@/lib/places/memory";

export function usePlaceMemory(): {
  memory: PlaceMemory;
  remember: (place: { name: string; lat: number; lng: number }) => void;
  toggle: (place: { name: string; lat: number; lng: number }) => void;
} {
  const [memory, setMemory] = useState<PlaceMemory>(EMPTY_PLACE_MEMORY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stored = readPlaceMemory(window.localStorage.getItem(PLACE_MEMORY_KEY));
    queueMicrotask(() => {
      setMemory(stored);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }
    window.localStorage.setItem(PLACE_MEMORY_KEY, writePlaceMemory(memory));
  }, [memory, ready]);

  const remember = useCallback((place: { name: string; lat: number; lng: number }) => {
    setMemory((current) => rememberPlace(current, place, new Date().toISOString()));
  }, []);

  const toggle = useCallback((place: { name: string; lat: number; lng: number }) => {
    setMemory((current) => toggleBookmark(current, place, new Date().toISOString()));
  }, []);

  return { memory, remember, toggle };
}
