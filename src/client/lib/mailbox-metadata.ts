import type { Mailbox } from "../api";

type NoteUpdate = { note: string; version: number };
type NoteListener = (mailboxId: number, note: string) => void;

let version = 0;
const noteUpdates = new Map<number, NoteUpdate>();
const listeners = new Set<NoteListener>();

export function beginMailboxMetadataSession() {
  version += 1;
  noteUpdates.clear();
}

export function clearMailboxMetadata() {
  version += 1;
  noteUpdates.clear();
}

export function beginMailboxMetadataRequest() {
  return version;
}

export function reconcileMailboxMetadata(rows: Mailbox[], requestVersion: number) {
  return rows.map((row) => {
    const update = noteUpdates.get(row.id);
    return update && update.version > requestVersion ? { ...row, note: update.note } : row;
  });
}

export function commitMailboxNote(mailboxId: number, note: string) {
  version += 1;
  noteUpdates.set(mailboxId, { note, version });
  for (const listener of listeners) listener(mailboxId, note);
}

export function subscribeMailboxNotes(listener: NoteListener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
