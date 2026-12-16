import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mailbox } from "../src/client/api";
import {
  beginMailboxMetadataRequest,
  beginMailboxMetadataSession,
  commitMailboxNote,
  reconcileMailboxMetadata,
  subscribeMailboxNotes,
} from "../src/client/lib/mailbox-metadata";

const mailbox: Mailbox = {
  id: 7,
  address: "alpha@example.test",
  local_part: "alpha",
  domain: "example.test",
  group_id: 1,
  note: "旧备注",
  external_login: 0,
  email_send: 0,
  status: "active",
  created_at: "2026-01-01",
};

describe("mailbox metadata coordination", () => {
  beforeEach(() => beginMailboxMetadataSession());

  it("does not let a response started before a save restore the old note", () => {
    const oldRequest = beginMailboxMetadataRequest();
    commitMailboxNote(7, "新备注");
    expect(reconcileMailboxMetadata([mailbox], oldRequest)[0].note).toBe("新备注");
  });

  it("notifies the mailbox sidebar and resets overrides between sessions", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeMailboxNotes(listener);
    commitMailboxNote(7, "同步备注");
    expect(listener).toHaveBeenCalledWith(7, "同步备注");
    unsubscribe();
    beginMailboxMetadataSession();
    expect(reconcileMailboxMetadata([mailbox], beginMailboxMetadataRequest())[0].note).toBe("旧备注");
  });
});
