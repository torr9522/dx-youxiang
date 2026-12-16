import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Download, FileText, Forward, ImageIcon, Inbox, Languages, ListFilter, Mail, MailOpen, MailPlus, Paperclip, RefreshCw, Reply, ReplyAll, Search, Settings2, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { api, type Domain, type Mailbox, type MailboxGroup, type MailFolder, type MessageAction, type MessageActionResult, type MessageDetail, type MessageSummary } from "../api";
import { CreateMailboxDialog } from "../components/CreateMailboxDialog";
import { ComposeDialog } from "../components/ComposeDialog";
import { MailboxGroupsSidebar } from "../components/MailboxGroupsSidebar";
import { Modal } from "../components/Modal";
import { copyText } from "../lib/clipboard";
import { fetchMailRead, getMailReadCache, invalidateMailboxReadCache, mailReadKey } from "../lib/mail-read-cache";
import { beginMailboxMetadataRequest, reconcileMailboxMetadata, subscribeMailboxNotes } from "../lib/mailbox-metadata";

const PAGE_SIZE = 50;
type MessagePage = { list: MessageSummary[]; total: number; position: number };
type MobileStage = "mailboxes" | "messages" | "detail";
type ReadFilter = "all" | "unread" | "read";
type Folder = "inbox" | "sent" | "drafts" | "junk";
type ComposeMode = "compose" | "reply" | "replyAll" | "forward";
type MessageListStatus = "idle" | "loading" | "ready" | "error";

function messagesPath(mailboxId: number, position: number, query: string, field: string, read: ReadFilter, order: string, folder: Folder) {
  const params = new URLSearchParams({ q: query, field, read, order, folder, position: String(position), limit: String(PAGE_SIZE) });
  return `/api/mailboxes/${mailboxId}/messages?${params}`;
}

type TranslatedMessage = { html: string; plain: string; cached: boolean; partial: boolean };

type MailWorkspaceProps = {
  isAdmin?: boolean;
  initialMailboxId?: number;
  initialMessageId?: string;
  initialFolder?: "inbox" | "junk";
  onMailboxRoute?: (mailboxId: number) => void;
  onFolderRoute?: (mailboxId: number, folder: Folder) => void;
  onMessageRoute?: (mailboxId: number, emailId: string, folder: Folder) => void;
  onMessageListRoute?: (mailboxId: number, folder: Folder, replace?: boolean) => void;
  onInboxRoute?: () => void;
  onManage: () => void;
  onSettings?: () => void;
};

export function MailWorkspacePage({ isAdmin = true, initialMailboxId, initialMessageId, initialFolder = "inbox", onMailboxRoute, onFolderRoute, onMessageRoute, onMessageListRoute, onInboxRoute, onManage, onSettings }: MailWorkspaceProps) {
  const [mailboxes, setMailboxes] = useState<Mailbox[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [groups, setGroups] = useState<MailboxGroup[]>([]);
  const [mailboxSearch, setMailboxSearch] = useState("");
  const [selectedMailboxId, setSelectedMailboxId] = useState<number | null>(initialMailboxId ?? null);
  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [messageListStatus, setMessageListStatus] = useState<MessageListStatus>("idle");
  const [selectedMessage, setSelectedMessage] = useState<MessageDetail | null>(null);
  const [messageSearch, setMessageSearch] = useState("");
  const [searchField, setSearchField] = useState("text");
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");
  const [folder, setFolder] = useState<Folder>(initialFolder);
  const [pendingFolder, setPendingFolder] = useState<Folder | null>(null);
  const [pendingMailboxId, setPendingMailboxId] = useState<number | null>(null);
  const [folderStats, setFolderStats] = useState<MailFolder[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [actionBusy, setActionBusy] = useState(false);
  const [order] = useState("desc");
  const [position, setPosition] = useState(0);
  const [total, setTotal] = useState(0);
  const [mobileStage, setMobileStage] = useState<MobileStage>(initialMessageId ? "detail" : initialMailboxId ? "messages" : "mailboxes");
  const [createOpen, setCreateOpen] = useState(false);
  const [createGroupId, setCreateGroupId] = useState<number | undefined>();
  const [composeMode, setComposeMode] = useState<ComposeMode | null>(null);
  const [clientInfoOpen, setClientInfoOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showRemoteImages, setShowRemoteImages] = useState(false);
  const [remoteImageStatus, setRemoteImageStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [translatedMessage, setTranslatedMessage] = useState<TranslatedMessage | null>(null);
  const [translationMode, setTranslationMode] = useState<"original" | "translated">("original");
  const [translationLoading, setTranslationLoading] = useState(false);
  const [error, setError] = useState("");
  const [domainError, setDomainError] = useState("");
  const [toast, setToast] = useState("");
  const requestId = useRef(0);
  const folderRequestId = useRef(0);
  const detailRequestId = useRef(0);
  const routeReady = useRef(false);
  const appliedRoute = useRef("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const mailBodyRef = useRef<HTMLDivElement>(null);
  const messageScrollTop = useRef(0);
  const displayedListKey = useRef("");

  const fetchMailboxRows = async (path: string) => {
    const metadataVersion = beginMailboxMetadataRequest();
    return reconcileMailboxMetadata(await api<Mailbox[]>(path), metadataVersion);
  };

  const selectedMailbox = mailboxes.find((mailbox) => mailbox.id === selectedMailboxId) ?? null;
  const workspaceMailbox = mailboxes.find((mailbox) => mailbox.id === pendingMailboxId) ?? selectedMailbox;
  const canSendFromSelectedMailbox = pendingMailboxId === null && selectedMailbox?.email_send === 1;
  const junkStats = folderStats.find((item) => item.role === "junk");
  const supportsBulkActions = folder === "inbox" || folder === "junk";
  const allPageSelected = messages.length > 0 && messages.every((message) => selectedIds.has(message.id));
  const displayHtml = translationMode === "translated" && translatedMessage ? translatedMessage.html : selectedMessage?.html ?? "";
  const displayPlain = translationMode === "translated" && translatedMessage ? translatedMessage.plain : selectedMessage?.plain ?? "";

  const restoreMessageScroll = () => {
    window.requestAnimationFrame(() => {
      if (messageListRef.current) messageListRef.current.scrollTop = messageScrollTop.current;
    });
  };

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 1600);
  };

  const mergeCurrentMailboxStats = (mailboxId: number, stats: MailFolder[]) => {
    const inbox = stats.find((item) => item.role === "inbox");
    if (!inbox) return;
    setMailboxes((current) => current.map((row) => row.id === mailboxId
      ? { ...row, totalEmails: inbox.totalEmails, unreadEmails: inbox.unreadEmails }
      : row));
  };

  const loadFolderStats = async (mailboxId: number, force = false) => {
    const currentRequest = ++folderRequestId.current;
    const key = mailReadKey("folders", [mailboxId]);
    const cached = force ? null : getMailReadCache<MailFolder[]>(key);
    if (cached && currentRequest === folderRequestId.current) {
      setFolderStats(cached.value);
      mergeCurrentMailboxStats(mailboxId, cached.value);
    }
    try {
      const stats = await fetchMailRead(key, () => api<MailFolder[]>(`/api/mailboxes/${mailboxId}/folders`));
      if (currentRequest === folderRequestId.current) {
        setFolderStats(stats);
        mergeCurrentMailboxStats(mailboxId, stats);
      }
      return stats;
    } catch (caught) {
      if (currentRequest === folderRequestId.current) setError(`文件夹状态更新失败：${(caught as Error).message}`);
      return cached?.value;
    }
  };

  const loadMessages = async (mailboxId: number, nextPosition = 0, query = messageSearch, field = searchField, read = readFilter, nextOrder = order, nextFolder = folder, force = false) => {
    const currentRequest = ++requestId.current;
    const key = mailReadKey("list", [mailboxId, nextFolder, query, field, read, nextOrder, nextPosition, PAGE_SIZE]);
    const cached = force ? null : getMailReadCache<MessagePage>(key);
    const applyPage = (page: MessagePage) => {
      displayedListKey.current = key;
      setMessages(page.list);
      setTotal(page.total);
      setPosition(page.position);
      setFolder(nextFolder);
      setSelectedIds(new Set());
      setSelectedMessage(null);
      setTranslatedMessage(null);
      setTranslationMode("original");
      setMessageListStatus("ready");
    };
    if (cached) applyPage(cached.value);
    else {
      setMessageListStatus("loading");
      if (displayedListKey.current !== key) {
        displayedListKey.current = "";
        setMessages([]);
        setTotal(0);
      }
    }
    setError("");
    try {
      const page = await fetchMailRead(key, () => api<MessagePage>(messagesPath(mailboxId, nextPosition, query, field, read, nextOrder, nextFolder)));
      if (currentRequest !== requestId.current) return page;
      applyPage(page);
      setPendingFolder(null);
      return page;
    } catch (caught) {
      if (currentRequest === requestId.current) {
        setPendingFolder(null);
        setError(cached ? `邮件更新失败：${(caught as Error).message}` : (caught as Error).message);
        setMessageListStatus(cached ? "ready" : "error");
      }
      return undefined;
    }
  };

  const loadMessageDetail = async (mailboxId: number, emailId: string) => {
    const currentRequest = ++detailRequestId.current;
    const key = mailReadKey("detail", [mailboxId, emailId]);
    const cached = getMailReadCache<MessageDetail>(key);
    if (cached) {
      setSelectedMessage(cached.value);
      setMobileStage("detail");
    }
    setDetailLoading(!cached);
    setShowRemoteImages(false);
    setRemoteImageStatus("idle");
    setTranslatedMessage(null);
    setTranslationMode("original");
    setError("");
    try {
      const detail = await fetchMailRead(key, () => api<MessageDetail>(`/api/mailboxes/${mailboxId}/messages/${encodeURIComponent(emailId)}`));
      if (currentRequest !== detailRequestId.current) return detail;
      setSelectedMessage(detail);
      setMobileStage("detail");
      if (!detail.keywords?.["$seen"]) {
        await api(`/api/mailboxes/${mailboxId}/messages/${encodeURIComponent(emailId)}/read`, { method: "PATCH", body: JSON.stringify({ read: true }) });
        invalidateMailboxReadCache(mailboxId);
        const keywords = { ...detail.keywords, "$seen": true };
        setSelectedMessage((current) => current?.id === emailId ? { ...current, keywords } : current);
        setMessages((current) => current.map((item) => item.id === emailId ? { ...item, keywords: { ...item.keywords, "$seen": true } } : item));
        if (readFilter === "unread") {
          setMessages((current) => current.filter((item) => item.id !== emailId));
          setTotal((current) => Math.max(0, current - 1));
        }
        void loadFolderStats(mailboxId, true);
      }
      return detail;
    } catch (caught) {
      if (currentRequest !== detailRequestId.current) return;
      if (!cached) setSelectedMessage(null);
      setMobileStage("detail");
      setError(cached ? `邮件更新失败：${(caught as Error).message}` : (caught as Error).message);
    } finally {
      if (currentRequest === detailRequestId.current) setDetailLoading(false);
    }
  };

  const loadMailboxes = async (search = mailboxSearch, preferredId = selectedMailboxId) => {
    const rows = await fetchMailboxRows(`/api/mailboxes?stats=1&search=${encodeURIComponent(search)}`);
    setMailboxes(rows);
    const next = rows.find((row) => row.id === preferredId) ?? rows[0] ?? null;
    if (next && next.id !== selectedMailboxId) {
      setSelectedMailboxId(next.id);
      await Promise.all([loadMessages(next.id, 0, "", "text", "all", "desc", "inbox"), loadFolderStats(next.id)]);
    } else if (!next) {
      folderRequestId.current += 1;
      setSelectedMailboxId(null);
      setMessages([]);
      setTotal(0);
      setSelectedMessage(null);
      setFolderStats([]);
      setMessageListStatus("ready");
    }
    return rows;
  };

  const refreshMailboxOrganization = async (search = mailboxSearch, preferredId = selectedMailboxId) => {
    const [rows, groupRows] = await Promise.all([
      fetchMailboxRows(`/api/mailboxes?stats=0&search=${encodeURIComponent(search)}`),
      api<MailboxGroup[]>("/api/mailbox-groups"),
    ]);
    setGroups(groupRows);
    setMailboxes((current) => rows.map((row) => {
      const existing = current.find((candidate) => candidate.id === row.id);
      return existing ? { ...row, totalEmails: existing.totalEmails, unreadEmails: existing.unreadEmails } : row;
    }));
    const next = rows.find((row) => row.id === preferredId) ?? rows[0] ?? null;
    if (next && next.id !== selectedMailboxId) {
      if (selectedMailboxId && !rows.some((row) => row.id === selectedMailboxId)) invalidateMailboxReadCache(selectedMailboxId);
      setSelectedMailboxId(next.id);
      await Promise.all([loadMessages(next.id, 0, "", "text", "all", "desc", "inbox"), loadFolderStats(next.id)]);
    } else if (!next) {
      if (selectedMailboxId) invalidateMailboxReadCache(selectedMailboxId);
      setSelectedMailboxId(null);
      setMessages([]); setTotal(0); setSelectedMessage(null); setFolderStats([]); setMessageListStatus("ready");
    }
    return rows;
  };

  useEffect(() => {
    return subscribeMailboxNotes((mailboxId, note) => {
      setMailboxes((current) => current.map((row) => row.id === mailboxId ? { ...row, note } : row));
    });
  }, []);

  useEffect(() => {
    let active = true;
    if (isAdmin) {
      void api<MailboxGroup[]>("/api/mailbox-groups").then((rows) => {
        if (active) setGroups(rows);
      }).catch((caught) => {
        if (active) setError(`邮箱分组加载失败：${(caught as Error).message}`);
      });
      void api<Domain[]>("/api/domains").then((domainRows) => {
        if (!active) return;
        setDomains(domainRows);
        setDomainError("");
      }).catch((caught) => {
        if (active) setDomainError(`域名列表加载失败：${(caught as Error).message}`);
      });
    }
    void fetchMailboxRows("/api/mailboxes?stats=0&search=").then(async (rows) => {
      if (!active) return;
      setMailboxes(rows);
      const requested = initialMailboxId === undefined ? undefined : rows.find((row) => row.id === initialMailboxId);
      if (initialMailboxId !== undefined && !requested) {
        setSelectedMailboxId(initialMailboxId);
        setMessages([]);
        setTotal(0);
        setSelectedMessage(null);
        setMobileStage(initialMessageId ? "detail" : "messages");
        setError("邮箱不存在或已被删除");
        setMessageListStatus("error");
        appliedRoute.current = `${initialMailboxId}\0${initialFolder}\0${initialMessageId ?? ""}`;
        routeReady.current = true;
        return;
      }
      const next = requested ?? rows[0];
      if (next) {
        setSelectedMailboxId(next.id);
        await Promise.all([loadMessages(next.id, 0, "", "text", "all", "desc", initialFolder), loadFolderStats(next.id)]);
        if (initialMessageId) await loadMessageDetail(next.id, initialMessageId);
      } else {
        setMessageListStatus("ready");
      }
      appliedRoute.current = `${initialMailboxId ?? ""}\0${initialFolder}\0${initialMessageId ?? ""}`;
      routeReady.current = true;
      if (isAdmin) {
        void fetchMailboxRows("/api/mailboxes?stats=1&search=").then((statRows) => {
          if (!active) return;
          setMailboxes((current) => current.map((row) => {
            const stats = statRows.find((candidate) => candidate.id === row.id);
            return stats ? { ...row, totalEmails: stats.totalEmails, unreadEmails: stats.unreadEmails } : row;
          }));
        }).catch(() => undefined);
      }
    }).catch((caught) => active && setError((caught as Error).message));
    return () => { active = false; requestId.current += 1; folderRequestId.current += 1; detailRequestId.current += 1; };
    // Initial data is intentionally loaded once; later selection is user-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!routeReady.current) return;
    const routeKey = `${initialMailboxId ?? ""}\0${initialFolder}\0${initialMessageId ?? ""}`;
    if (appliedRoute.current === routeKey) return;
    appliedRoute.current = routeKey;
    queueMicrotask(() => {
      if (appliedRoute.current !== routeKey) return;
      if (initialMailboxId === undefined) {
        detailRequestId.current += 1;
        setSelectedMessage(null);
        setTranslatedMessage(null);
        setTranslationMode("original");
        setFolder(initialFolder);
        setMobileStage("mailboxes");
        return;
      }
      const mailbox = mailboxes.find((row) => row.id === initialMailboxId);
      if (!mailbox) {
        setSelectedMailboxId(initialMailboxId);
        setMessages([]);
        setTotal(0);
        setSelectedMessage(null);
        setMobileStage(initialMessageId ? "detail" : "messages");
        setError("邮箱不存在或已被删除");
        setMessageListStatus("error");
        return;
      }
      void (async () => {
        if (selectedMailboxId !== mailbox.id) {
          setSelectedMailboxId(mailbox.id);
          setMessageSearch("");
          setSearchField("text");
          setReadFilter("all");
          await Promise.all([loadMessages(mailbox.id, 0, "", "text", "all", "desc", initialFolder), loadFolderStats(mailbox.id)]);
        } else if (folder !== initialFolder) {
          setMessageSearch("");
          setSearchField("text");
          setReadFilter("all");
          await loadMessages(mailbox.id, 0, "", "text", "all", "desc", initialFolder);
        }
        if (appliedRoute.current !== routeKey) return;
        if (initialMessageId) await loadMessageDetail(mailbox.id, initialMessageId);
        else {
          detailRequestId.current += 1;
          setSelectedMessage(null);
          setTranslatedMessage(null);
          setTranslationMode("original");
          setMobileStage("messages");
          restoreMessageScroll();
        }
      })();
    });
    // Route changes are applied explicitly; loader functions intentionally retain current list state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMailboxId, initialMessageId, initialFolder, mailboxes.length]);

  const selectMailbox = async (mailbox: Mailbox) => {
    appliedRoute.current = `${mailbox.id}\0inbox\0`;
    onMailboxRoute?.(mailbox.id);
    setPendingMailboxId(mailbox.id);
    setSelectedMailboxId(mailbox.id);
    setMessageSearch("");
    setSearchField("text");
    setReadFilter("all");
    setPendingFolder("inbox");
    setComposeMode(null);
    setSelectedMessage(null);
    setTranslatedMessage(null);
    setTranslationMode("original");
    setMobileStage("messages");
    await Promise.all([loadMessages(mailbox.id, 0, "", "text", "all", "desc", "inbox"), loadFolderStats(mailbox.id)]);
    setPendingMailboxId(null);
  };

  const openMessage = async (message: MessageSummary) => {
    if (!selectedMailboxId) return;
    appliedRoute.current = `${selectedMailboxId}\0${folder}\0${message.id}`;
    onMessageRoute?.(selectedMailboxId, message.id, folder);
    await loadMessageDetail(selectedMailboxId, message.id);
  };

  const selectFolder = async (nextFolder: Folder) => {
    if (!selectedMailboxId) return;
    const routeFolder = nextFolder === "junk" ? "junk" : "inbox";
    appliedRoute.current = `${selectedMailboxId}\0${routeFolder}\0`;
    onFolderRoute?.(selectedMailboxId, nextFolder);
    setPendingFolder(nextFolder);
    setMessageSearch("");
    setSearchField("text");
    setReadFilter("all");
    setSelectedMessage(null);
    setTranslatedMessage(null);
    setTranslationMode("original");
    await loadMessages(selectedMailboxId, 0, "", "text", "all", "desc", nextFolder);
  };

  const refreshSelectedMailbox = async () => {
    if (!selectedMailboxId) return;
    const currentId = selectedMailboxId;
    await Promise.all([loadMessages(currentId, position, messageSearch, searchField, readFilter, order, folder, true), loadFolderStats(currentId, true)]);
  };

  useEffect(() => {
    const container = mailBodyRef.current;
    if (!container || !displayHtml) return;
    const fitOversizedTables = () => {
      for (const table of container.querySelectorAll<HTMLTableElement>("table:not([data-mail-responsive])")) {
        if (table.getBoundingClientRect().width > container.clientWidth) table.dataset.mailResponsive = "true";
      }
    };
    fitOversizedTables();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fitOversizedTables);
    observer.observe(container);
    return () => observer.disconnect();
  }, [selectedMessage?.id, displayHtml]);

  useEffect(() => {
    const container = mailBodyRef.current;
    if (!container || !displayHtml) return;
    const images = Array.from(container.querySelectorAll<HTMLImageElement>("img[data-remote-src]"));
    if (!showRemoteImages) {
      for (const image of images) {
        image.removeAttribute("src");
        image.dataset.remoteState = "blocked";
      }
      return;
    }
    if (!images.length) return;
    let pending = images.length;
    let failures = 0;
    let active = true;
    const completed = () => {
      pending -= 1;
      if (active && pending === 0) setRemoteImageStatus(failures ? "error" : "loaded");
    };
    const listeners = images.map((image) => {
      const loaded = () => { image.dataset.remoteState = "loaded"; completed(); };
      const failed = () => { failures += 1; image.dataset.remoteState = "error"; image.removeAttribute("src"); completed(); };
      image.dataset.remoteState = "loading";
      image.addEventListener("load", loaded, { once: true });
      image.addEventListener("error", failed, { once: true });
      image.src = image.dataset.remoteSrc!;
      return { image, loaded, failed };
    });
    return () => {
      active = false;
      for (const { image, loaded, failed } of listeners) {
        image.removeEventListener("load", loaded);
        image.removeEventListener("error", failed);
      }
    };
  }, [selectedMessage?.id, displayHtml, showRemoteImages]);

  const translateCurrentMessage = async () => {
    if (!selectedMailboxId || !selectedMessage) return;
    if (translatedMessage) { setTranslationMode("translated"); return; }
    setTranslationLoading(true);
    setError("");
    try {
      const translated = await api<TranslatedMessage>(`/api/mailboxes/${selectedMailboxId}/messages/${encodeURIComponent(selectedMessage.id)}/translate`, { method: "POST", body: "{}" });
      setTranslatedMessage(translated);
      setTranslationMode("translated");
    } catch (caught) { setError((caught as Error).message); }
    finally { setTranslationLoading(false); }
  };

  const markRead = async (read: boolean) => {
    if (!selectedMailboxId || !selectedMessage) return;
    await api(`/api/mailboxes/${selectedMailboxId}/messages/${encodeURIComponent(selectedMessage.id)}/read`, { method: "PATCH", body: JSON.stringify({ read }) });
    invalidateMailboxReadCache(selectedMailboxId);
    const keywords = { ...selectedMessage.keywords, "$seen": read };
    setSelectedMessage({ ...selectedMessage, keywords });
    setMessages((current) => current.map((item) => item.id === selectedMessage.id ? { ...item, keywords: { ...item.keywords, "$seen": read } } : item));
    if ((readFilter === "unread" && read) || (readFilter === "read" && !read)) {
      setMessages((current) => current.filter((item) => item.id !== selectedMessage.id));
      setTotal((current) => Math.max(0, current - 1));
    }
    void loadFolderStats(selectedMailboxId, true);
  };

  const returnToMessages = () => {
    if (selectedMailboxId) {
      appliedRoute.current = `${selectedMailboxId}\0${folder}\0`;
      onMessageListRoute?.(selectedMailboxId, folder, true);
    }
    setMobileStage("messages");
    restoreMessageScroll();
  };

  const runMessageAction = async (action: MessageAction, ids: string[]) => {
    if (!selectedMailboxId || !ids.length || actionBusy) return;
    if (action === "trash" && !window.confirm(`确认将选中的 ${ids.length} 封垃圾邮件移到废纸篓？`)) return;
    setActionBusy(true);
    setError("");
    try {
      const result = await api<MessageActionResult>(`/api/mailboxes/${selectedMailboxId}/messages/actions`, {
        method: "POST",
        body: JSON.stringify({ emailIds: ids, action }),
      });
      invalidateMailboxReadCache(selectedMailboxId);
      setSelectedIds(new Set());
      setSelectedMessage(null);
      setTranslatedMessage(null);
      setTranslationMode("original");
      setMobileStage("messages");
      appliedRoute.current = `${selectedMailboxId}\0${folder}\0`;
      onMessageListRoute?.(selectedMailboxId, folder, true);
      const nextPosition = position > 0 && result.succeeded >= messages.length ? Math.max(0, position - PAGE_SIZE) : position;
      await Promise.all([loadMessages(selectedMailboxId, nextPosition, messageSearch, searchField, readFilter, order, folder, true), loadFolderStats(selectedMailboxId, true)]);
      const label = action === "markSpam" ? "已标记为垃圾邮件" : action === "markNotSpam" ? "已恢复到收件箱" : "已移到废纸篓";
      showToast(result.failed ? `${label} ${result.succeeded} 封，失败 ${result.failed} 封` : `${label} ${result.succeeded} 封`);
      if (result.failed) setError(result.failures.map((failure) => failure.reason).join("；"));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const deleteMessage = async () => {
    if (!selectedMailboxId || !selectedMessage) return;
    if (folder === "junk") return void runMessageAction("trash", [selectedMessage.id]);
    if (!window.confirm("确认永久删除这封邮件？")) return;
    await api(`/api/mailboxes/${selectedMailboxId}/messages/${encodeURIComponent(selectedMessage.id)}`, { method: "DELETE" });
    invalidateMailboxReadCache(selectedMailboxId);
    setSelectedMessage(null);
    setTranslatedMessage(null);
    setTranslationMode("original");
    setMobileStage("messages");
    appliedRoute.current = `${selectedMailboxId}\0${folder}\0`;
    onMessageListRoute?.(selectedMailboxId, folder, true);
    await Promise.all([loadMessages(selectedMailboxId, position, messageSearch, searchField, readFilter, order, folder, true), loadFolderStats(selectedMailboxId, true)]);
  };

  return <div className="mail-workspace h-[calc(100dvh-57px)] min-h-[520px] bg-white">
    <section aria-label="邮箱列表" className={`${mobileStage === "mailboxes" ? "flex" : "hidden"} min-h-0 flex-col border-r border-slate-200 bg-slate-50 md:flex`}>
      <div className="border-b border-slate-200 px-3 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <div><h1 className="text-sm font-semibold text-slate-900">邮箱</h1><p className="mt-0.5 text-xs text-slate-500">{mailboxes.length} 个账户</p></div>
          {isAdmin && <button onClick={() => { setCreateGroupId(groups.find((group) => group.is_system_default)?.id); setCreateOpen(true); }} title="创建邮箱" aria-label="创建邮箱" className="focus-ring grid h-9 w-9 place-items-center rounded-md bg-blue-600 text-white hover:bg-blue-700"><MailPlus size={17} /></button>}
        </div>
        <form className="relative mt-3" onSubmit={(event) => { event.preventDefault(); void loadMailboxes(mailboxSearch); }}>
          <Search className="pointer-events-none absolute left-3 top-2.5 text-slate-400" size={16} />
          <input value={mailboxSearch} onChange={(event) => setMailboxSearch(event.target.value)} placeholder="搜索邮箱" aria-label="搜索邮箱" className="form-control h-9 w-full pl-9 pr-9 text-sm" />
          <button title="执行邮箱搜索" aria-label="执行邮箱搜索" className="focus-ring absolute right-1 top-1 grid h-7 w-7 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"><ChevronRight size={15} /></button>
        </form>
      </div>
      {domainError && <div role="status" className="mx-3 mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{domainError}</div>}
      {isAdmin ? groups.length > 0
        ? <MailboxGroupsSidebar
          groups={groups}
          mailboxes={mailboxes}
          selectedMailboxId={selectedMailboxId}
          pendingMailboxId={pendingMailboxId}
          onSelectMailbox={(mailbox) => void selectMailbox(mailbox)}
          onCopyMailbox={(address) => { void copyText(address).then(() => showToast("已复制")).catch((caught) => showToast((caught as Error).message)); }}
          onCreateMailbox={(groupId) => { setCreateGroupId(groupId); setCreateOpen(true); }}
          onChanged={async () => { await refreshMailboxOrganization(); }}
        />
        : <div className="min-h-0 flex-1 px-5 py-14 text-center text-sm text-slate-500">正在加载分组...</div>
        : <div className="min-h-0 flex-1 overflow-y-auto py-2">
          {mailboxes.map((mailbox) => <div key={mailbox.id} className={`group mx-2 mb-1 flex min-h-16 items-center rounded-md border ${mailbox.id === (pendingMailboxId ?? selectedMailboxId) ? "border-blue-200 bg-blue-50" : "border-transparent hover:border-slate-200 hover:bg-white"}`}>
            <button onClick={() => void selectMailbox(mailbox)} className="focus-ring min-w-0 flex-1 px-3 py-2.5 text-left"><span title={mailbox.address} className="block truncate text-sm font-medium text-slate-800">{mailbox.address}</span><span className="mt-1 block text-xs text-slate-500">{mailbox.totalEmails ?? "-"} 封</span></button>
          </div>)}
          {!mailboxes.length && <div className="px-5 py-14 text-center text-sm text-slate-500"><Inbox className="mx-auto mb-2 text-slate-300" size={28} />没有匹配的邮箱</div>}
        </div>}
      {isAdmin ? <div className="border-t border-slate-200 p-3"><button onClick={onManage} className="focus-ring flex h-10 w-full items-center justify-center gap-2 rounded-md text-sm text-slate-600 hover:bg-white hover:text-blue-700"><Settings2 size={16} />邮箱管理</button></div> : <div className="border-t border-slate-200 p-3"><button onClick={() => setClientInfoOpen(true)} className="focus-ring flex h-10 w-full items-center justify-center gap-2 rounded-md text-sm text-slate-600 hover:bg-white hover:text-blue-700"><Settings2 size={16} />邮件客户端设置</button></div>}
    </section>

    <section aria-label="邮件列表" className={`${mobileStage === "messages" ? "flex" : "hidden"} min-h-0 flex-col border-r border-slate-200 bg-white md:flex`}>
      <div className="border-b border-slate-200 px-4 pb-3 pt-3" aria-busy={messageListStatus === "loading" || pendingMailboxId !== null}>
        <div className="flex min-h-8 items-center gap-2">
          <button onClick={() => { appliedRoute.current = "\0"; onInboxRoute?.(); setMobileStage("mailboxes"); }} aria-label="返回邮箱列表" className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-slate-100 md:hidden"><ArrowLeft size={18} /></button>
          <div className="min-w-0 flex-1"><div title={workspaceMailbox?.address} className="truncate text-sm font-semibold text-slate-900">{workspaceMailbox?.address ?? "选择邮箱"}</div><div className="mt-0.5 text-xs text-slate-500">{messageListStatus === "loading" || pendingMailboxId !== null ? "正在更新..." : `${total} 封邮件`}</div></div>
          {canSendFromSelectedMailbox && <button title="写邮件" aria-label="写邮件" onClick={() => setComposeMode("compose")} className="focus-ring grid h-8 w-8 place-items-center rounded-md bg-blue-600 text-white hover:bg-blue-700"><MailPlus size={15} /></button>}
          {selectedMailboxId && <button title="刷新邮件" aria-label="刷新邮件" onClick={() => void refreshSelectedMailbox()} className="focus-ring grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700"><RefreshCw size={15} /></button>}
        </div>
        <div className="mt-3 grid grid-cols-2 rounded-md bg-slate-100 p-0.5 text-xs xl:grid-cols-4">{([['inbox','收件箱'],['sent','已发送'],['drafts','草稿'],['junk','垃圾邮件']] as const).map(([value, label]) => <button key={value} type="button" onClick={() => void selectFolder(value)} aria-pressed={(pendingFolder ?? folder) === value} className={`flex h-9 min-w-0 items-center justify-center gap-1 rounded px-1 ${(pendingFolder ?? folder) === value ? "bg-white font-medium text-blue-700 shadow-sm" : "text-slate-600"}`}>{value === "junk" && <ShieldAlert size={13} className="shrink-0" />}<span>{label}</span>{value === "junk" && Boolean(junkStats?.unreadEmails) && <span aria-label={`${junkStats?.unreadEmails} 封未读垃圾邮件`} className="min-w-4 shrink-0 rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 text-white">{junkStats?.unreadEmails}</span>}</button>)}</div>
        <form className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(event) => { event.preventDefault(); if (selectedMailboxId) void loadMessages(selectedMailboxId, 0); }}>
          <div className="relative min-w-0"><Search className="pointer-events-none absolute left-3 top-2.5 text-slate-400" size={16} /><input value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="搜索当前邮箱" aria-label="搜索当前邮箱" className="form-control h-9 w-full min-w-0 pl-9 pr-3 text-sm" /></div>
          <button aria-label="执行邮件搜索" className="btn-secondary focus-ring grid h-9 w-9 place-items-center p-0"><Search size={15} /></button>
          <div className="col-span-2 flex min-w-0 items-center justify-between gap-2">
            <select title="搜索范围" aria-label="搜索范围" value={searchField} onChange={(event) => setSearchField(event.target.value)} className="form-control h-8 min-w-0 px-2 text-xs"><option value="text">搜索全部</option><option value="from">发件人</option><option value="subject">主题</option><option value="body">正文</option></select>
            <label className="relative min-w-0"><ListFilter className="pointer-events-none absolute left-2.5 top-2 text-slate-400" size={14} /><span className="sr-only">阅读状态</span><select aria-label="阅读状态" value={readFilter} onChange={(event) => { const next = event.target.value as ReadFilter; setReadFilter(next); if (selectedMailboxId) void loadMessages(selectedMailboxId, 0, messageSearch, searchField, next); }} className="form-control h-8 min-w-0 pl-8 pr-2 text-xs"><option value="all">全部</option><option value="unread">未读</option><option value="read">已读</option></select></label>
          </div>
        </form>
        {supportsBulkActions && <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
          <label className="flex min-h-8 items-center gap-2 text-slate-600"><input type="checkbox" aria-label="全选当前页" checked={allPageSelected} disabled={!messages.length || actionBusy} onChange={(event) => setSelectedIds(event.target.checked ? new Set(messages.map((message) => message.id)) : new Set())} className="h-4 w-4 rounded border-slate-300" />全选当前页</label>
          <span className="text-slate-400">已选 {selectedIds.size}</span>
          {folder === "inbox" && <button type="button" disabled={!selectedIds.size || actionBusy} onClick={() => void runMessageAction("markSpam", [...selectedIds])} className="btn-secondary focus-ring ml-auto min-h-8 gap-1.5 px-2.5 text-xs"><ShieldAlert size={14} />标记垃圾邮件</button>}
          {folder === "junk" && <><button type="button" disabled={!selectedIds.size || actionBusy} onClick={() => void runMessageAction("markNotSpam", [...selectedIds])} className="btn-secondary focus-ring ml-auto min-h-8 gap-1.5 px-2.5 text-xs"><ShieldCheck size={14} />不是垃圾邮件</button><button type="button" disabled={!selectedIds.size || actionBusy} onClick={() => void runMessageAction("trash", [...selectedIds])} className="btn-secondary focus-ring min-h-8 gap-1.5 px-2.5 text-xs text-red-700"><Trash2 size={14} />移到废纸篓</button></>}
        </div>}
      </div>
      {error && <div role="alert" className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}
      <div ref={messageListRef} onScroll={(event) => { messageScrollTop.current = event.currentTarget.scrollTop; }} className="min-h-0 flex-1 overflow-y-auto">
        {messages.map((message) => {
          const unread = !message.keywords?.["$seen"];
          return <div key={message.id} className={`relative flex min-h-20 w-full border-b border-slate-100 md:min-h-24 ${selectedMessage?.id === message.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
            {unread && <span className="absolute left-1.5 top-4 h-2 w-2 rounded-full bg-blue-600 md:top-5" />}
            {supportsBulkActions && <label className="grid w-10 shrink-0 place-items-center"><input type="checkbox" aria-label={`选择 ${message.subject || "无主题邮件"}`} checked={selectedIds.has(message.id)} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); if (event.target.checked) next.add(message.id); else next.delete(message.id); return next; })} className="h-4 w-4 rounded border-slate-300" /></label>}
            <button onClick={() => void openMessage(message)} className="focus-ring min-w-0 flex-1 px-3 py-2.5 text-left md:py-3">
              <div className="flex min-w-0 items-center gap-2"><span className={`min-w-0 flex-1 truncate text-[13px] md:text-sm ${unread ? "font-semibold text-slate-950" : "font-medium text-slate-700"}`}>{message.from?.[0]?.name || message.from?.[0]?.email || "未知发件人"}</span><time className="min-w-11 shrink-0 text-right text-[11px] text-slate-400 md:text-xs">{formatDate(message.receivedAt)}</time></div>
              <div className={`mt-0.5 line-clamp-2 text-[13px] leading-5 md:mt-1 md:text-sm ${unread ? "font-semibold text-slate-900" : "text-slate-600"}`}>{message.subject || "（无主题）"}</div>
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5 md:mt-1.5"><p className="min-w-0 flex-1 truncate text-xs leading-4 text-slate-400 md:leading-5">{message.preview}</p>{message.hasAttachment && <Paperclip className="shrink-0 text-slate-400" size={14} />}</div>
            </button>
          </div>;
        })}
        {messageListStatus === "loading" && !messages.length && <div role="status" className="grid h-72 place-items-center text-sm text-slate-500">正在加载邮件...</div>}
        {messageListStatus === "error" && !messages.length && <div className="grid h-72 place-items-center text-sm text-slate-500"><div className="text-center"><MailOpen className="mx-auto mb-2 text-slate-300" size={30} />邮件加载失败，请重试</div></div>}
        {messageListStatus === "ready" && !messages.length && <div className="grid h-72 place-items-center text-sm text-slate-500"><div className="text-center"><MailOpen className="mx-auto mb-2 text-slate-300" size={30} />暂无邮件</div></div>}
      </div>
      {total > PAGE_SIZE && <div className="flex h-12 shrink-0 items-center justify-between border-t border-slate-200 px-4 text-xs text-slate-500"><span>{position + 1}-{Math.min(position + messages.length, total)} / {total}</span><div className="flex gap-1"><button type="button" title="上一页" aria-label="上一页" disabled={position === 0} onClick={() => selectedMailboxId && void loadMessages(selectedMailboxId, Math.max(0, position - PAGE_SIZE))} className="focus-ring grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100 disabled:opacity-30"><ChevronLeft size={16} /></button><button type="button" title="下一页" aria-label="下一页" disabled={position + messages.length >= total} onClick={() => selectedMailboxId && void loadMessages(selectedMailboxId, position + PAGE_SIZE)} className="focus-ring grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={16} /></button></div></div>}
    </section>

    <article aria-label="邮件详情" className={`${mobileStage === "detail" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col bg-white md:flex`}>
      {detailLoading && <div className="grid h-full place-items-center text-sm text-slate-500">正在读取邮件...</div>}
      {!detailLoading && !selectedMessage && <div className="grid h-full place-items-center px-6 text-center text-sm text-slate-400"><div>{error ? <><MailOpen className="mx-auto mb-3 text-slate-300" size={34} /><p className="text-slate-600">{error}</p><button type="button" onClick={() => { if (selectedMailboxId) onMessageListRoute?.(selectedMailboxId, folder, true); else onInboxRoute?.(); }} className="btn-secondary focus-ring mt-4 h-9 px-3 text-sm">返回邮件列表</button></> : <><MailOpen className="mx-auto mb-3 text-slate-300" size={34} />选择一封邮件查看正文</>}</div></div>}
      {!detailLoading && selectedMessage && <>
        <header className="shrink-0 border-b border-slate-200 px-4 py-4 lg:px-6">
          <div className="flex flex-wrap items-start gap-3">
            <button onClick={returnToMessages} aria-label="返回邮件列表" className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-600 hover:bg-slate-100 md:hidden"><ArrowLeft size={18} /></button>
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-base font-semibold leading-6 text-slate-950">{selectedMessage.subject || "（无主题）"}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700"><span className="font-medium">{selectedMessage.from?.[0]?.name || selectedMessage.from?.[0]?.email || "未知发件人"}</span>{selectedMessage.from?.[0]?.name && <span className="mail-address-full text-xs text-slate-400">&lt;{selectedMessage.from[0].email}&gt;</span>}</div>
              <div className="mail-address-full mt-1 text-xs leading-5 text-slate-400">收件人：{selectedMessage.to?.map((recipient) => recipient.email).join(", ") || "-"}</div>
              <time className="mt-1 block text-xs text-slate-400">{new Date(selectedMessage.receivedAt).toLocaleString("zh-CN")}</time>
            </div>
            <div className="flex w-full shrink-0 justify-end gap-1 xl:w-auto">
              {canSendFromSelectedMailbox && <><button title="回复" aria-label="回复" onClick={() => setComposeMode("reply")} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700"><Reply size={17} /></button><button title="回复全部" aria-label="回复全部" onClick={() => setComposeMode("replyAll")} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700"><ReplyAll size={17} /></button><button title="转发" aria-label="转发" onClick={() => setComposeMode("forward")} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700"><Forward size={17} /></button></>}
              {folder === "inbox" && <button title="标记为垃圾邮件" aria-label="标记为垃圾邮件" disabled={actionBusy} onClick={() => void runMessageAction("markSpam", [selectedMessage.id])} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-red-700 disabled:opacity-40"><ShieldAlert size={17} /></button>}
              {folder === "junk" && <button title="不是垃圾邮件" aria-label="不是垃圾邮件" disabled={actionBusy} onClick={() => void runMessageAction("markNotSpam", [selectedMessage.id])} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-40"><ShieldCheck size={17} /></button>}
              <button title={selectedMessage.keywords?.["$seen"] ? "标记未读" : "标记已读"} aria-label={selectedMessage.keywords?.["$seen"] ? "标记未读" : "标记已读"} onClick={() => void markRead(!selectedMessage.keywords?.["$seen"])} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700">{selectedMessage.keywords?.["$seen"] ? <Mail size={17} /> : <MailOpen size={17} />}</button>
              <button title={folder === "junk" ? "移到废纸篓" : "删除邮件"} aria-label={folder === "junk" ? "移到废纸篓" : "删除邮件"} onClick={() => void deleteMessage()} className="focus-ring grid h-9 w-9 place-items-center rounded-md text-red-600 hover:bg-red-50"><Trash2 size={17} /></button>
            </div>
          </div>
          {selectedMessage.verificationCode && <div className="mt-4 flex min-h-14 flex-wrap items-center gap-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2">
            <span className="text-xs font-medium text-blue-700">验证码</span><code className="text-xl font-semibold text-blue-950">{selectedMessage.verificationCode}</code>
            <button onClick={async () => { try { await copyText(selectedMessage.verificationCode!); showToast("验证码已复制"); } catch (caught) { setError((caught as Error).message); } }} className="focus-ring ml-auto flex h-8 items-center gap-1.5 rounded-md border border-blue-200 bg-white px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100"><Copy size={14} />复制</button>
          </div>}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 lg:px-7 lg:py-6">
          {selectedMessage.blockedRemoteImages && <div className="remote-image-notice mb-4 flex min-w-0 flex-wrap items-center gap-2.5 border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-900">
            <ImageIcon size={16} className="shrink-0 text-blue-600" />
            <span className="min-w-0 flex-1">{remoteImageStatus === "loading" ? "正在安全加载远程图片..." : remoteImageStatus === "error" ? "部分图片无法安全加载。" : showRemoteImages ? "已显示本封邮件的远程图片。" : "检测到远程图片。为保护隐私，图片尚未加载。"}</span>
            <button type="button" onClick={() => { const next = !showRemoteImages; setRemoteImageStatus(next ? "loading" : "idle"); setShowRemoteImages(next); }} className="focus-ring shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 font-medium text-blue-700 hover:bg-blue-100">{showRemoteImages ? "隐藏远程图片" : "显示本封邮件的图片"}</button>
          </div>}
          {selectedMessage.translation.translatable && <div className="mb-4 flex min-w-0 flex-wrap items-center gap-2.5 rounded-md border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-950">
            <Languages size={16} className="shrink-0 text-blue-600" />
            <span className="min-w-0 flex-1">{translationMode === "translated" ? translatedMessage?.partial ? "部分内容翻译失败，未翻译部分保留原文。" : translatedMessage?.cached ? "正在显示缓存译文。" : "正在显示译文。" : `检测到${selectedMessage.translation.label}。`}</span>
            {translationMode === "translated"
              ? <button type="button" onClick={() => setTranslationMode("original")} className="focus-ring shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 font-medium text-blue-700 hover:bg-blue-100">查看原文</button>
              : selectedMessage.translation.enabled
                ? <button type="button" disabled={translationLoading} onClick={() => void translateCurrentMessage()} className="focus-ring shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50">{translationLoading ? "正在翻译..." : translatedMessage ? "查看译文" : "翻译正文"}</button>
                : isAdmin ? <button type="button" onClick={onSettings} disabled={!onSettings} className="focus-ring shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50">前往设置</button> : null}
          </div>}
          {displayHtml ? <div ref={mailBodyRef} className="mail-html" dangerouslySetInnerHTML={{ __html: displayHtml }} /> : <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-700">{displayPlain || "（邮件正文为空）"}</pre>}
          {!!selectedMessage.attachments?.length && <section className="mt-8 border-t border-slate-200 pt-4"><h3 className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-800"><Paperclip size={16} />附件 ({selectedMessage.attachments.length})</h3><div className="grid gap-2 sm:grid-cols-2">{selectedMessage.attachments.map((attachment) => <a key={attachment.blobId} href={`/api/mailboxes/${selectedMailboxId}/messages/${encodeURIComponent(selectedMessage.id)}/attachments/${encodeURIComponent(attachment.blobId)}`} className="focus-ring flex min-h-12 min-w-0 items-center gap-3 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:border-blue-200 hover:bg-blue-50"><FileText size={18} className="shrink-0 text-blue-600" /><span className="min-w-0 flex-1"><span className="block truncate">{attachment.name || "附件"}</span>{typeof attachment.size === "number" && <span className="mt-0.5 block text-xs text-slate-400">{formatBytes(attachment.size)}</span>}</span><Download size={16} className="shrink-0 text-slate-400" /></a>)}</div></section>}
        </div>
      </>}
    </article>

    {createOpen && <CreateMailboxDialog domains={domains} groups={groups} initialGroupId={createGroupId} onClose={() => setCreateOpen(false)} onCreated={async (created) => {
      setCreateOpen(false);
      setMailboxSearch("");
      setMobileStage("messages");
      await refreshMailboxOrganization("", created.id);
      appliedRoute.current = `${created.id}\0inbox\0`;
      onMailboxRoute?.(created.id);
      showToast("邮箱已创建");
    }} />}
    {composeMode && selectedMailbox && <ComposeDialog mailbox={selectedMailbox} mode={composeMode} message={composeMode === "compose" ? null : selectedMessage} onClose={() => setComposeMode(null)} onDone={(kind) => { invalidateMailboxReadCache(selectedMailbox.id); setComposeMode(null); showToast(kind === "draft" ? "草稿已保存" : "邮件已提交到投递队列"); void selectFolder(kind === "draft" ? "drafts" : "sent"); }} />}
    {clientInfoOpen && selectedMailbox && <ClientInfo mailbox={selectedMailbox} onClose={() => setClientInfoOpen(false)} />}
    {toast && <div role="status" className="mobile-toast fixed bottom-5 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-md bg-slate-900 px-3 py-2 text-sm text-white shadow-lg"><Check size={15} />{toast}</div>}
  </div>;
}

function ClientInfo({ mailbox, onClose }: { mailbox: Mailbox; onClose: () => void }) {
  const [data, setData] = useState<{ username: string; externalLogin: boolean; emailSend: boolean; imap: { host: string; port: number; security: string }; smtp: { host: string; port: number; security: string; alternative?: { port: number; security: string } } } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void api<typeof data>(`/api/mailboxes/${mailbox.id}/client-config`).then(setData).catch((caught) => setError((caught as Error).message)); }, [mailbox.id]);
  return <Modal title="邮件客户端设置" onClose={onClose}>{error && <p className="text-sm text-red-700">{error}</p>}{data && <div className="grid gap-4 text-sm"><section><h3 className="font-medium text-slate-900">IMAP 收信</h3><dl className="mt-2 grid grid-cols-[5rem_1fr] gap-y-1 text-slate-600"><dt>服务器</dt><dd>{data.imap.host}</dd><dt>端口</dt><dd>{data.imap.port}</dd><dt>加密</dt><dd>{data.imap.security}</dd></dl></section><section><h3 className="font-medium text-slate-900">SMTP 发信</h3><dl className="mt-2 grid grid-cols-[5rem_1fr] gap-y-1 text-slate-600"><dt>服务器</dt><dd>{data.smtp.host}</dd><dt>端口</dt><dd>{data.smtp.port}</dd><dt>加密</dt><dd>{data.smtp.security}</dd>{data.smtp.alternative && <><dt>备用</dt><dd>{data.smtp.alternative.port} / {data.smtp.alternative.security}</dd></>}</dl></section><section className="rounded-md bg-slate-50 p-3"><dl className="grid grid-cols-[5rem_1fr] gap-y-1 text-slate-600"><dt>用户名</dt><dd className="break-all">{data.username}</dd><dt>密码</dt><dd>当前邮箱的外部登录密码</dd></dl></section><p className="text-xs leading-5 text-slate-500">外部登录关闭时无法认证；允许发信关闭时仍可通过 IMAP 收信，但不能通过 SMTP 提交邮件。</p></div>}</Modal>;
}

function formatDate(value: string) {
  const date = new Date(value);
  const now = new Date();
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" });
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
