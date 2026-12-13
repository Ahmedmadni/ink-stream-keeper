import { memo, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  CornerDownLeft,
  GripVertical,
  Indent,
  ListTree,
  Outdent,
  Plus,
  Trash2,
  FileText,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { DictateButton } from "@/components/speech/DictateButton";
import { cn } from "@/lib/utils";
import {
  MAX_SUBITEM_DEPTH,
  subItemDetailsPatch,
  subItemProgressPatch,
  subItemWeight,
  subItemWeightPatch,
  subItemLocalDate,
  subItemSchedulePatch,
  type SubItemSchedulePatch,
  buildTree,
  computeSubItemsProgress,
  nodeProgress,
  createSubItemsFromOutline,
  parseOutline,
  useSubItemMutations,
  useSubItems,
  type SubItem,
  type SubItemNode,
  type SubItemParentType,
} from "@/lib/subitems";
import { useQueryClient } from "@tanstack/react-query";
import { subItemKeys } from "@/lib/subitems";

type Props = {
  parentType: SubItemParentType;
  parentId: string;
  title?: string;
  addPlaceholder?: string;
  /** Show the "حوّل إلى مهمة" action (useful on notes). */
  allowConvertToTask?: boolean;
  readonly?: boolean;
  compact?: boolean;
  /** Called whenever the rollup progress changes (parent can persist it). */
  onProgress?: (pct: number, done: number, total: number) => void;
};

const EMPTY_SUB_ITEMS: SubItem[] = [];

export function SubItemsTree({
  parentType,
  parentId,
  title = "البنود الفرعية",
  addPlaceholder = "أضف بنداً… (Enter للحفظ)",
  allowConvertToTask = false,
  readonly = false,
  compact = false,
  onProgress,
}: Props) {
  const query = useSubItems(parentType, parentId);
  const rows = query.data ?? EMPTY_SUB_ITEMS;
  const m = useSubItemMutations(parentType, parentId);
  const qc = useQueryClient();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const dragId = useRef<string | null>(null);
  const [detail, setDetail] = useState<SubItem | null>(null);

  const tree = useMemo(() => buildTree(rows, parentType === "task"), [rows, parentType]);
  const roll = useMemo(() => computeSubItemsProgress(rows), [rows]);
  const lastReported = useRef("");
  useEffect(() => {
    if (!onProgress || !query.isSuccess) return;
    const signature = `${parentType}:${parentId}:${roll.pct}:${roll.done}:${roll.total}`;
    if (signature === lastReported.current) return;
    lastReported.current = signature;
    onProgress(roll.pct, roll.done, roll.total);
  }, [onProgress, parentId, parentType, query.isSuccess, roll.done, roll.pct, roll.total]);

  const siblingsOf = (parentItemId: string | null) =>
    rows
      .filter((r) => (r.parent_item_id ?? null) === parentItemId)
      .sort((a, b) => a.position - b.position);

  async function addRoot(text: string) {
    const sibs = siblingsOf(null);
    await m.add.mutateAsync({
      title: text,
      parentItemId: null,
      depth: 0,
      position: (sibs.at(-1)?.position ?? -1) + 1,
    });
  }

  /** لصق/كتابة عدة أسطر دفعة واحدة → شجرة كاملة بمستوياتها. */
  async function addBulk(text: string) {
    setBulkBusy(true);
    try {
      const sibs = siblingsOf(null);
      await createSubItemsFromOutline(parentType, parentId, text, {
        startPosition: (sibs.at(-1)?.position ?? -1) + 1,
        flat: parentType === "task",
      });
      qc.invalidateQueries({ queryKey: subItemKeys.list(parentType, parentId) });
    } finally {
      setBulkBusy(false);
    }
  }

  /** Enter داخل بند → بند شقيق جديد تحته مباشرة. */
  function addSibling(node: SubItem) {
    const sibs = siblingsOf(node.parent_item_id ?? null);
    m.add.mutate({
      title: "بند جديد",
      parentItemId: node.parent_item_id ?? null,
      depth: node.depth,
      position: (sibs.at(-1)?.position ?? -1) + 1,
    });
  }

  function addChild(node: SubItem) {
    if (node.depth >= MAX_SUBITEM_DEPTH) return;
    const sibs = siblingsOf(node.id);
    m.add.mutate({
      title: "بند جديد",
      parentItemId: node.id,
      depth: node.depth + 1,
      position: (sibs.at(-1)?.position ?? -1) + 1,
    });
  }

  function descendants(id: string): SubItem[] {
    const out: SubItem[] = [];
    const walk = (pid: string) =>
      rows
        .filter((r) => r.parent_item_id === pid)
        .forEach((c) => {
          out.push(c);
          walk(c.id);
        });
    walk(id);
    return out;
  }

  function indent(node: SubItem) {
    const sibs = siblingsOf(node.parent_item_id ?? null);
    const idx = sibs.findIndex((s) => s.id === node.id);
    const prev = sibs[idx - 1];
    if (!prev || prev.depth + 1 > MAX_SUBITEM_DEPTH) return;
    const shift = prev.depth + 1 - node.depth;
    const subtree = descendants(node.id);
    if (subtree.some((d) => d.depth + shift > MAX_SUBITEM_DEPTH)) {
      toast.error("لا يمكن نقل البند: سيتجاوز أحد البنود الفرعية الحد الأقصى للمستويات.");
      return;
    }
    const kids = siblingsOf(prev.id);
    m.move.mutate([
      {
        id: node.id,
        parent_item_id: prev.id,
        depth: prev.depth + 1,
        position: (kids.at(-1)?.position ?? -1) + 1,
      },
      ...subtree
        .map((d) => ({
          id: d.id,
          parent_item_id: d.parent_item_id,
          depth: d.depth + shift,
          position: d.position,
        })),
    ]);
  }

  function outdent(node: SubItem) {
    if (!node.parent_item_id) return;
    const parent = rows.find((r) => r.id === node.parent_item_id);
    if (!parent) return;
    const uncles = siblingsOf(parent.parent_item_id ?? null);
    const shift = parent.depth - node.depth;
    m.move.mutate([
      {
        id: node.id,
        parent_item_id: parent.parent_item_id,
        depth: parent.depth,
        position: parent.position + 1,
      },
      ...uncles
        .filter((u) => u.position > parent.position)
        .map((u) => ({
          id: u.id,
          parent_item_id: u.parent_item_id,
          depth: u.depth,
          position: u.position + 2,
        })),
      ...descendants(node.id).map((d) => ({
        id: d.id,
        parent_item_id: d.parent_item_id,
        depth: d.depth + shift,
        position: d.position,
      })),
    ]);
  }

  function drop(target: SubItem) {
    const id = dragId.current;
    dragId.current = null;
    if (!id || id === target.id) return;
    const src = rows.find((r) => r.id === id);
    if (!src) return;
    if (descendants(id).some((d) => d.id === target.id)) return; // no cycles
    const sibs = siblingsOf(target.parent_item_id ?? null).filter((s) => s.id !== id);
    const before = sibs.filter((s) => s.position <= target.position);
    const after = sibs.filter((s) => s.position > target.position);
    const ordered = [...before, src, ...after];
    const shift = target.depth - src.depth;
    const subtree = descendants(id);
    if (subtree.some((d) => d.depth + shift < 0 || d.depth + shift > MAX_SUBITEM_DEPTH)) {
      toast.error("لا يمكن نقل البند: سيتجاوز أحد البنود الفرعية الحد المسموح للمستويات.");
      return;
    }
    m.move.mutate([
      ...ordered.map((r, i) => ({
        id: r.id,
        parent_item_id: r.id === id ? (target.parent_item_id ?? null) : (r.parent_item_id ?? null),
        depth: r.id === id ? target.depth : r.depth,
        position: i,
      })),
      ...subtree
        .map((d) => ({
          id: d.id,
          parent_item_id: d.parent_item_id,
          depth: d.depth + shift,
          position: d.position,
        })),
    ]);
  }

  /** Toggling a node cascades to its descendants. */
  function toggle(node: SubItem, next: boolean) {
    m.update.mutate({
      id: node.id,
      patch: {
        done: next,
        status: next ? "done" : "todo",
        progress: next ? 100 : 0,
        done_at: next ? new Date().toISOString() : null,
      },
    });
    descendants(node.id).forEach((d) => {
      if (d.done !== next)
        m.update.mutate({
          id: d.id,
          patch: { done: next, status: next ? "done" : "todo", progress: next ? 100 : 0 },
        });
    });
  }

  const renderNode = (node: SubItemNode): React.ReactNode => {
    const isCollapsed = collapsed.has(node.id);
    const p = nodeProgress(rows, node.id);
    return (
      <li key={node.id}>
        <Row
          compact={compact}
          node={node}
          readonly={readonly}
          collapsed={isCollapsed}
          childCount={node.children.length}
          progress={node.children.length || (parentType !== "task" && p.pct > 0) ? p.pct : null}
          allowConvertToTask={allowConvertToTask}
          onCollapse={() =>
            setCollapsed((s) => {
              const n = new Set(s);
              if (n.has(node.id)) n.delete(node.id);
              else n.add(node.id);
              return n;
            })
          }
          onToggle={(v) => toggle(node, v)}
          onRename={(t) => m.update.mutate({ id: node.id, patch: { title: t } })}
          onPriority={(priority) =>
            m.update.mutate(
              { id: node.id, patch: { priority } },
              { onError: () => toast.error("تعذر حفظ الأولوية") },
            )
          }
          onDetails={() => setDetail(node)}
          onEnter={() => addSibling(node)}
          onDelete={() => m.remove.mutate(node.id)}
          onAddChild={() => addChild(node)}
          onIndent={() => indent(node)}
          onOutdent={() => outdent(node)}
          onConvert={() => m.convertToTask.mutate(node)}
          onDragStart={() => {
            dragId.current = node.id;
          }}
          onDrop={() => drop(node)}
        />
        {!isCollapsed && node.children.length > 0 && (
          <ul className="mt-1.5 space-y-1.5 border-e-2 border-border/70 pe-3 ms-0 me-3">
            {node.children.map(renderNode)}
          </ul>
        )}
      </li>
    );
  };

  return (
    <section className="space-y-3">
      {detail && !readonly && (
        <ItemDetails key={`${parentType}:${parentId}:${detail.id}`} item={detail} allowProgress={parentType !== "task" && !rows.some((r) => r.parent_item_id === detail.id)} onClose={() => setDetail(null)}
          onSave={async (description, notes, schedule, progress) => {
            await m.update.mutateAsync({ id: detail.id, patch: { ...subItemDetailsPatch(description, notes), ...schedule, ...progress } });
          }} />
      )}
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <ListTree className="size-4 text-primary" />
            {title}
          </h3>
          {roll.total > 0 && (
            <span className="text-[11px] font-bold text-muted-foreground">
              {roll.done}/{roll.total} · {roll.pct}%
            </span>
          )}
        </div>
      )}

      {roll.total > 0 && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full bg-gradient-to-l from-primary to-primary/70 transition-all"
            style={{ width: `${roll.pct}%` }}
          />
        </div>
      )}

      {query.isLoading ? (
        <p className="text-xs text-muted-foreground">جارٍ التحميل…</p>
      ) : query.isError ? (
        <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3">
          <p className="text-xs leading-6 text-destructive">
            تعذر تحميل قائمة البنود. لم تُعتبر المهمة فارغة ولم تُغيّر نسبة إنجازها.
          </p>
          <button
            type="button"
            className="mt-2 min-h-10 rounded-xl bg-secondary px-3 text-xs font-semibold"
            onClick={() => {
              void query.refetch();
            }}
          >
            إعادة المحاولة
          </button>
        </div>
      ) : tree.length === 0 ? (
        <p className="text-xs text-muted-foreground">لا توجد بنود بعد — ابدأ بإضافة بند بالأسفل.</p>
      ) : (
        <>
          {parentType === "task" && (
            <p className="text-xs leading-6 text-muted-foreground">
              الأعلى أولوية أولًا، والبنود المكتملة في الأسفل.
            </p>
          )}
          <ul
            aria-label={parentType === "task" ? "قائمة بنود المهمة" : "قائمة البنود"}
            className="space-y-2"
          >
            {tree.map(renderNode)}
          </ul>
        </>
      )}

      {!readonly && !query.isError && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const v = draft.trim();
            if (!v) return;
            try {
              if (parseOutline(v).length > 1) await addBulk(v);
              else await addRoot(v);
              setDraft((current) => (current.trim() === v ? "" : current));
            } catch {
              toast.error("تعذر حفظ البند. حاول مجددًا.");
            }
          }}
          className="flex items-center gap-2"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (!text.includes("\n")) return;
              e.preventDefault();
              setDraft(text);
              void addBulk(text)
                .then(() => setDraft((current) => (current === text ? "" : current)))
                .catch(() => toast.error("تعذر حفظ البنود. حاول مجددًا."));
            }}
            placeholder={addPlaceholder}
            className="min-h-12 min-w-0 flex-1 rounded-2xl bg-card px-4 py-3 text-sm shadow-card outline-none focus:ring-2 focus:ring-primary"
          />
          {!compact && (
            <DictateButton size="sm" onText={(t) => setDraft((d) => (d ? `${d} ${t}` : t))} />
          )}
          <button
            type="submit"
            disabled={bulkBusy || m.add.isPending}
            className="grid size-12 shrink-0 place-items-center rounded-2xl gradient-primary text-primary-foreground shadow-fab disabled:opacity-60"
            aria-label="إضافة بند"
          >
            <Plus className="size-5" />
          </button>
        </form>
      )}

      {!readonly && !compact && (
        <p className="hidden text-[11px] text-muted-foreground sm:block">
          Enter: بند جديد · Tab / Shift+Tab: تفريع أو إرجاع · الصق عدة أسطر لإنشاء شجرة كاملة
          (مسافتان = مستوى أعمق).
        </p>
      )}
    </section>
  );
}

type RowProps = {
  compact?: boolean;
  node: SubItem;
  readonly: boolean;
  collapsed: boolean;
  childCount: number;
  progress: number | null;
  allowConvertToTask: boolean;
  onCollapse: () => void;
  onToggle: (v: boolean) => void;
  onRename: (t: string) => void;
  onPriority: (priority: string) => void;
  onDetails: () => void;
  onEnter: () => void;
  onDelete: () => void;
  onAddChild: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onConvert: () => void;
  onDragStart: () => void;
  onDrop: () => void;
};

const Row = memo(function Row(p: RowProps) {
  const [draft, setDraft] = useState(p.node.title);
  const [over, setOver] = useState(false);
  const original = useRef(p.node.title);
  if (p.node.title !== original.current) {
    original.current = p.node.title;
  }

  return (
    <div
      draggable={!p.readonly && !p.compact}
      onDragStart={p.onDragStart}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        p.onDrop();
      }}
      className={cn(
        "group grid items-center gap-2 rounded-2xl border border-border/60 bg-card p-3 shadow-card transition",
        p.compact
          ? "grid-cols-[auto_minmax(0,1fr)_auto]"
          : "grid-cols-[auto_auto_auto_minmax(0,1fr)_auto]",
        p.node.done && "opacity-70",
        over && "ring-2 ring-primary",
      )}
    >
      {!p.compact &&
        (!p.readonly ? (
          <GripVertical className="size-4 cursor-grab text-muted-foreground/60" aria-hidden />
        ) : (
          <span />
        ))}

      {p.childCount > 0 ? (
        <button
          onClick={p.onCollapse}
          aria-label="طي"
          className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted"
        >
          <ChevronLeft
            className={cn("size-4 transition-transform", !p.collapsed && "-rotate-90")}
          />
        </button>
      ) : !p.compact ? (
        <span className="size-6" />
      ) : null}

      <div className="grid min-h-11 w-10 place-items-center">
        <Checkbox
          className="size-6"
          checked={p.node.done}
          disabled={p.readonly}
          onCheckedChange={(v) => p.onToggle(!!v)}
          aria-label={`إنجاز ${p.node.title}`}
        />
      </div>

      <div className="min-w-0">
        {p.readonly ? (
          <p className={cn("truncate text-sm font-semibold", p.node.done && "line-through")}>
            {p.node.title}
          </p>
        ) : (
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              const t = draft.trim();
              if (t && t !== p.node.title) p.onRename(t);
              else if (!t) setDraft(p.node.title);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
                p.onEnter();
              }
              if (e.key === "Tab" && !p.compact) {
                e.preventDefault();
                if (e.shiftKey) p.onOutdent();
                else p.onIndent();
              }
            }}
            className={cn(
              "min-h-11 w-full bg-transparent text-base font-medium outline-none",
              p.node.done && "line-through",
            )}
          />
        )}
        {p.compact && !p.readonly && (
          <select
            aria-label={`أولوية ${p.node.title}`}
            value={
              p.node.priority === "high" || p.node.priority === "low" ? p.node.priority : "med"
            }
            onChange={(event) => p.onPriority(event.target.value)}
            className={cn(
              "min-h-10 max-w-full rounded-lg bg-secondary px-2 text-xs font-medium",
              p.node.priority === "high" && "bg-destructive/10 text-destructive",
            )}
          >
            <option value="high">أولوية عالية</option>
            <option value="med">أولوية متوسطة</option>
            <option value="low">أولوية منخفضة</option>
          </select>
        )}
        {(p.progress !== null || p.node.converted_task_id) && (
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            {p.progress !== null && <span>{p.progress}% مكتمل</span>}
            {p.node.converted_task_id && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 font-bold text-primary">
                مهمة
              </span>
            )}
          </div>
        )}
      </div>

      {!p.readonly && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-end gap-0.5",
            !p.compact && "col-span-full sm:col-auto",
          )}
        >
          {!p.compact && p.node.depth < MAX_SUBITEM_DEPTH && (
            <button
              onClick={p.onAddChild}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"
              aria-label="بند فرعي"
            >
              <Plus className="size-4" />
            </button>
          )}
          {!p.compact && (
            <button
              onClick={p.onIndent}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"
              aria-label="إزاحة لليمين"
            >
              <Indent className="size-4" />
            </button>
          )}
          {!p.compact && (
            <button
              onClick={p.onOutdent}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"
              aria-label="إزاحة لليسار"
            >
              <Outdent className="size-4" />
            </button>
          )}
          {p.allowConvertToTask && !p.node.converted_task_id && (
            <button
              onClick={p.onConvert}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"
              aria-label="تحويل إلى مهمة"
            >
              <CornerDownLeft className="size-4" />
            </button>
          )}
          <button type="button" onClick={p.onDetails} aria-label={`تفاصيل ${p.node.title}`} className="grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-muted">
            <FileText className="size-5" />
          </button>
          <button
            onClick={p.onDelete}
            className="grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`حذف ${p.node.title}`}
          >
            <Trash2 className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
});

function ItemDetails({ item, allowProgress, onClose, onSave }: { item: SubItem; allowProgress: boolean; onClose: () => void; onSave: (description: string, notes: string, schedule: SubItemSchedulePatch, progress: Partial<SubItem>) => Promise<void> }) {
  const [description, setDescription] = useState(item.description ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [priority, setPriority] = useState(item.priority);
  const [start, setStart] = useState(subItemLocalDate(item.start_at));
  const [end, setEnd] = useState(subItemLocalDate(item.end_at));
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(String(item.done ? 100 : item.progress));
  const [weight, setWeight] = useState(String(subItemWeight(item)));
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl">
        <DialogTitle className="pe-8">تفاصيل البند</DialogTitle>
        <DialogDescription>{item.title}</DialogDescription>
        <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          let schedule: SubItemSchedulePatch;
          try { schedule = subItemSchedulePatch(item, priority, start, end); }
          catch { toast.error("تحقق من الأولوية والمواعيد؛ يجب ألا تسبق النهاية البداية."); return; }
          setSaving(true);
          try { await onSave(description, notes, schedule, allowProgress ? { ...subItemProgressPatch(item, Number(progress)), ...subItemWeightPatch(item, Number(weight)) } : {}); onClose(); }
          catch { toast.error("تعذر حفظ التفاصيل. حاول مجددًا."); }
          finally { setSaving(false); }
        }}>
          <label className="block space-y-2 text-sm">الوصف<textarea disabled={saving} value={description} onChange={(e) => setDescription(e.target.value)} className="block min-h-24 w-full rounded-xl border bg-background p-3" /></label>
          <label className="block space-y-2 text-sm">الملاحظات<textarea disabled={saving} value={notes} onChange={(e) => setNotes(e.target.value)} className="block min-h-24 w-full rounded-xl border bg-background p-3" /></label>
          <label className="block space-y-2 text-sm">الأولوية<select disabled={saving} value={priority} onChange={(e) => setPriority(e.target.value)} className="block min-h-11 w-full rounded-xl border bg-background p-2">{!["low", "med", "high"].includes(item.priority) && <option value={item.priority}>الأولوية الحالية</option>}<option value="low">منخفضة</option><option value="med">متوسطة</option><option value="high">عالية</option></select></label>
          <label className="block space-y-2 text-sm">تاريخ البداية<input type="datetime-local" disabled={saving} value={start} onChange={(e) => setStart(e.target.value)} className="block min-h-11 w-full rounded-xl border bg-background p-2" /></label>
          <label className="block space-y-2 text-sm">تاريخ النهاية<input type="datetime-local" disabled={saving} value={end} onChange={(e) => setEnd(e.target.value)} className="block min-h-11 w-full rounded-xl border bg-background p-2" /></label>
          {allowProgress && <label className="block space-y-2 text-sm">نسبة الإنجاز (%)<input type="number" min={0} max={100} step={1} required disabled={saving} value={progress} onChange={(e) => setProgress(e.target.value)} className="block min-h-11 w-full rounded-xl border bg-background p-2" /></label>}
          {allowProgress && <label className="block space-y-2 text-sm">الوزن النسبي (1–100)<input type="number" min={1} max={100} step={1} required disabled={saving} value={weight} onChange={(e) => setWeight(e.target.value)} className="block min-h-11 w-full rounded-xl border bg-background p-2" /><span className="block text-xs text-muted-foreground">يحدد مساهمة البند في إنجاز البند الرئيسي؛ الوزن الافتراضي 1.</span></label>}
          <div className="flex gap-2"><button type="submit" disabled={saving} className="min-h-11 flex-1 rounded-xl bg-primary text-primary-foreground disabled:opacity-60">{saving ? "جارٍ الحفظ…" : "حفظ"}</button><button type="button" disabled={saving} onClick={onClose} className="min-h-11 rounded-xl border px-4">إلغاء</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
