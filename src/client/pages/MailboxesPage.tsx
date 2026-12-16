import { useEffect, useRef, useState } from "react";
import { Check, Copy, Eye, FolderInput, KeyRound, Layers3, MailPlus, MoreHorizontal, Power, Search, Send, Trash2, X } from "lucide-react";
import { api, type Domain, type Mailbox, type MailboxGroup } from "../api";
import { Modal } from "../components/Modal";
import { CreateMailboxDialog } from "../components/CreateMailboxDialog";
import { BulkCreateMailboxDialog } from "../components/BulkCreateMailboxDialog";
import { BulkDeleteMailboxDialog } from "../components/BulkDeleteMailboxDialog";
import { MoveMailboxDialog } from "../components/MailboxGroupsSidebar";
import { copyText } from "../lib/clipboard";
import { beginMailboxMetadataRequest, commitMailboxNote, reconcileMailboxMetadata } from "../lib/mailbox-metadata";
import { MAILBOX_NOTE_MAX_LENGTH } from "../../server/mailbox-note";

type Dialog = "create" | "bulk-create" | "login" | "send" | "password" | "delete" | null;

export function MailboxesPage({ onMailbox }: { onMailbox: (id: number) => void }) {
  const [rows, setRows] = useState<Mailbox[]>([]); const [domains, setDomains] = useState<Domain[]>([]);
  const [groups, setGroups] = useState<MailboxGroup[]>([]); const [movingMailbox, setMovingMailbox] = useState<Mailbox | null>(null);
  const [search, setSearch] = useState(""); const [dialog, setDialog] = useState<Dialog>(null); const [selected, setSelected] = useState<Mailbox | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set()); const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [error, setError] = useState("");
  const [copiedAddress, setCopiedAddress] = useState("");
  const [noteMailbox, setNoteMailbox] = useState<Mailbox | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState("");
  const [mobileNote, setMobileNote] = useState(false);
  const loadRequest = useRef(0);
  const noteRequest = useRef(0);
  const load = async (query = search) => {
    const request = ++loadRequest.current;
    const metadataVersion = beginMailboxMetadataRequest();
    try {
      const [mailboxRows, domainRows, groupRows] = await Promise.all([
        api<Mailbox[]>(`/api/mailboxes?stats=1&search=${encodeURIComponent(query)}`),
        api<Domain[]>("/api/domains"),
        api<MailboxGroup[]>("/api/mailbox-groups"),
      ]);
      if (request !== loadRequest.current) return;
      const nextRows = reconcileMailboxMetadata(mailboxRows, metadataVersion);
      setRows(nextRows);
      setDomains(domainRows);
      setGroups(groupRows);
      setSelectedIds((current) => new Set([...current].filter((id) => nextRows.some((row) => row.id === id))));
      setError("");
    } catch (caught) {
      if (request === loadRequest.current) setError((caught as Error).message);
    }
  };
  useEffect(() => {
    queueMicrotask(() => void load(""));
    return () => { loadRequest.current += 1; noteRequest.current += 1; };
    // Initial data is intentionally loaded once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openNote = (row: Mailbox, mobile: boolean) => {
    if (noteBusy) return;
    setNoteMailbox(row);
    setNoteDraft(row.note);
    setNoteError("");
    setMobileNote(mobile);
  };
  const closeNote = () => {
    if (noteBusy) return;
    setNoteMailbox(null);
    setNoteDraft("");
    setNoteError("");
    setMobileNote(false);
  };
  const saveNote = async () => {
    if (!noteMailbox || noteBusy) return;
    const mailboxId = noteMailbox.id;
    const request = ++noteRequest.current;
    setNoteBusy(true);
    setNoteError("");
    try {
      const updated = await api<Mailbox>(`/api/mailboxes/${mailboxId}/note`, { method: "PATCH", body: JSON.stringify({ note: noteDraft }) });
      if (request !== noteRequest.current) return;
      loadRequest.current += 1;
      commitMailboxNote(mailboxId, updated.note);
      const normalizedSearch = search.toLocaleLowerCase();
      setRows((current) => current
        .map((row) => row.id === mailboxId ? { ...row, note: updated.note } : row)
        .filter((row) => !normalizedSearch || row.address.toLocaleLowerCase().includes(normalizedSearch) || row.note.toLocaleLowerCase().includes(normalizedSearch)));
      setNoteMailbox(null);
      setNoteDraft("");
      setMobileNote(false);
      void load();
    } catch (caught) {
      if (request === noteRequest.current) setNoteError((caught as Error).message);
    } finally {
      if (request === noteRequest.current) setNoteBusy(false);
    }
  };
  const open = (kind: Dialog, row?: Mailbox) => { setSelected(row ?? null); setDialog(kind); setError(""); };
  const toggleSelected = (id: number) => setSelectedIds((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.has(row.id));
  const selectedRows = rows.filter((row) => selectedIds.has(row.id));
  return <div>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-semibold text-slate-900">邮箱管理</h1><p className="mt-1 text-sm text-slate-500">{rows.length} 个独立账户</p></div><div className="flex flex-wrap gap-2"><button onClick={() => open("bulk-create")} className="btn-secondary focus-ring h-10 gap-2 px-4 text-sm"><Layers3 size={17} />批量创建</button><button onClick={() => open("create")} className="btn-primary focus-ring h-10 gap-2 px-4 text-sm"><MailPlus size={17} />创建邮箱</button></div></div>
    {selectedIds.size > 0 && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2"><span className="text-sm font-medium text-blue-800">已选择 {selectedIds.size} 个邮箱</span><div className="flex gap-2"><button onClick={() => setSelectedIds(new Set())} className="btn-secondary focus-ring h-9 px-3 text-sm">取消选择</button><button onClick={() => setBulkDeleteOpen(true)} className="btn-danger focus-ring h-9 px-3 text-sm">批量删除</button></div></div>}
    <form className="mb-4 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); void load(); }}><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 text-slate-400" size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索地址或备注" className="form-control h-10 w-full pl-9 pr-3 text-sm" /></div><button className="btn-secondary focus-ring h-10 px-4 text-sm">搜索</button></form>
    {error && <div className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block"><table className="w-full min-w-[1160px] border-collapse text-sm"><thead><tr className="h-11 border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500"><th className="w-12 px-4"><input type="checkbox" aria-label="全选当前列表" checked={allSelected} onChange={() => setSelectedIds(allSelected ? new Set() : new Set(rows.map((row) => row.id)))} className="h-4 w-4 accent-blue-700" /></th><th className="px-4">邮箱地址</th><th className="px-4">所属分组</th><th className="px-4">未读 / 总数</th><th className="px-4">外部登录</th><th className="px-4">允许发信</th><th className="px-4">备注</th><th className="px-4">创建时间</th><th className="w-64 px-4 text-right">操作</th></tr></thead><tbody>
      {rows.map((row) => <tr key={row.id} className={`h-16 border-b border-slate-100 last:border-0 ${selectedIds.has(row.id) ? "bg-blue-50" : "hover:bg-slate-50/70"}`}><td className="px-4"><input type="checkbox" aria-label={`选择 ${row.address}`} checked={selectedIds.has(row.id)} onChange={() => toggleSelected(row.id)} className="h-4 w-4 accent-blue-600" /></td><td className="px-4"><button onClick={() => onMailbox(row.id)} className="font-medium text-blue-600 hover:text-blue-700 hover:underline">{row.address}</button><div className="mt-0.5 text-xs text-slate-400">{row.status === "active" ? "正常接收" : row.status}</div></td><td className="max-w-36 truncate px-4 text-slate-600">{groups.find((group) => group.id === row.group_id)?.name ?? "-"}</td><td className="px-4 text-slate-600"><span className="font-medium text-slate-900">{row.unreadEmails ?? "-"}</span> / {row.totalEmails ?? "-"}</td><td className="px-4"><Status enabled={Boolean(row.external_login)} /></td><td className="px-4"><Status enabled={Boolean(row.email_send)} /></td><td className="max-w-60 px-4 text-slate-500">{noteMailbox?.id === row.id && !mobileNote ? <InlineNoteEditor value={noteDraft} busy={noteBusy} error={noteError} onChange={setNoteDraft} onSave={() => void saveNote()} onCancel={closeNote} /> : <button type="button" onClick={() => openNote(row, false)} className={`focus-ring block max-w-52 truncate rounded px-1.5 py-1 text-left hover:bg-blue-50 hover:text-blue-700 ${row.note ? "text-slate-600" : "font-medium text-blue-700"}`} title={row.note || "添加备注"}>{row.note || "添加备注"}</button>}</td><td className="px-4 text-slate-500">{new Date(row.created_at + "Z").toLocaleDateString("zh-CN")}</td><td className="px-4"><div className="flex justify-end gap-1"><IconButton label="查看收件箱" onClick={() => onMailbox(row.id)}><Eye size={17} /></IconButton><IconButton label="移动到分组" onClick={() => setMovingMailbox(row)}><FolderInput size={17} /></IconButton><IconButton label={row.external_login ? "关闭外部登录" : "开启外部登录"} onClick={() => open("login", row)}><Power size={17} /></IconButton><IconButton label={row.email_send ? "关闭发信" : "允许发信"} onClick={() => open("send", row)}><Send size={17} /></IconButton><IconButton label="重置密码" onClick={() => open("password", row)}><KeyRound size={17} /></IconButton><IconButton label="删除邮箱" danger onClick={() => open("delete", row)}><Trash2 size={17} /></IconButton></div></td></tr>)}
      {!rows.length && <tr><td colSpan={9} className="p-12 text-center text-slate-500"><MoreHorizontal className="mx-auto mb-2" />暂无邮箱</td></tr>}
    </tbody></table></div>
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white md:hidden">
      {rows.length > 0 && <div className="flex h-11 items-center justify-between border-b border-slate-200 bg-slate-50 px-4"><span className="text-xs font-medium text-slate-500">当前列表</span><button onClick={() => setSelectedIds(allSelected ? new Set() : new Set(rows.map((row) => row.id)))} className="text-sm font-medium text-blue-800">{allSelected ? "取消全选" : "全选当前列表"}</button></div>}
      {rows.map((row) => <div key={row.id} className={`border-b border-slate-100 p-4 last:border-0 ${selectedIds.has(row.id) ? "bg-blue-50" : ""}`}>
        <div className="flex min-w-0 items-center gap-2"><input type="checkbox" aria-label={`选择 ${row.address}`} checked={selectedIds.has(row.id)} onChange={() => toggleSelected(row.id)} className="h-5 w-5 shrink-0 accent-blue-700" /><button title={row.address} onClick={() => onMailbox(row.id)} className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-blue-800">{row.address}</button><button type="button" title="复制邮箱地址" aria-label={`复制 ${row.address}`} onClick={async () => { try { await copyText(row.address); setCopiedAddress(row.address); window.setTimeout(() => setCopiedAddress(""), 1500); } catch (caught) { setError((caught as Error).message); } }} className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-blue-50 hover:text-blue-700"><Copy size={16} /></button></div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500"><span>{groups.find((group) => group.id === row.group_id)?.name ?? "未分组"}</span><span>{row.unreadEmails ?? "-"} 未读 / {row.totalEmails ?? "-"} 封</span><span className={`rounded-full px-2 py-1 ${row.external_login ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>{row.external_login ? "外部登录已开启" : "外部登录已关闭"}</span><span className={`rounded-full px-2 py-1 ${row.email_send ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{row.email_send ? "允许发信" : "禁止发信"}</span></div>
        <button type="button" onClick={() => openNote(row, true)} className={`focus-ring mt-2 max-w-full break-words rounded px-1.5 py-1 text-left text-xs hover:bg-blue-50 hover:text-blue-700 ${row.note ? "text-slate-500" : "font-medium text-blue-700"}`}>{row.note || "添加备注"}</button>
        <div className="mt-3 flex items-center justify-end gap-1 border-t border-slate-100 pt-2"><IconButton label="查看收件箱" onClick={() => onMailbox(row.id)}><Eye size={17} /></IconButton><IconButton label="移动到分组" onClick={() => setMovingMailbox(row)}><FolderInput size={17} /></IconButton><IconButton label={row.external_login ? "关闭外部登录" : "开启外部登录"} onClick={() => open("login", row)}><Power size={17} /></IconButton><IconButton label={row.email_send ? "关闭发信" : "允许发信"} onClick={() => open("send", row)}><Send size={17} /></IconButton><IconButton label="重置密码" onClick={() => open("password", row)}><KeyRound size={17} /></IconButton><IconButton label="删除邮箱" danger onClick={() => open("delete", row)}><Trash2 size={17} /></IconButton></div>
      </div>)}
      {!rows.length && <div className="p-12 text-center text-sm text-slate-500"><MoreHorizontal className="mx-auto mb-2" />暂无邮箱</div>}
    </div>
    {dialog === "create" && <CreateMailboxDialog domains={domains} groups={groups} onClose={() => setDialog(null)} onCreated={() => { setDialog(null); void load(); }} />}
    {dialog === "bulk-create" && <BulkCreateMailboxDialog domains={domains} groups={groups} onClose={() => setDialog(null)} onChanged={() => { void load(); }} />}
    {dialog === "login" && selected && <LoginDialog mailbox={selected} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); }} />}
    {dialog === "send" && selected && <SendDialog mailbox={selected} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); }} />}
    {dialog === "password" && selected && <PasswordDialog mailbox={selected} onClose={() => setDialog(null)} />}
    {dialog === "delete" && selected && <DeleteDialog mailbox={selected} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); }} />}
    {bulkDeleteOpen && <BulkDeleteMailboxDialog mailboxes={selectedRows} onClose={() => setBulkDeleteOpen(false)} onChanged={(failedIds) => { setSelectedIds(new Set(failedIds)); void load(); }} />}
    {movingMailbox && <MoveMailboxDialog mailbox={movingMailbox} groups={groups} onClose={() => setMovingMailbox(null)} onDone={() => { setMovingMailbox(null); void load(); }} />}
    {noteMailbox && mobileNote && <NoteDialog mailbox={noteMailbox} value={noteDraft} busy={noteBusy} error={noteError} onChange={setNoteDraft} onSave={() => void saveNote()} onClose={closeNote} />}
    {copiedAddress && <div role="status" className="mobile-toast fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 rounded-md bg-slate-900 px-3 py-2 text-sm text-white">邮箱地址已复制</div>}
  </div>;
}

function InlineNoteEditor({ value, busy, error, onChange, onSave, onCancel }: { value: string; busy: boolean; error: string; onChange: (value: string) => void; onSave: () => void; onCancel: () => void }) {
  return <div className="min-w-52"><div className="flex items-center gap-1"><input autoFocus aria-label="编辑邮箱备注" value={value} maxLength={MAILBOX_NOTE_MAX_LENGTH} disabled={busy} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onSave(); } else if (event.key === "Escape") { event.preventDefault(); onCancel(); } }} className="form-control h-9 min-w-0 flex-1 px-2 text-sm" /><button type="button" title="保存备注" aria-label="保存备注" disabled={busy} onClick={onSave} className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-md text-blue-700 hover:bg-blue-50 disabled:opacity-40"><Check size={16} /></button><button type="button" title="取消编辑" aria-label="取消编辑" disabled={busy} onClick={onCancel} className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40"><X size={16} /></button></div>{error && <p role="alert" className="mt-1 max-w-72 text-xs text-red-700">{error}</p>}</div>;
}

function NoteDialog({ mailbox, value, busy, error, onChange, onSave, onClose }: { mailbox: Mailbox; value: string; busy: boolean; error: string; onChange: (value: string) => void; onSave: () => void; onClose: () => void }) {
  return <Modal title="修改备注" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); onSave(); }}><p title={mailbox.address} className="mb-4 truncate text-sm font-medium text-slate-800">{mailbox.address}</p><label className="block text-sm font-medium text-slate-700">备注<textarea autoFocus aria-label="编辑邮箱备注" value={value} maxLength={MAILBOX_NOTE_MAX_LENGTH} disabled={busy} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); onSave(); } else if (event.key === "Escape") { event.preventDefault(); onClose(); } }} className="form-control mt-1.5 min-h-24 w-full resize-y p-3" /></label><p className="mt-1 flex justify-between text-xs text-slate-400"><span>Enter 保存，Shift+Enter 换行</span><span>{value.length} / {MAILBOX_NOTE_MAX_LENGTH}</span></p>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="btn-secondary focus-ring h-10 px-4 text-sm disabled:opacity-40">取消</button><button disabled={busy} className="btn-primary focus-ring h-10 px-4 text-sm disabled:opacity-40">{busy ? "正在保存..." : "保存"}</button></div></form></Modal>;
}

function IconButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) { return <button title={label} aria-label={label} onClick={onClick} className={`focus-ring grid h-9 w-9 place-items-center rounded-md ${danger ? "text-red-600 hover:bg-red-50" : "text-slate-500 hover:bg-blue-50 hover:text-blue-700"}`}>{children}</button>; }

function Status({ enabled }: { enabled: boolean }) { return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs ${enabled ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}><span className={`h-1.5 w-1.5 rounded-full ${enabled ? "bg-blue-500" : "bg-slate-400"}`} />{enabled ? "已开启" : "已关闭"}</span>; }

function LoginDialog({ mailbox, onClose, onDone }: { mailbox: Mailbox; onClose: () => void; onDone: () => void }) {
  const enabling = !mailbox.external_login; const [password, setPassword] = useState(""); const [error, setError] = useState("");
  return <Modal title={enabling ? "开启外部登录" : "关闭外部登录"} onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); try { await api(`/api/mailboxes/${mailbox.id}/external-login`, { method: "PATCH", body: JSON.stringify({ enabled: enabling, ...(enabling ? { password } : {}) }) }); onDone(); } catch (err) { setError((err as Error).message); } }}><p title={mailbox.address} className="mb-4 truncate text-sm font-medium text-slate-800">{mailbox.address}</p>{enabling ? <label className="block text-sm text-slate-700">独立密码<input type="password" autoComplete="new-password" minLength={6} maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} className="form-control mt-1.5 h-11 w-full px-3" /><span className="mt-1 block text-xs text-slate-500">至少 6 个字符</span></label> : <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">关闭后新的 IMAP 登录将被拒绝；收信和管理员查看不受影响。</p>}{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-secondary focus-ring h-10 px-4 text-sm">取消</button><button className={enabling ? "btn-primary focus-ring h-10 px-4 text-sm" : "focus-ring h-10 rounded-md bg-amber-700 px-4 text-sm font-medium text-white hover:bg-amber-800"}>{enabling ? "设置密码并开启" : "确认关闭"}</button></div></form></Modal>;
}

function SendDialog({ mailbox, onClose, onDone }: { mailbox: Mailbox; onClose: () => void; onDone: () => void }) {
  const enabled = !mailbox.email_send; const [error, setError] = useState("");
  return <Modal title={enabled ? "允许发信" : "关闭发信"} onClose={onClose}><form onSubmit={async (event) => { event.preventDefault(); try { await api(`/api/mailboxes/${mailbox.id}/send-permission`, { method: "PATCH", body: JSON.stringify({ enabled }) }); onDone(); } catch (caught) { setError((caught as Error).message); } }}><p title={mailbox.address} className="mb-4 truncate text-sm font-medium text-slate-800">{mailbox.address}</p><p className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{enabled ? "启用后，仅在外部登录同时开启时，网页和邮件客户端才能提交邮件。" : "关闭后，网页和 SMTP Submission 的新发信请求都会被拒绝，收信不受影响。"}</p>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-secondary focus-ring h-10 px-4 text-sm">取消</button><button className="btn-primary focus-ring h-10 px-4 text-sm">确认</button></div></form></Modal>;
}

function PasswordDialog({ mailbox, onClose }: { mailbox: Mailbox; onClose: () => void }) { const [password, setPassword] = useState(""); const [message, setMessage] = useState(""); return <Modal title="重置独立密码" onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); try { await api(`/api/mailboxes/${mailbox.id}/password`, { method: "POST", body: JSON.stringify({ password }) }); setPassword(""); setMessage("密码已重置"); } catch (err) { setMessage((err as Error).message); } }}><p title={mailbox.address} className="mb-4 truncate text-sm font-medium text-slate-800">{mailbox.address}</p><input type="password" autoComplete="new-password" minLength={6} maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} className="form-control h-11 w-full px-3" placeholder="新密码（至少 6 个字符）" />{message && <p className="mt-3 text-sm text-slate-700">{message}</p>}<div className="mt-5 flex justify-end"><button className="btn-primary focus-ring h-10 px-4 text-sm">重置密码</button></div></form></Modal>; }

function DeleteDialog({ mailbox, onClose, onDone }: { mailbox: Mailbox; onClose: () => void; onDone: () => void }) { const [error, setError] = useState(""); const [busy, setBusy] = useState(false); return <Modal title="删除邮箱" onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api(`/api/mailboxes/${mailbox.id}`, { method: "DELETE" }); onDone(); } catch (err) { setError((err as Error).message); setBusy(false); } }}><p className="text-sm text-slate-700">确定删除：</p><p title={mailbox.address} className="mt-1 truncate text-sm font-semibold text-slate-900">{mailbox.address}</p><div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">该邮箱及其全部邮件、附件和文件夹将被永久删除。</div>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-secondary focus-ring h-10 px-4 text-sm">取消</button><button disabled={busy} className="btn-danger focus-ring h-10 px-4 text-sm">{busy ? "正在删除..." : "确定删除"}</button></div></form></Modal>; }
