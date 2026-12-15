import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search, Pin, Star, Plus, NotebookText } from "lucide-react";
import { AppShell, PageHeader } from "@/components/AppShell";
import { useCategories, useNotes, tsOf } from "@/lib/data";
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

      <div className="px-5">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-3">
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

      <div className="mt-4 px-5">
        <CategoryBar
          action={
            <Button asChild size="icon" className="size-11 shrink-0 rounded-lg">
            <Link
              to="/create"
              search={{ kind: "note" }}
              aria-label="مذكرة جديدة"
            >
              <Plus className="size-6" />
            </Link>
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
      <div className="mt-4 grid grid-cols-1 gap-4 px-5 sm:grid-cols-2" aria-label="بطاقات المذكرات">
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
                className="group relative flex h-full min-h-48 flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div
                  className={`flex items-center justify-between gap-2 ${isDesktop() ? "pe-11" : ""}`}
                >
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-xl text-foreground">
                    {n.emoji || <NotebookText className="size-5" />}
                  </div>
                  {n.pinned && (
                    <Pin aria-label="مثبتة" className="size-4 shrink-0 rotate-45 text-primary" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center gap-2">
                    <h3 className="line-clamp-2 break-words text-base font-semibold">
                      {n.title || "بدون عنوان"}
                    </h3>
                    {n.favorite && <Star className="size-3.5 shrink-0 fill-warning text-warning" />}
                  </div>
                  <p className="mt-2 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">
                    {plainTextExcerpt(n.content ?? "", 180) || "ملاحظة فارغة"}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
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
