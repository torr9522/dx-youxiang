// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MailboxesPage } from "../src/client/pages/MailboxesPage";

const mailbox = {
  id: 7,
  address: "alpha@example.test",
  local_part: "alpha",
  domain: "example.test",
  group_id: 1,
  note: "",
  external_login: 0,
  email_send: 0,
  status: "active",
  created_at: "2026-01-01 00:00:00",
  unreadEmails: 1,
  totalEmails: 2,
};
const group = { id: 1, name: "dx", sort_order: 0, is_system_default: 1, mailbox_count: 2, created_at: "2026-01-01", updated_at: "2026-01-01" };
const secondMailbox = { ...mailbox, id: 8, address: "beta@example.test", local_part: "beta", unreadEmails: 0, totalEmails: 0 };

function json(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } }));
}

describe("mailbox management", () => {
  let mailboxRows = [mailbox, secondMailbox];
  const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("/api/mailboxes?stats=1")) {
      const search = new URL(url, "https://mail.example.test").searchParams.get("search")?.toLocaleLowerCase() ?? "";
      return json(mailboxRows.filter((row) => !search || row.address.toLocaleLowerCase().includes(search) || row.note.toLocaleLowerCase().includes(search)));
    }
    if (url === "/api/mailbox-groups") return json([group]);
    if (url === "/api/domains") return json([{ id: 2, name: "example.test", is_default: 1, enabled: 1 }]);
    if (url === "/api/mailboxes/7/external-login" && init?.method === "PATCH") return Promise.resolve(new Response(null, { status: 204 }));
    if (url === "/api/mailboxes/7/password" && init?.method === "POST") return Promise.resolve(new Response(null, { status: 204 }));
    if (url === "/api/mailboxes/7" && init?.method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
    if (url === "/api/mailboxes/8" && init?.method === "DELETE") return json({ error: "邮件核心操作失败" }, 502);
    if (url === "/api/mailboxes/7/note" && init?.method === "PATCH") {
      const input = JSON.parse(String(init.body)) as { note: string };
      if (input.note === "触发失败") return json({ error: "备注保存失败" }, 503);
      const note = input.note.trim();
      mailboxRows = mailboxRows.map((row) => row.id === 7 ? { ...row, note } : row);
      return json(mailboxRows.find((row) => row.id === 7));
    }
    if (url === "/api/mailboxes/bulk" && init?.method === "POST") return json({ total: 10, succeeded: 10, skippedExisting: 0, duplicates: 0, failed: 0, results: [] }, 207);
    if (url === "/api/mailboxes/bulk-delete" && init?.method === "POST") {
      const ids = (JSON.parse(String(init.body)) as { ids: number[] }).ids;
      const results = ids.map((id) => id === 8
        ? { id, address: secondMailbox.address, status: "failed", reason: "邮件核心操作失败" }
        : { id, address: mailbox.address, status: "deleted" });
      return json({ total: ids.length, deleted: results.filter((item) => item.status === "deleted").length, failed: results.filter((item) => item.status === "failed").length, results }, 207);
    }
    throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${url}`);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mailboxRows = [mailbox, secondMailbox];
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("enables external login through the existing API with a six-character password", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);

    await user.click(screen.getAllByLabelText("开启外部登录")[0]);
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^独立密码/), "123456");
    await user.click(within(dialog).getByRole("button", { name: "设置密码并开启" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/7/external-login",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ enabled: true, password: "123456" }) }),
    ));
  });

  it("shows 添加备注 and edits, trims, searches and clears a note from the desktop cell", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    const addButtons = screen.getAllByRole("button", { name: "添加备注" });
    await user.click(addButtons[0]);
    const input = screen.getByLabelText("编辑邮箱备注");
    await user.type(input, "  中文 Note #42  ");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/7/note",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ note: "  中文 Note #42  " }) }),
    ));
    expect((await screen.findAllByText("中文 Note #42")).length).toBeGreaterThan(0);

    const search = screen.getByPlaceholderText("搜索地址或备注");
    await user.type(search, "Note #42");
    await user.click(screen.getByRole("button", { name: "搜索" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("search=Note%20%2342"))).toBe(true));
    expect(screen.getAllByText(mailbox.address).length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole("button", { name: "中文 Note #42" })[0]);
    await user.clear(screen.getByLabelText("编辑邮箱备注"));
    await user.click(screen.getByLabelText("保存备注"));
    await waitFor(() => expect(screen.queryByText(mailbox.address)).toBeNull());
    await user.clear(search);
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect((await screen.findAllByRole("button", { name: "添加备注" })).length).toBeGreaterThan(0);
  });

  it("cancels with Escape and preserves the original note", async () => {
    const user = userEvent.setup();
    mailboxRows = [{ ...mailbox, note: "原备注" }, secondMailbox];
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText("原备注");
    await user.click(screen.getAllByRole("button", { name: "原备注" })[0]);
    const input = screen.getByLabelText("编辑邮箱备注");
    await user.clear(input);
    await user.type(input, "不应保存");
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("编辑邮箱备注")).toBeNull();
    expect(screen.getAllByText("原备注").length).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/mailboxes/7/note")).toBe(false);
  });

  it("keeps the original value on API failure and blocks duplicate submissions", async () => {
    const user = userEvent.setup();
    let resolveSave!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { resolveSave = resolve; });
    vi.stubGlobal("fetch", vi.fn((input: string | URL | Request, init?: RequestInit) => {
      if (String(input) === "/api/mailboxes/7/note" && init?.method === "PATCH") return pending;
      return fetchMock(input, init);
    }));
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    await user.click(screen.getAllByRole("button", { name: "添加备注" })[0]);
    await user.type(screen.getByLabelText("编辑邮箱备注"), "触发失败");
    const save = screen.getByLabelText("保存备注");
    await user.click(save);
    expect(save).toHaveProperty("disabled", true);
    await user.click(save);
    const calls = (fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === "/api/mailboxes/7/note" && init?.method === "PATCH");
    expect(calls).toHaveLength(1);
    resolveSave(new Response(JSON.stringify({ error: "备注保存失败" }), { status: 503, headers: { "content-type": "application/json" } }));
    expect((await screen.findByRole("alert")).textContent).toContain("备注保存失败");
    expect(screen.getAllByRole("button", { name: "添加备注" }).length).toBeGreaterThan(0);
  });

  it("uses the existing modal on mobile and renders HTML-like notes as plain text", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    const addButtons = screen.getAllByRole("button", { name: "添加备注" });
    await user.click(addButtons.at(-1)!);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("修改备注")).toBeTruthy();
    await user.type(within(dialog).getByLabelText("编辑邮箱备注"), "<img src=x onerror=alert(1)>");
    await user.click(within(dialog).getByRole("button", { name: "保存" }));
    expect((await screen.findAllByText("<img src=x onerror=alert(1)>")).length).toBeGreaterThan(0);
    expect(document.querySelector("img[src='x']")).toBeNull();
  });

  it("resets the independent password through the existing API", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);

    await user.click(screen.getAllByLabelText("重置密码")[0]);
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByPlaceholderText("新密码（至少 6 个字符）"), "aaaaaa");
    await user.click(within(dialog).getByRole("button", { name: "重置密码" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/7/password",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ password: "aaaaaa" }) }),
    ));
    expect(await within(dialog).findByText("密码已重置")).toBeTruthy();
  });

  it("truncates long mobile addresses while copying the complete value", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);

    const address = screen.getAllByText(mailbox.address).find((node) => node.className.includes("truncate"));
    expect(address?.className).toContain("min-w-0");
    await user.click(screen.getByLabelText(`复制 ${mailbox.address}`));
    expect(writeText).toHaveBeenCalledWith(mailbox.address);
    expect((await screen.findByRole("status")).textContent).toContain("邮箱地址已复制");
  });

  it("creates an inclusive numeric range and rejects invalid or oversized ranges", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    await user.click(screen.getByRole("button", { name: "批量创建" }));
    const dialog = screen.getByRole("dialog");
    const start = within(dialog).getByLabelText("起始编号");
    const end = within(dialog).getByLabelText("结束编号");
    expect(within(dialog).getByText("预计 10 个 / 上限 100")).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "开始创建" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/bulk",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ localParts: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"], groupId: 1 }) }),
    ));
    expect(await within(dialog).findByText("成功 10，已存在跳过 0，本批重复 0，失败 0")).toBeTruthy();

    await user.clear(start); await user.type(start, "20");
    await user.clear(end); await user.type(end, "10");
    expect(within(dialog).getByText("起始编号必须小于或等于结束编号")).toBeTruthy();
    await user.clear(start); await user.type(start, "abc");
    expect(within(dialog).getByText("起始编号和结束编号必须是非负整数")).toBeTruthy();
    await user.clear(start); await user.type(start, "1");
    await user.clear(end); await user.type(end, "101");
    expect(within(dialog).getByText("每次最多创建 100 个邮箱，请缩小范围")).toBeTruthy();
  });

  it("preserves manual rows across modes, removes only the selected row and ignores blanks", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    await user.click(screen.getByRole("button", { name: "批量创建" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "逐行自定义" }));
    await user.type(within(dialog).getByLabelText("邮箱前缀 1"), "first");
    await user.click(within(dialog).getByRole("button", { name: "添加一行" }));
    await user.type(within(dialog).getByLabelText("邮箱前缀 2"), "middle");
    await user.click(within(dialog).getByRole("button", { name: "添加一行" }));
    await user.type(within(dialog).getByLabelText("邮箱前缀 3"), "last");
    await user.click(within(dialog).getByRole("button", { name: "删除第 2 行" }));
    expect((within(dialog).getByLabelText("邮箱前缀 1") as HTMLInputElement).value).toBe("first");
    expect((within(dialog).getByLabelText("邮箱前缀 2") as HTMLInputElement).value).toBe("last");

    await user.click(within(dialog).getByRole("button", { name: "添加一行" }));
    await user.click(within(dialog).getByRole("button", { name: "范围创建" }));
    await user.click(within(dialog).getByRole("button", { name: "逐行自定义" }));
    expect((within(dialog).getByLabelText("邮箱前缀 1") as HTMLInputElement).value).toBe("first");
    await user.click(within(dialog).getByRole("button", { name: "开始创建" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/bulk",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ localParts: ["first", "last"], groupId: 1 }) }),
    ));
  });

  it("supports single, multiple, select-all and clear selection", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    await user.click(screen.getAllByLabelText(`选择 ${mailbox.address}`)[0]);
    expect(screen.getByText("已选择 1 个邮箱")).toBeTruthy();
    await user.click(screen.getAllByLabelText(`选择 ${secondMailbox.address}`)[0]);
    expect(screen.getByText("已选择 2 个邮箱")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "取消选择" }));
    expect(screen.queryByText(/已选择/)).toBeNull();
    await user.click(screen.getByLabelText("全选当前列表"));
    expect(screen.getByText("已选择 2 个邮箱")).toBeTruthy();
    await user.click(screen.getByLabelText("全选当前列表"));
    expect(screen.queryByText(/已选择/)).toBeNull();
  });

  it("uses one bulk confirmation and keeps failed ids available for retry", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);
    await user.click(screen.getByLabelText("全选当前列表"));
    await user.click(screen.getByRole("button", { name: "批量删除" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/确定删除选中的/)).toBeTruthy();
    expect(within(dialog).getByText("2", { selector: "strong" })).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "确定删除" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/bulk-delete",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ ids: [7, 8] }) }),
    ));
    expect(await within(dialog).findByText("成功删除 1，失败 1")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "重试失败项" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/bulk-delete",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ ids: [8] }) }),
    ));
  });

  it("uses a simple confirmation and calls the real deletion endpoint without an address body", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(mailbox.address);

    await user.click(screen.getAllByLabelText("删除邮箱")[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).getByText(mailbox.address)).toBeTruthy();
    const submit = within(dialog).getByRole("button", { name: "确定删除" });
    await user.click(submit);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/mailboxes/7",
      expect.objectContaining({ method: "DELETE" }),
    ));
    const deletionCall = fetchMock.mock.calls.find(([url, init]) => url === "/api/mailboxes/7" && init?.method === "DELETE");
    expect(deletionCall?.[1]?.body).toBeUndefined();
  });

  it("shows a real single-delete error without hiding the mailbox", async () => {
    const user = userEvent.setup();
    render(<MailboxesPage onMailbox={() => undefined} />);
    await screen.findAllByText(secondMailbox.address);
    await user.click(screen.getAllByLabelText("删除邮箱")[1]);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "确定删除" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("邮件核心操作失败");
    expect(screen.getAllByText(secondMailbox.address).length).toBeGreaterThan(0);
  });
});
