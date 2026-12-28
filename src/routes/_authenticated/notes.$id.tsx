import { useState } from "react";
import { VaultCopyDialog } from "@/features/notebook/VaultCopyDialog";
import { ToolButton } from "@/components/ToolButton";
import { pageHead } from "@/lib/page-head";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "@/components/feedback";
import { useNoteAutosave } from "@/features/notes/use-note-autosave";
import type { NoteSaveSnapshot } from "@/features/notes/autosave";
import {
  ArrowRight,
  Pin,
  Star,
  Trash2,
  Paperclip,
  FileText,
  Download,
  X,
  Loader2,
  Cloud,
  CloudOff,
  ShieldPlus,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  useCategories,
  useNote,
  useNoteAttachments,
  useDeleteAttachment,
  useDeleteNote,
  useUpdateNote,
  useUploadAttachment,
  tsOf,
  type Note,
} from "@/lib/data";
import { formatRelative, plainTextFromHtml } from "@/lib/format";
import { NotebookWorkspace } from "@/features/notebook/NotebookWorkspace";
import { appendHtmlToNotebook } from "@/features/notebook/model";
import { useAddVaultEntry, useVaultLocked } from "@/lib/vault";
import { serializeVaultNoteCopy } from "@/features/notebook/vault-note";
import { AudioRecorder } from "@/components/AudioRecorder";
import { LectureRecorder } from "@/components/speech/LectureRecorder";
import { SubItemsTree } from "@/components/subitems/SubItemsTree";

export const Route = createFileRoute("/_authenticated/notes/$id")({
  head: () => pageHead("MemoFlow — تحرير المذكرة", "تحرير مذكرات MemoFlow ومرفقاتها وبنودها."),
  component: NoteDetail,
});

function NoteDetail() {
  const { id } = Route.useParams();
  const { user } = Route.useRouteContext();
  const { data: note, isLoading, isError, refetch } = useNote(id);
  if (isLoading)
    return (
      <AppShell>
        <LoadingState />
      </AppShell>
    );
  if (isError)
    return (
      <AppShell>
        <ErrorState
          title="تعذر تحميل المذكرة"
          onRetry={() => {
            void refetch();
          }}
        />
      </AppShell>
    );
  if (!note || note.user_id !== user.id)
    return (
      <AppShell>
        <div className="p-8 text-center text-sm text-muted-foreground">
          لم يتم العثور على المذكرة.
          <div className="mt-4">
            <Link to="/notes" className="text-primary font-semibold">
              العودة للمذكرات
            </Link>
          </div>
        </div>
      </AppShell>
    );
  return <NoteEditor key={`${user.id}:${id}`} note={note} />;
}

function NoteEditor({ note }: { note: Note }) {
  const router = useRouter();
  const id = note.id;
  const { data: categories = [] } = useCategories();
  const { data: attachments = [] } = useNoteAttachments(id);
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const upload = useUploadAttachment();
  const removeAtt = useDeleteAttachment();
  const { controller, snapshot } = useNoteAutosave(note);
  const vaultLocked = useVaultLocked();
  const saveVaultCopy = useAddVaultEntry();
  const [copyDialog,setCopyDialog]=useState(false);
  const { title, content: draft } = snapshot.draft;

  const copyTextOnly=async()=>{
              if (!window.confirm(
                "سيتم إنشاء نسخة مشفّرة داخل الخزنة؛ المذكرة الأصلية ستبقى في قسم المذكرات ويمكن رؤيتها هناك. المرفقات لا تُنسخ. هل تريد المتابعة؟",
              )) return;
              try {
                await controller.flush();
                const current = controller.getSnapshot();
                if (current.state !== "clean" && current.state !== "saved")
                  throw new Error("لا يمكن إنشاء النسخة حتى يكتمل حفظ المذكرة وتُحل أي تعارضات.");
                const payload = serializeVaultNoteCopy(
                  current.draft.title || "مذكرة بدون عنوان", current.draft.content,
                );
                await saveVaultCopy.mutateAsync({
                  categoryId: null,
                  label: "مذكرة: " + (current.draft.title || "بدون عنوان"),
                  username: "", url: "", password: "", notes: payload,
                });
                toast.success("حُفظت نسخة مشفّرة في الخزنة. المذكرة الأصلية لم تُحذف.");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "تعذر نسخ المذكرة إلى الخزنة.");
              } finally {
                // Do not retain the full plaintext note in mutation variables
                // after a copy succeeds, fails, or the vault locks mid-request.
                saveVaultCopy.reset();
              }

  };

  return (
    <AppShell>
      {copyDialog&&!vaultLocked&&<VaultCopyDialog noteId={id} userId={note.user_id} controller={controller} onClose={()=>setCopyDialog(false)} onTextOnly={copyTextOnly}/>}
      <header className="flex flex-wrap items-center gap-1 px-4 pb-2 pt-2">
        <Link
          to="/notes"
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card"
          aria-label="العودة للمذكرات"
        >
          <ArrowRight className="size-5" />
        </Link>
        <div className="min-w-0 shrink sm:flex-1">
          <SaveStatus snapshot={snapshot} />
        </div>

        <div className="ms-auto flex items-center gap-1">
          <ToolButton label="نسخ المذكرة إلى الخزنة"
            disabled={saveVaultCopy.isPending}
            onClick={async () => {
              if (vaultLocked) {
                toast.info("افتح الخزنة برمزك أولًا، ثم ارجع إلى هذه المذكرة لنسخ نسخة مشفّرة.");
                await router.navigate({ to: "/vault" });
                return;
              }
              setCopyDialog(true);
            }}
            >
            <ShieldPlus className="size-[18px] text-primary" />
          </ToolButton>

        <AudioRecorder
          onRecorded={(file) => {
            upload.mutate({ noteId: note.id, file });
          }}
        />
        <button
          onClick={() => updateNote.mutate({ id: note.id, patch: { pinned: !note.pinned } })}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card"
          aria-label="تثبيت"
        >
          <Pin
            className={`size-[18px] ${note.pinned ? "rotate-45 text-primary" : "text-muted-foreground"}`}
          />
        </button>
        <button
          onClick={() => updateNote.mutate({ id: note.id, patch: { favorite: !note.favorite } })}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card"
          aria-label="مفضلة"
        >
          <Star
            className={`size-[18px] ${note.favorite ? "fill-warning text-warning" : "text-muted-foreground"}`}
          />
        </button>
        <button
          disabled={deleteNote.isPending}
          onClick={async () => {
            if (!confirm("حذف المذكرة ومسودتها المحلية؟")) return;
            controller.stop();
            try {
              await deleteNote.mutateAsync(note.id);
            } catch {
              controller.start();
              toast.error("تعذر إتمام الحذف. راجع المذكرة وحاول مجددًا.");
              return;
            }
            try {
              controller.discardLocal();
            } catch {
              toast.info("حُذفت المذكرة من الخادم، لكن تعذر إزالة مسودتها المحلية من هذا الجهاز.");
            }
            await router.navigate({ to: "/notes" });
          }}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card"
          aria-label="حذف"
        >
          <Trash2 className="size-[18px] text-destructive" />
        </button>
        </div>
      </header>

      <div className="px-3 pt-1 sm:px-5">
        {!snapshot.online && (
          <p role="status" className="mb-3 rounded-xl bg-warning/10 p-3 text-xs">
            {snapshot.localError
              ? "لا يوجد اتصال، وتعذر حفظ المسودة على الجهاز. لا تغلق المذكرة قبل تأمين تغييراتك."
              : snapshot.state==="conflict"
                ? "لا يوجد اتصال. احتفظ بالمسودة حتى تتمكن من مراجعة تعارض النسخ."
                : "لا يوجد اتصال. تستمر الكتابة في المذكرة المفتوحة، وتُستأنف مزامنة التعديلات عند عودة الاتصال."}
          </p>
        )}
        {snapshot.recoveryReadError && (
          <div role="alert" className="mb-4 rounded-xl bg-warning/10 p-3 text-sm">
            <p>تعذر قراءة المسودات المحلية عند فتح المذكرة. قد توجد تعديلات سابقة لم تُستعد؛ النسخة المعروضة لا تثبت عدم وجودها.</p>
            {snapshot.canRetryRecovery ? <button type="button" onClick={()=>controller.retryRecovery()} className="mt-2 min-h-11 rounded-lg bg-card px-3 font-semibold text-primary">إعادة محاولة استعادة المسودة</button>
              : <p className="mt-1">حفاظًا على تعديلاتك الجديدة، أوقفنا الاستعادة التلقائية لهذه الجلسة. احفظ عملك وافحص المسودات المحلية قبل إعادة فتح المذكرة.</p>}
          </div>
        )}
        {snapshot.localError && !["clean", "saved"].includes(snapshot.state) && (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
          >
            تعذر حفظ المسودة على هذا الجهاز. أبقِ الصفحة مفتوحة حتى ينجح الحفظ في الخادم، أو انسخ
            النص قبل المغادرة.
          </p>
        )}
        {snapshot.recovered && snapshot.state !== "conflict" && (
          <p role="status" className="mb-4 text-sm text-primary">
            استُعيدت مسودتك المحفوظة على هذا الجهاز.
          </p>
        )}
        {snapshot.state === "error" && (
          <div role="alert" className="mb-4 rounded-xl bg-warning/10 p-3 text-sm">
            <p>
              {snapshot.localError
                ? "تعذر الحفظ في الخادم وعلى الجهاز."
                : "المسودة محفوظة على هذا الجهاز. تعذر الحفظ في الخادم؛ أعد المحاولة عند توفر الاتصال."}
            </p>
            <button
              onClick={() => {
                void controller.flush();
              }}
              className="mt-2 rounded-lg bg-card px-3 py-2 font-semibold text-primary"
            >
              إعادة محاولة الحفظ
            </button>
          </div>
        )}
        {snapshot.state === "conflict" && (
          <section
            role="alert"
            className="mb-4 space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm"
          >
            <h2 className="font-semibold">تغيّرت نسخة المذكرة على الخادم</h2>
            <p>احتفظنا بمسودتك ولم نكتب فوق النسخة الأخرى. اختر النسخة التي تريد الاحتفاظ بها.</p>
            {snapshot.remote ? (
              <>
                <details>
                  <summary className="cursor-pointer">عرض نسخة الخادم</summary>
                  <h3 className="mt-2 font-semibold">{snapshot.remote.title || "بدون عنوان"}</h3>
                  <p className="max-h-48 overflow-auto whitespace-pre-wrap">
                    {plainTextFromHtml(snapshot.remote.content)}
                  </p>
                </details>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => controller.keepDraft()}
                    className="rounded-lg bg-primary px-3 py-2 text-primary-foreground"
                  >
                    استبدال نسخة الخادم بمسودتي
                  </button>
                  <button
                    onClick={() => {
                      if (confirm("تجاهل المسودة المحلية واستخدام نسخة الخادم؟"))
                        controller.useRemote();
                    }}
                    className="rounded-lg bg-card px-3 py-2"
                  >
                    استخدام نسخة الخادم
                  </button>
                </div>
              </>
            ) : (
              <p>
                قد تكون المذكرة حُذفت أو تغيّرت صلاحية الوصول. انسخ نص مسودتك قبل مغادرة الصفحة.
              </p>
            )}
          </section>
        )}

        <div className="flex items-start gap-2">
          {note.emoji && <span className="text-xl leading-tight">{note.emoji}</span>}
          <input
            value={title}
            autoFocus={!title}
            onChange={(e) => controller.edit({ title: e.target.value })}
            placeholder="العنوان"
            aria-label="عنوان الملاحظة"
            className="min-w-0 w-full bg-transparent text-[20px] font-semibold leading-tight outline-none placeholder:text-muted-foreground/50"
          />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <select
            aria-label="تصنيف المذكرة"
            value={note.category_id ?? ""}
            onChange={(e) =>
              updateNote.mutate({
                id: note.id,
                patch: { category_id: e.target.value || null },
              })
            }
            className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-medium outline-none"
          >
            <option value="">بدون تصنيف</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <span className="text-xs text-muted-foreground">
            آخر تعديل {formatRelative(tsOf(note.updated_at))}
          </span>
        </div>


        <div className="mt-3">
          <NotebookWorkspace
            preferenceScope={note.user_id}
            pageScope={`${note.user_id}:${note.id}`}
            content={draft}
            onChange={(html) => controller.edit({ content: html })}
            onAddAttachment={(file) => upload.mutate({ noteId: note.id, file })}
            filename={title || "مذكرة MemoFlow"}
          />
        </div>

        <details className="group mt-6 rounded-2xl border border-border bg-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
            تسجيل وتفريغ صوتي
            <span className="ms-auto text-xs text-muted-foreground group-open:hidden">فتح</span>
            <span className="ms-auto hidden text-xs text-muted-foreground group-open:inline">إغلاق</span>
          </summary>
          <div className="px-3 pb-3">
          <LectureRecorder
            onInsert={(t) => {
              const html = t
                .split(/\n{2,}/)
                .map((para) => `<p>${escapeHtml(para).replace(/\n/g, "<br/>")}</p>`)
                .join("");
              try {
                controller.edit({ content: appendHtmlToNotebook(controller.getSnapshot().draft.content, html) });
              } catch {
                toast.error("تعذر إضافة النص المسجل إلى الصفحة. لم نغيّر المذكرة.");
              }
            }}
            onAudioFile={(file) => upload.mutate({ noteId: note.id, file })}
          />
          </div>
        </details>

        <details className="group mt-3 rounded-2xl border border-border bg-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
            بنود الملاحظة
            <span className="ms-auto text-xs text-muted-foreground group-open:hidden">فتح</span>
            <span className="ms-auto hidden text-xs text-muted-foreground group-open:inline">إغلاق</span>
          </summary>
          <div className="px-4 pb-4">
          <SubItemsTree
            parentType="note"
            parentId={note.id}
            title="بنود الملاحظة"
            addPlaceholder="أضف بنداً للملاحظة…"
            allowConvertToTask
          />
          </div>
        </details>

        {attachments.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold">
              <Paperclip className="size-4 text-primary" /> المرفقات ({attachments.length})
            </h2>
            <ul className="space-y-2">
              {attachments.map((a) => {
                const isImage = a.mime_type.startsWith("image/");
                const isAudio = a.mime_type.startsWith("audio/");
                return (
                  <li key={a.id} className="rounded-2xl border border-border bg-card p-3">
                    {isImage && a.url && (
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mb-3 block overflow-hidden rounded-xl"
                      >
                        <img
                          src={a.url}
                          alt={a.name}
                          className="max-h-[400px] w-full object-contain"
                        />
                      </a>
                    )}
                    {isAudio && a.url && <audio src={a.url} controls className="mb-3 w-full" />}
                    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3">
                      <div className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
                        <FileText className="size-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{a.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatSize(a.size_bytes)}
                        </p>
                      </div>
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        download={a.name}
                        className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:text-primary"
                        aria-label="تنزيل"
                      >
                        <Download className="size-4" />
                      </a>
                      <button
                        onClick={() =>
                          removeAtt.mutate({ id: a.id, noteId: note.id, path: a.storage_path })
                        }
                        className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:text-destructive"
                        aria-label="حذف"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function SaveStatus({ snapshot }: { snapshot: NoteSaveSnapshot }) {
  const { state, localError } = snapshot;
  const map = {
    clean: {
      icon: <Cloud className="size-3.5" />,
      text: "محفوظة في الخادم",
      cls: "text-muted-foreground",
    },
    dirty: {
      icon: <CloudOff className="size-3.5" />,
      text: localError ? "تغييرات غير محفوظة" : "مسودة على الجهاز",
      cls: "text-warning",
    },
    saving: {
      icon: <Loader2 className="size-3.5 animate-spin" />,
      text: "جارٍ الحفظ…",
      cls: "text-muted-foreground",
    },
    saved: {
      icon: <Cloud className="size-3.5" />,
      text: "تم الحفظ في الخادم",
      cls: "text-success",
    },
    error: {
      icon: <CloudOff className="size-3.5" />,
      text: localError ? "فشل الحفظ" : "مسودة على الجهاز",
      cls: "text-warning",
    },
    conflict: {
      icon: <CloudOff className="size-3.5" />,
      text: "نسختان مختلفتان",
      cls: "text-warning",
    },
  }[state];
  return (
    <span
      role="status"
      className={`inline-flex min-w-0 max-w-full items-center gap-1 text-[11px] font-semibold [&>svg]:shrink-0 ${map.cls}`}
    >
      {map.icon}
      <span className="truncate">{map.text}</span>
    </span>
  );
}

function formatSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
