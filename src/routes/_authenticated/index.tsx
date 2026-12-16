import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, CheckSquare, Pin, Plus, ShoppingBag, Target } from "lucide-react";
import { useNotes, useProfile, useTasks, tsOf } from "@/lib/data";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { formatRelative, plainTextExcerpt } from "@/lib/format";
import { LoadingState, ErrorState } from "@/components/feedback";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({ meta: [
    { title: "MemoFlow — الرئيسية" },
    { name: "description", content: "آخر مذكراتك ومهامك القريبة في مكان واحد هادئ." },
    { property: "og:title", content: "MemoFlow — الرئيسية" },
    { property: "og:description", content: "آخر المذكرات والمهام القريبة." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: HomePage,
});

/**
 * Calm home, in the spirit of professional tablet notes apps: the notes
 * themselves are the content. No section tiles (the app navigation already
 * covers them), no stats row, no category grid — just recent notes, the
 * nearest tasks, and two quiet links to plans and shopping.
 */
function HomePage() {
  const { data: profile } = useProfile();
  const notesQuery = useNotes();
  const tasksQuery = useTasks();
  const notes = notesQuery.data ?? [];
  const tasks = tasksQuery.data ?? [];
  const recentNotes = [...notes]
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || tsOf(b.updated_at) - tsOf(a.updated_at))
    .slice(0, 6);
  const upcomingTasks = tasks
    .filter((task) => !task.done)
    .sort((a, b) => (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity) || tsOf(b.updated_at) - tsOf(a.updated_at))
    .slice(0, 3);
  const name = profile?.display_name?.split(" ")[0] ?? "";
  return (
    <AppShell>
      <div className="px-4 sm:px-5">
        <header className="flex items-center justify-between gap-3 pb-2 pt-4">
          <h1 className="min-w-0 break-words text-[22px] font-semibold leading-snug">
            أهلاً{name ? ` ${name}` : ""}
          </h1>
          <Button asChild size="icon" className="size-11 shrink-0 rounded-full">
            <Link to="/create" aria-label="إضافة عنصر جديد" title="إضافة عنصر جديد">
              <Plus className="size-[22px]" />
            </Link>
          </Button>
        </header>

        <section aria-label="آخر المذكرات" className="mt-4">
          <SectionHeading title="آخر المذكرات" to="/notes" />
          {notesQuery.isLoading ? (
            <LoadingState />
          ) : notesQuery.isError ? (
            <ErrorState title="تعذر تحميل المذكرات" onRetry={() => void notesQuery.refetch()} />
          ) : recentNotes.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {recentNotes.map((note) => (
                <Link
                  key={note.id}
                  to="/notes/$id"
                  params={{ id: note.id }}
                  className="flex min-h-32 min-w-0 flex-col rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-secondary/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 min-w-0 break-words text-[15px] font-semibold leading-snug">
                      {note.emoji ? `${note.emoji} ` : ""}
                      {note.title || "بدون عنوان"}
                    </h3>
                    {note.pinned && <Pin className="size-4 shrink-0 text-muted-foreground" aria-label="مثبتة" />}
                  </div>
                  <p className="mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed text-muted-foreground">
                    {plainTextExcerpt(note.content, 140) || "مذكرة فارغة"}
                  </p>
                  <span className="mt-auto pt-3 text-xs text-muted-foreground">
                    {formatRelative(tsOf(note.updated_at))}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              لا توجد مذكرات بعد. اضغط + لبدء أول مذكرة.
            </p>
          )}
        </section>

        <section aria-label="المهام القريبة" className="mt-8">
          <SectionHeading title="المهام القريبة" to="/tasks" />
          {tasksQuery.isLoading ? (
            <LoadingState />
          ) : tasksQuery.isError ? (
            <ErrorState title="تعذر تحميل المهام" onRetry={() => void tasksQuery.refetch()} />
          ) : upcomingTasks.length ? (
            <div className="divide-y divide-border">
              {upcomingTasks.map((task) => (
                <Link
                  key={task.id}
                  to="/tasks/$id"
                  params={{ id: task.id }}
                  className="flex min-h-14 items-center gap-3 py-3 transition-colors hover:bg-secondary/50"
                >
                  <CheckSquare className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 line-clamp-2 break-words text-[15px] font-medium">{task.title}</span>
                  {task.due_at && (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <CalendarDays className="size-3.5" />
                      {new Date(task.due_at).toLocaleDateString("ar-SA", { calendar: "gregory", day: "numeric", month: "short" })}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <p className="py-5 text-sm text-muted-foreground">لا توجد مهام مفتوحة.</p>
          )}
        </section>

        <nav aria-label="أقسام أخرى" className="mt-8 flex gap-2 pb-4">
          <Link
            to="/plans"
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-medium transition-colors hover:bg-secondary"
          >
            <Target className="size-5" aria-hidden="true" /> الخطط
          </Link>
          <Link
            to="/purchases"
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-medium transition-colors hover:bg-secondary"
          >
            <ShoppingBag className="size-5" aria-hidden="true" /> المشتريات
          </Link>
        </nav>
      </div>
    </AppShell>
  );
}

function SectionHeading({ title, to }: { title: string; to: "/notes" | "/tasks" }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <Button asChild variant="ghost" size="sm" className="min-h-11 gap-1 text-[13px] text-muted-foreground">
        <Link to={to}>
          عرض الكل
          <ArrowLeft className="size-4" />
        </Link>
      </Button>
    </div>
  );
}
