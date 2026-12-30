import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Search, Pin, Star, Plus, Loader2, Ellipsis, ArrowRight, BookOpen, LayoutTemplate, FileUp } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/AppShell";
import { useAddNote, useCategories, useNotes, tsOf } from "@/lib/data";
import { createPage, newNoteContent, serializeNotebook, type PaperType } from "@/features/notebook/model";
import { LoadingState, ErrorState } from "@/components/feedback";
import { formatRelative, plainTextExcerpt, plainTextFromHtml } from "@/lib/format";
import { CategoryBar, CategoryChip } from "@/components/CategoryBar";
import { DesktopNoteCard } from "@/components/DesktopNoteCard";
import { isDesktop } from "@/services/desktop";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const templates = [
  { paper: "lined", title: "مسطّر", hint: "للمحاضرات والكتابة اليومية" },
  { paper: "plain", title: "أبيض", hint: "للرسم والأفكار الحرة" },
  { paper: "grid", title: "مربعات", hint: "للحساب والمخططات" },
  { paper: "dots", title: "نقاط", hint: "لليوميات وتنظيم الأفكار" },
  { paper: "cornell", title: "كورنيل", hint: "للمراجعة والتلخيص" },
  { paper: "weekly", title: "مخطط أسبوعي", hint: "للمهام والمواعيد" },
] as const satisfies ReadonlyArray<{ paper: PaperType; title: string; hint: string }>;

type LibraryPanel = "options" | "templates";
type SortOrder = "recent" | "title";
const titleOrder = new Intl.Collator("ar", { numeric: true, sensitivity: "base" });
const noteCountFormat = new Intl.NumberFormat("ar-EG");

function PaperCover({ paper = "lined", children }: { paper?: PaperType; children?: ReactNode }) {
  const grid = "linear-gradient(to right,#c3d9eb 1px,transparent 1px),linear-gradient(#c3d9eb 1px,transparent 1px)";
  const lines = "linear-gradient(transparent 13px,#c3d9eb 13px 14px)";
  return (
    <div aria-hidden="true" className="relative overflow-hidden rounded-t-lg bg-[#fdfbf6] text-[#27364a]"
      style={{ backgroundImage: paper === "grid" || paper === "weekly" ? grid : paper === "dots" ? "radial-gradient(#a7bdd0 1px,transparent 1px)" : paper === "plain" ? undefined : lines, backgroundSize: paper === "weekly" ? "24px 30px" : "14px 14px" }}>
      {paper === "cornell" && <span className="absolute inset-y-0 start-1/4 border-s border-[#c3d9eb]" />}
      {children}
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/notes/")({
  validateSearch: (search: Record<string, unknown>): { cat?: string } => ({
    cat: typeof search.cat === "string" ? search.cat : undefined,
  }),
  head: () => ({
    meta: [
      { title: "MemoFlow — المذكرات" },
      { name: "description", content: "تصفح جميع ملاحظاتك، صنفها، ابحث وفلتر حسب التصنيف." },
      { property: "og:title", content: "MemoFlow — المذكرات" },
      { property: "og:description", content: "مذكراتك في بطاقات مرتبة مع البحث والتصنيفات." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ScopedNotesPage,
});

function ScopedNotesPage() {
  const { user } = Route.useRouteContext();
  return <NotesPage key={user.id} userId={user.id} />;
}

function NotesPage({ userId }: { userId: string }) {
  const notesQuery = useNotes();
  const { data: notes = [] } = notesQuery;
  const { data: categories = [] } = useCategories();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<SortOrder>("recent");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [panel, setPanel] = useState<LibraryPanel | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const panelTitle = useRef<HTMLHeadingElement>(null);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const [importStatus, setImportStatus] = useState("");
  const [importError, setImportError] = useState("");
  const [importFilename, setImportFilename] = useState("");
  const [importSaving, setImportSaving] = useState(false);
  const importOperation = useRef<{ controller: AbortController; saving: boolean } | null>(null);
  const creating = useRef(false);
  useEffect(() => () => importOperation.current?.controller.abort(), []);
  useEffect(() => {
    if (panel) panelTitle.current?.focus();
  }, [panel]);
  const changeImportOpen = (open: boolean) => {
    if (open) {
      setImportOpen(true);
      return;
    }
    const operation = importOperation.current;
    if (operation?.saving) return;
    if (operation) {
      operation.controller.abort();
      importOperation.current = null;
      setImportStatus("");
    }
    setImportOpen(false);
    setImportError("");
  };
  const cat = search.cat ?? "all";
  const addNote = useAddNote(userId);
  const createNoteNow = async (paper: PaperType = "lined") => {
    if (addNote.isPending || importOperation.current || creating.current) return;
    creating.current = true;
    try {
      const draft = { title: "", content: newNoteContent(), categoryId: cat === "all" ? null : cat };
      if (paper !== "lined") draft.content = serializeNotebook({
        version: 1, pages: [createPage({ paper, tint: paper === "plain" ? "white" : "ivory" })],
      });
      const note = await addNote.mutateAsync(draft);
      setPanel(null);
      await navigate({ to: "/notes/$id", params: { id: note.id } });
    } catch {
      toast.error("تعذر إنشاء المذكرة. تحقق من الاتصال وحاول مجددًا.");
    } finally {
      creating.current = false;
    }
  };
  const importFile = async (file: File) => {
    if (importOperation.current || addNote.isPending || creating.current) return;
    const controller = new AbortController();
    const operation = { controller, saving: false };
    importOperation.current = operation;
    setImportError("");
    setImportFilename(file.name);
    setImportStatus("جارٍ تجهيز الملف…");
    let uploading = false;
    try {
      const { importPdfAsNotebook } = await import("@/features/notebook/pdf-import");
      controller.signal.throwIfAborted();
      const result = await importPdfAsNotebook(file, controller.signal, (done, count) => setImportStatus(`تجهيز الصفحات: ${done} من ${count}`));
      controller.signal.throwIfAborted();
      const spilled = result.spill.pages;
      if (spilled.length > 0) {
        // Upload first: a note must never be created pointing at missing pages.
        uploading = true;
        setImportStatus(`جارٍ رفع الصفحات: 0 من ${spilled.length}`);
        const { uploadSpilledPages } = await import("@/features/notebook/page-store-supabase");
        await uploadSpilledPages(result.spill.batchId, spilled, controller.signal, (done, total) => {
          if (importOperation.current === operation) setImportStatus(`جارٍ رفع الصفحات: ${done} من ${total}`);
        });
        controller.signal.throwIfAborted();
        uploading = false;
      }
      operation.saving = true;
      setImportSaving(true);
      setImportStatus("جارٍ حفظ المذكرة…");
      const note = await addNote.mutateAsync({
        title: file.name.replace(/\.pdf$/i, "").trim().slice(0, 160) || "مستند PDF",
        content: result.content,
        categoryId: cat === "all" ? null : cat,
      });
      if (spilled.length > 0) {
        try {
          const { registerSpilledPages } = await import("@/features/notebook/page-store-supabase");
          await registerSpilledPages(note.id, result.spill.batchId, spilled);
        } catch {
          toast.error("حُفظت المذكرة، لكن لم تُسجَّل صفحاتها للنسخ الاحتياطي. لا تُحذف الصفحات من الخادم.");
        }
      }
      if (!controller.signal.aborted) {
        setImportOpen(false);
        try {
          await navigate({ to: "/notes/$id", params: { id: note.id } });
        } catch {
          toast.error("تم حفظ المذكرة، لكن تعذر فتحها تلقائيًا. افتحها من مكتبة المذكرات.");
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setImportError(operation.saving ? "تعذر حفظ المذكرة. تحقق من الاتصال ثم افحص المكتبة قبل إعادة المحاولة. ملفك الأصلي كما هو."
          : error instanceof Error && /[\u0600-\u06ff]/.test(error.message) ? error.message
          : uploading ? "تعذر رفع صور الصفحات. تحقق من الاتصال وأعد الاستيراد؛ ملفك الأصلي كما هو."
          : "تعذرت قراءة الملف. تأكد أنه صالح وغير محمي بكلمة مرور.");
      }
    } finally {
      if (importOperation.current === operation) {
        importOperation.current = null;
        setImportSaving(false);
        setImportStatus("");
      }
    }
  };
  const setCat = (v: string) =>
    navigate({ to: "/notes", search: v === "all" ? {} : { cat: v }, replace: true });

  // Extract searchable text once per notes change, not per keystroke:
  // note bodies can embed multi-megabyte base64 images.
  const searchText = useMemo(
    () =>
      new Map(
        notes.map((n) => [
          n.id,
          `${n.title} ${plainTextFromHtml(n.content ?? "")}`.toLowerCase(),
        ]),
      ),
    [notes],
  );
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return notes
      .filter((n) => (cat === "all" ? true : n.category_id === cat))
      .filter((n) => !favoritesOnly || n.favorite)
      .filter((n) => !s || (searchText.get(n.id) ?? "").includes(s))
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (sort === "title" ? titleOrder.compare(a.title || "بدون عنوان", b.title || "بدون عنوان") : 0) ||
          tsOf(b.updated_at) - tsOf(a.updated_at),
      );
  }, [notes, q, cat, searchText, favoritesOnly, sort]);

  return (
    <AppShell>
      <PageHeader title="المذكرات" action={
        <Button ref={optionsButton} type="button" variant={panel ? "secondary" : "ghost"} size="icon"
          className="size-11 rounded-xl" aria-label="خيارات المذكرات" title="خيارات المذكرات"
          aria-expanded={panel !== null} aria-controls="notes-library-options"
          onClick={() => setPanel(panel ? null : "options")}>
          <Ellipsis className="size-5" aria-hidden="true" />
        </Button>
      } />
      <div className="space-y-3 px-4 sm:px-5">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button className="min-h-11 rounded-xl px-2 sm:px-4" onClick={() => void createNoteNow()} disabled={addNote.isPending}>
            {addNote.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} مذكرة جديدة
          </Button>
          <Dialog open={importOpen} onOpenChange={changeImportOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="min-h-11 rounded-xl px-2 sm:px-4" disabled={addNote.isPending}>
                <FileUp className="size-4" /> استيراد PDF
              </Button>
            </DialogTrigger>
            <DialogContent showCloseButton={false} className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl" dir="rtl"
              onInteractOutside={(event) => { if (importOperation.current) event.preventDefault(); }}>
              <DialogHeader className="!text-start">
                <DialogTitle>استيراد PDF للكتابة عليه</DialogTitle>
                <DialogDescription>تُحوّل الصفحات على جهازك إلى صور داخل مذكرة جديدة تحفظ في MemoFlow. الملف حتى 64 ميجابايت وحتى 500 صفحة: الصفحات الأولى تبقى داخل نص المذكرة، والبقية تُحفظ في مساحة المذكرات على حسابك وتُجلب عند فتح الصفحة. لا تُنقل الروابط ولا يبقى نص الملف قابلاً للتحديد.</DialogDescription>
              </DialogHeader>
              {importStatus ? (
                <div className="min-w-0">
                  <p className="text-sm font-medium">ملف PDF</p>
                  <p dir="auto" className="break-all text-sm text-muted-foreground">{importFilename}</p>
                </div>
              ) : (
                <div className="grid gap-2">
                  <p className="text-sm font-medium">ملف PDF</p>
                  <label
                    className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card px-4 text-sm font-medium hover:bg-accent focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"
                  >
                    <FileUp className="size-4 shrink-0" aria-hidden="true" />
                    اختيار ملف PDF
                    <input type="file" accept="application/pdf,.pdf" className="sr-only"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        if (file) void importFile(file);
                      }} />
                  </label>
                  <p className="text-xs text-muted-foreground">لم يُختر ملف بعد</p>
                </div>
              )}
              {importStatus && <p role="status" className="text-sm text-muted-foreground">{importStatus}</p>}
              {importError && <p role="alert" className="text-sm text-destructive">{importError}</p>}
              <Button type="button" variant="outline" className="min-h-11 justify-self-start"
                disabled={importSaving} onClick={() => changeImportOpen(false)}>
                {importStatus ? "إلغاء الاستيراد" : "إغلاق"}
              </Button>
            </DialogContent>
          </Dialog>
        </div>
        <section id="notes-library-options" hidden={panel === null} aria-labelledby="notes-library-options-title"
          className="rounded-2xl border border-border bg-card p-3"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            event.stopPropagation();
            setPanel(null);
            optionsButton.current?.focus();
          }}>
          {panel === "options" && <>
            <h2 id="notes-library-options-title" ref={panelTitle} tabIndex={-1} className="mb-1 text-sm font-semibold outline-none">خيارات المذكرات</h2>
            <div className="grid gap-1">
              <Button variant="ghost" className="min-h-11 justify-start px-2" disabled={addNote.isPending} onClick={() => setPanel("templates")}>
                <LayoutTemplate /> قوالب الورق
              </Button>
            </div>
            <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="mb-2 text-sm font-medium">عرض المذكرات</legend>
                {([["grid", "شبكة"], ["list", "قائمة"]] as const).map(([value, label]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-sm has-checked:bg-accent">
                    <input type="radio" name="notes-layout" checked={layout === value} onChange={() => setLayout(value)} className="accent-primary" />{label}
                  </label>
                ))}
              </fieldset>
              <label className="grid gap-2 text-sm font-medium">
                ترتيب المذكرات
                <select value={sort} onChange={(e) => setSort(e.target.value === "title" ? "title" : "recent")} className="min-h-11 rounded-xl border border-border bg-card px-3 font-normal">
                  <option value="recent">آخر تعديل</option><option value="title">العنوان</option>
                </select>
              </label>
            </div>
          </>}
          {panel === "templates" && <>
            <div className="mb-2 flex items-center gap-2">
              <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-xl"
                aria-label="الرجوع إلى خيارات المذكرات" title="الرجوع إلى خيارات المذكرات" onClick={() => setPanel("options")}>
                <ArrowRight aria-hidden="true" />
              </Button>
              <h2 id="notes-library-options-title" ref={panelTitle} tabIndex={-1} className="text-sm font-semibold outline-none">اختر ورق المذكرة</h2>
            </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {templates.map(({ paper, title, hint }) => <button type="button" key={paper} aria-label={`قالب ${title}`} disabled={addNote.isPending}
                  onClick={() => void createNoteNow(paper)} className="min-w-0 overflow-hidden rounded-xl border border-border bg-card text-start hover:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                  <PaperCover paper={paper}><div className="h-10" /></PaperCover>
                  <span className="block p-2"><strong className="block text-sm">{title}</strong><span className="block text-xs text-muted-foreground">{hint}</span></span>
                </button>)}
              </div>
          </>}
        </section>
        <div className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث في المذكرات" type="search"
            placeholder="ابحث في مذكراتك" className="min-w-0 flex-1 bg-transparent text-sm outline-none! placeholder:text-muted-foreground" />
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <Button type="button" variant={favoritesOnly ? "secondary" : "outline"} className="min-h-11 shrink-0 rounded-full px-3" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly((v) => !v)}>
            <Star className={favoritesOnly ? "size-4 fill-warning text-warning" : "size-4"} /> المفضلة
          </Button>
          {(categories.length > 0 || cat !== "all") && <div className="min-w-0 flex-1">
            <CategoryBar action={null}>
              <CategoryChip active={cat === "all"} onClick={() => void setCat("all")} label="كل التصنيفات" />
              {categories.map((c) => <CategoryChip key={c.id} active={cat === c.id} onClick={() => void setCat(c.id)} label={c.name} />)}
            </CategoryBar>
          </div>}
        </div>
        {notesQuery.isSuccess && <p className="text-xs text-muted-foreground" role="status">عدد المذكرات: {noteCountFormat.format(filtered.length)}</p>}
      </div>

      {notesQuery.isPending && notesQuery.fetchStatus === "paused" && (
        <p role="status" className="mx-5 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm">
          لم تُحمّل المذكرات في هذه الجلسة قبل انقطاع الإنترنت. أعد الاتصال لعرضها؛
          لم تُحذف أي مذكرات.
        </p>
      )}
      {notesQuery.isLoading && <LoadingState />}
      {notesQuery.isError && (
        <ErrorState
          title="تعذر تحميل المذكرات"
          onRetry={() => {
            void notesQuery.refetch();
          }}
        />
      )}
      <div className={`mt-3 grid gap-3 px-4 sm:px-5 ${layout === "grid" ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1"}`} aria-label="بطاقات المذكرات">
        {!notesQuery.isPending && !notesQuery.isError && filtered.length === 0 && (
          <div className="col-span-full py-8 text-center text-sm text-muted-foreground">
            <p>{favoritesOnly ? "لا توجد مذكرات مفضلة مطابقة." : q.trim() || cat !== "all" ? "لا توجد مذكرات مطابقة." : "لا توجد مذكرات بعد."}</p>
            {(q.trim() || cat !== "all" || favoritesOnly) && (
              <Button type="button" variant="ghost" className="mt-2 min-h-11" onClick={() => {
                setQ("");
                setFavoritesOnly(false);
                if (cat !== "all") void setCat("all");
              }}>عرض كل المذكرات</Button>
            )}
          </div>
        )}
        {filtered.map((n) => {
          const c = categories.find((x) => x.id === n.category_id);
          return (
            <DesktopNoteCard key={n.id} note={n}>
              <Link
                draggable={false}
                to="/notes/$id"
                params={{ id: n.id }}
                className="group relative flex h-full min-h-32 min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {layout === "grid" && <PaperCover>
                  <div className="flex aspect-[16/10] items-center sm:aspect-[4/3] justify-center bg-gradient-to-br from-white/70 to-white/10 p-4">
                    <BookOpen className="size-8 text-[#456585] transition-transform group-hover:scale-105" />
                  </div>
                </PaperCover>}
                <div className="flex min-w-0 flex-1 flex-col p-3">
                  <div className={`flex items-start gap-1.5 ${isDesktop() && layout === "list" ? "pe-11" : ""}`}>
                    <h3 className="line-clamp-2 min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug">
                      {n.emoji ? `${n.emoji} ` : ""}{n.title || "بدون عنوان"}
                    </h3>
                    {n.favorite && <Star aria-label="مفضلة" className="size-4 shrink-0 fill-warning text-warning" />}
                    {n.pinned && <Pin aria-label="مثبتة" className="size-4 shrink-0 text-muted-foreground" />}
                  </div>
                  {layout === "list" && <p className="mt-1 line-clamp-2 break-words text-[13px] leading-relaxed text-muted-foreground">{plainTextExcerpt(n.content ?? "", 180) || "ملاحظة فارغة"}</p>}
                  <div className="mt-auto flex flex-wrap gap-x-2 gap-y-1 pt-2 text-xs text-muted-foreground">
                    {c && <span className="max-w-full break-words">{c.name}</span>}
                    <span>{formatRelative(tsOf(n.updated_at))}</span>
                  </div>
                </div>
              </Link>
            </DesktopNoteCard>
          );
        })}
      </div>
    </AppShell>
  );
}
