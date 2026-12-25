// Where someone is in their interview, kept in this tab so a refresh carries
// on from the same word. One interview at a time; storage can be unavailable,
// and then the room simply starts from its first question as before.
import { useState } from "react";

const KEY = "ic_room";

export function loadRoom(sessionId) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    return kept && kept.sessionId === sessionId ? kept.room : null;
  } catch {
    return null;
  }
}

export function saveRoom(sessionId, room) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ sessionId, room }));
  } catch {
    /* the room still has it in memory */
  }
}

export function clearRoom() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing was kept */
  }
}

/** useState that starts from what was kept, when something was. */
export function useKept(kept, name, fallback) {
  return useState(kept && kept[name] !== undefined ? kept[name] : fallback);
}
