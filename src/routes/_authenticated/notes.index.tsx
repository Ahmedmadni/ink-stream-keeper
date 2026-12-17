import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search, Pin, Star, Plus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/AppShell";
import { useAddNote, useCategories, useNotes, tsOf } from "@/lib/data";
import { newNoteContent } from "@/features/notebook/model";
import { LoadingState, ErrorState } from "@/components/feedback";
import { formatRelative, plainTextExcerpt, plainTextFromHtml } from "@/lib/format";
import { CategoryBar, CategoryChip } from "@/components/CategoryBar";
import { DesktopNoteCard } from "@/components/DesktopNoteCard";
import { isDesktop } from "@/services/desktop";
import { Button } from "@/components/ui/button";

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
  component: NotesPage,
});

function NotesPage() {
  const notesQuery = useNotes();
  const { data: notes = [] } = notesQuery;
  const { data: categories = [] } = useCategories();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const cat = search.cat ?? "all";
  const addNote = useAddNote();
  const createNoteNow = async () => {
    if (addNote.isPending) return;
    try {
      const note = await addNote.mutateAsync({
        title: "",
        content: newNoteContent(),
        categoryId: cat === "all" ? null : cat,
      });
      await navigate({ to: "/notes/$id", params: { id: note.id } });
    } catch {
      toast.error("تعذر إنشاء المذكرة. تحقق من الاتصال وحاول مجددًا.");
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
      .filter((n) => !s || (searchText.get(n.id) ?? "").includes(s))
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) || tsOf(b.updated_at) - tsOf(a.updated_at),
      );
  }, [notes, q, cat, searchText]);

  return (
    <AppShell>
      <PageHeader title="المذكرات" subtitle={`${filtered.length} مذكرة`} />

      <div className="px-4 sm:px-5">
        <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
          <Search className="size-5 shrink-0 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="بحث في المذكرات"
            type="search"
            placeholder="بحث..."
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
      </div>

      <div className="mt-3 px-4 sm:px-5">
        <CategoryBar
          action={
            <Button
              size="icon"
              className="size-11 shrink-0 rounded-full"
              aria-label="مذكرة جديدة"
              disabled={addNote.isPending}
              onClick={() => void createNoteNow()}
            >
              {addNote.isPending
                ? <Loader2 className="size-[22px] animate-spin" />
                : <Plus className="size-[22px]" />}
            </Button>
          }
        >
          <CategoryChip active={cat === "all"} onClick={() => setCat("all")} label="الكل" />
          {categories.map((c) => (
            <CategoryChip
              key={c.id}
              active={cat === c.id}
              onClick={() => setCat(c.id)}
              label={c.name}
            />
          ))}
        </CategoryBar>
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
      <div className="mt-4 grid grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:px-5" aria-label="بطاقات المذكرات">
        {!notesQuery.isPending && !notesQuery.isError && filtered.length === 0 && (
          <div className="col-span-full py-8 text-center text-sm text-muted-foreground">
            لا توجد ملاحظات مطابقة.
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
                className="group relative flex h-full min-h-32 flex-col rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className={`flex items-start gap-2 ${isDesktop() ? "pe-11" : ""}`}>
                    <h3 className="line-clamp-2 min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug">
                      {n.emoji ? `${n.emoji} ` : ""}
                      {n.title || "بدون عنوان"}
                    </h3>
                    {n.favorite && <Star className="mt-0.5 size-4 shrink-0 fill-warning text-warning" />}
                    {n.pinned && <Pin aria-label="مثبتة" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  </div>
                  <p className="mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed text-muted-foreground">
                    {plainTextExcerpt(n.content ?? "", 180) || "ملاحظة فارغة"}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                    {c && (
                      <span className="max-w-full break-words text-xs text-muted-foreground">
                        {c.name}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {formatRelative(tsOf(n.updated_at))}
                    </span>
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
