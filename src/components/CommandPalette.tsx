import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  CheckSquare, Home, LayoutGrid, NotebookText, Plus, Settings, ShieldCheck, ShoppingBag, Target,
} from "lucide-react";
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator,
} from "@/components/ui/command";
import { useNotes, useTasks } from "@/lib/data";
import { usePlans } from "@/lib/plans";
import { useAllPurchaseItems, usePurchaseLists } from "@/lib/purchases";
import { plainTextFromHtml } from "@/lib/format";
import { filterCommandItems } from "@/lib/command-search";

const NAV = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/notes", label: "المذكرات", icon: NotebookText },
  { to: "/tasks", label: "المهام", icon: CheckSquare },
  { to: "/plans", label: "الخطط", icon: Target },
  { to: "/purchases", label: "المشتريات", icon: ShoppingBag },
  { to: "/workspaces", label: "مساحات العمل", icon: LayoutGrid },
  { to: "/vault", label: "الخزنة", icon: ShieldCheck },
  { to: "/settings", label: "الإعدادات", icon: Settings },
] as const;

/** لوحة الأوامر السريعة — Ctrl/Cmd + K */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  // The palette mounts in the shell on every page; do not fetch note/task
  // bodies until it is actually opened (cached data still shows instantly).
  const { data: notes = [] } = useNotes(open);
  const { data: tasks = [] } = useTasks(open);
  const { data: plans = [] } = usePlans(null, open);
  const { data: purchaseLists = [] } = usePurchaseLists(open);
  const { data: purchaseItems = [] } = useAllPurchaseItems(open);
  const noteSearchText = useMemo(
    () =>
      new Map(
        notes.map((note) => [
          note.id,
          `${note.title} ${plainTextFromHtml(note.content ?? "")}`,
        ]),
      ),
    [notes],
  );

  const visibleTasks = filterCommandItems(
    tasks, query,
    (task) => [task.title, task.description, task.notes].filter(Boolean).join(" "),
  );
  const visibleNotes = filterCommandItems(
    notes, query,
    (note) => noteSearchText.get(note.id) ?? note.title,
  );
  const visiblePlans = filterCommandItems(
    plans, query,
    (plan) => [plan.title, plan.objective].filter(Boolean).join(" "),
  );
  const visibleLists = filterCommandItems(
    purchaseLists, query,
    (list) => [list.title, list.description, list.notes].filter(Boolean).join(" "),
  );
  const listTitleById = useMemo(
    () => new Map(purchaseLists.map((list) => [list.id, list.title])),
    [purchaseLists],
  );
  const visibleItems = filterCommandItems(
    purchaseItems, query,
    (item) => [item.title, item.store_name, item.brand, item.notes].filter(Boolean).join(" "),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKey);
    const onOpen = () => setOpen(true);
    window.addEventListener("memoflow:open-command-palette", onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("memoflow:open-command-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const go = (to: string, params?: Record<string, string>) => {
    setOpen(false);
    navigate({ to: to as never, params: params as never });
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput value={query} onValueChange={setQuery} placeholder="ابحث أو نفّذ أمراً… (Ctrl + K)" />
      <CommandList>
        <CommandEmpty>لا توجد نتائج.</CommandEmpty>
        <CommandGroup heading="إجراءات سريعة">
          <CommandItem onSelect={() => go("/create")}>
            <Plus /> <span>إنشاء عنصر جديد</span>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="التنقل">
          {NAV.map((n) => (
            <CommandItem key={n.to} onSelect={() => go(n.to)}>
              <n.icon /> <span>{n.label}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        {visibleTasks.length > 0 && (
          <CommandGroup heading="المهام">
            {visibleTasks.map((t) => (
              <CommandItem key={t.id} value={`مهمة ${t.title} ${t.description ?? ""} ${t.notes ?? ""}`} onSelect={() => go("/tasks/$id", { id: t.id })}>
                <CheckSquare /> <span className="truncate">{t.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {visiblePlans.length > 0 && (
          <CommandGroup heading="الخطط">
            {visiblePlans.map((plan) => (
              <CommandItem key={plan.id} value={`خطة ${plan.title} ${plan.objective ?? ""}`} onSelect={() => go("/plans/$id", { id: plan.id })}>
                <Target /> <span className="truncate">{plan.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {visibleLists.length > 0 && (
          <CommandGroup heading="قوائم المشتريات">
            {visibleLists.map((list) => (
              <CommandItem key={list.id} value={`قائمة مشتريات ${list.title} ${list.description ?? ""}`} onSelect={() => go("/purchases/$id", { id: list.id })}>
                <ShoppingBag /> <span className="truncate">{list.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {visibleItems.length > 0 && (
          <CommandGroup heading="أصناف المشتريات">
            {visibleItems.map((item) => (
              <CommandItem key={item.id} value={`صنف ${item.title} ${item.store_name ?? ""} ${item.brand ?? ""}`} onSelect={() => go("/purchases/$id", { id: item.purchase_list_id })}>
                <ShoppingBag /> <span className="truncate">{item.title}</span>
                {listTitleById.get(item.purchase_list_id) && (
                  <span className="ms-auto truncate text-xs text-muted-foreground">{listTitleById.get(item.purchase_list_id)}</span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {visibleNotes.length > 0 && (
          <CommandGroup heading="المذكرات">
            {visibleNotes.map((n) => (
              <CommandItem
                key={n.id}
                value={`ملاحظة ${noteSearchText.get(n.id) ?? n.title}`}
                onSelect={() => go("/notes/$id", { id: n.id })}
              >
                <NotebookText /> <span className="truncate">{n.title || "بدون عنوان"}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}