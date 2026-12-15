import { useEditor, useEditorState, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import TextAlign from "@tiptap/extension-text-align";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import Typography from "@tiptap/extension-typography";
import CharacterCount from "@tiptap/extension-character-count";
import { TextStyle, FontFamily, FontSize } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import {
  Bold, Italic, Underline as UIcon, Strikethrough, Heading1, Heading2, Heading3, ALargeSmall,
  List, ListOrdered, ListChecks, Quote, Highlighter, Link as LinkIcon,
  Image as ImgIcon, AlignRight, AlignCenter, AlignLeft, Undo2, Redo2,
  Table as TableIcon, Code2, Minus, Superscript as SupIcon, Subscript as SubIcon,
  Palette, Pilcrow, Type, Plus, Trash2, Rows3, Columns3, Merge, Split, Paperclip,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ToolButton } from "@/components/ToolButton";
import { DictateButton } from "@/components/speech/DictateButton";
import { checkInlineImage, isSafeLinkHref, normalizeLinkUrl } from "@/lib/editor-insert";

export type RichEditorHandle = Editor;

export function RichEditor({
  value,
  onChange,
  onAddAttachment,
  placeholder = "ابدأ الكتابة...",
  editable = true,
  showCount = false,
  toolbarMode = "full",
  paperMode = false,
  onEditorReady,
}: {
  value: string;
  onChange?: (html: string) => void;
  onAddAttachment?: (file: File) => void;
  placeholder?: string;
  editable?: boolean;
  showCount?: boolean;
  toolbarMode?: "full" | "compact" | "none";
  paperMode?: boolean;
  onEditorReady?: (editor: Editor | null) => void;
}) {
  const initial = normalizeToHtml(value);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editable,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, underline: false }),
      Placeholder.configure({ placeholder }),
      Underline,
      Highlight.configure({ multicolor: false }),
      Link.configure({ openOnClick: false, autolink: true, validate: isSafeLinkHref }),
      Image.configure({ inline: false, allowBase64: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TextAlign.configure({ types: ["heading", "paragraph"], defaultAlignment: "right" }),
      Typography,
      CharacterCount,
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      Subscript,
      Superscript,
      Table.configure({ resizable: false, HTMLAttributes: { class: "mf-table" } }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: initial,
    editorProps: {
      attributes: {
        dir: "rtl",
        class:
          "prose-mf min-h-[220px] focus:outline-none text-[15px] leading-relaxed",
      },
    },
    onUpdate({ editor }) {
      onChange?.(editor.getHTML());
    },
  });

  // Sync external value when switching notes
  useEffect(() => {
    if (!editor) return;
    const html = normalizeToHtml(value);
    if (html !== editor.getHTML()) {
      editor.commands.setContent(html, { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editable, editor]);

  useEffect(() => {
    onEditorReady?.(editor);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);

  if (!editor) return <div className="min-h-[220px] animate-pulse rounded-2xl bg-muted/40" />;

  return (
    <div className="space-y-3">
      {editable && toolbarMode === "full" && <Toolbar editor={editor} onAddAttachment={onAddAttachment} />}
      {editable && toolbarMode === "compact" && <CompactToolbar editor={editor} onAddAttachment={onAddAttachment} />}
      <div className={paperMode ? "bg-transparent" : "rounded-2xl bg-card p-4 shadow-card"}>
        <EditorContent editor={editor} />
      </div>
      {showCount && editable && (
        <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
          <span>{editor.storage.characterCount.words()} كلمة · {editor.storage.characterCount.characters()} حرف</span>
          <span>~{Math.max(1, Math.ceil(editor.storage.characterCount.words() / 180))} د قراءة</span>
        </div>
      )}
    </div>
  );
}


/** Guarded inline-image insertion shared by the full and compact toolbars. */
function insertImageFile(editor: Editor, file: File) {
  const check = checkInlineImage(file);
  if (!check.ok) {
    window.alert(check.message);
    return;
  }
  const document = editor.state.doc;
  const selection = editor.state.selection;
  const reader = new FileReader();
  reader.onload = () => {
    // Drop the result if the note, cursor or editability changed meanwhile,
    // so a slow read can never land in the wrong note or position.
    if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== document || !editor.state.selection.eq(selection)) return;
    if (typeof reader.result === "string") editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run();
  };
  reader.readAsDataURL(file);
}

/** Link insert/edit/remove shared by both toolbars; empty input removes. */
function promptForLink(editor: Editor) {
  const previous = editor.getAttributes("link").href as string | undefined;
  const raw = window.prompt("رابط:", previous ?? "https://");
  if (raw === null) return;
  if (!raw.trim()) {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    return;
  }
  const href = normalizeLinkUrl(raw);
  if (!href) {
    window.alert("الرابط غير صالح أو غير آمن، فلم يتم إدراجه. استخدم رابطًا يبدأ بـ https:// أو بريدًا أو رقم هاتف.");
    return;
  }
  editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
}

/** Dictated speech is plain text; never let it be parsed as HTML markup. */
function insertDictatedText(editor: Editor, text: string) {
  if (!text.trim()) return;
  editor.chain().focus().insertContent({ type: "text", text: `${text} ` }).run();
}

const FONT_SIZES = ["12px", "14px", "15px", "16px", "18px", "20px", "24px", "28px"];

function FontSizeSelect({ editor, workspace = false }: { editor: Editor; workspace?: boolean }) {
  const current = (editor.getAttributes("textStyle").fontSize as string | undefined) ?? "";
  return (
    <label className={workspace ? "relative grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background focus-within:ring-2 focus-within:ring-primary" : ""}>
      {workspace && <ALargeSmall className="size-4" aria-hidden="true" />}
      <select aria-label="حجم الخط" title="حجم الخط" value={current}
        onChange={(e) => {
          const chain = editor.chain().focus();
          if (e.target.value) chain.setFontSize(e.target.value).run();
          else chain.unsetFontSize().run();
        }}
        className={workspace ? "absolute inset-0 size-full cursor-pointer opacity-0" : "h-11 max-w-28 rounded-xl border border-border bg-background px-2 text-xs"}>
        <option value="">حجم الخط</option>
        {FONT_SIZES.map((size) => <option key={size} value={size}>{parseInt(size, 10)}</option>)}
      </select>
    </label>
  );
}

function useHistoryState(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({ canUndo: e.can().undo(), canRedo: e.can().redo() }),
  });
}

/** Compact, keyboard-accessible groups for tablet and notebook writing. */
export function CompactToolbar({ editor, onAddAttachment, workspace = false }: { editor: Editor; onAddAttachment?: (file: File) => void; workspace?: boolean }) {
  const [group, setGroup] = useState<"text" | "paragraph" | "insert">("text");
  const color = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const history = useHistoryState(editor);
  const actions = [
    ["text", "تنسيق النص"], ["paragraph", "الفقرات"], ["insert", "إدراج"],
  ] as const;
  return (
    <div className={"rounded-2xl border border-border bg-card/95 p-2 shadow-sm " + (workspace ? "flex w-full min-w-0 flex-wrap items-center gap-1 sm:flex-nowrap sm:gap-2" : "min-w-0")}>
      <div className="flex min-w-0 max-w-full shrink-0 gap-1 overflow-x-auto" role="tablist" aria-label="مجموعات أدوات الكتابة">
        {actions.map(([key, label]) => (
          <ToolButton key={key} role="tab" aria-selected={group === key} label={label} active={group === key}
            onClick={() => setGroup(key)}
            className={workspace ? "rounded-xl" : "min-w-11 px-3 text-sm font-semibold"}>
            {workspace ? key === "text" ? <Type className="size-5"/> : key === "paragraph" ? <Pilcrow className="size-5"/> : <TableIcon className="size-5"/> : label}
          </ToolButton>
        ))}
      </div>
      <div className={(workspace ? "min-w-0 basis-full overflow-x-auto whitespace-nowrap sm:basis-auto sm:flex-1" : "mt-2 min-w-0 flex-wrap overflow-x-auto") + " flex items-center gap-1"} role="tabpanel" aria-label="أدوات الكتابة">
        {group === "text" && (
          <>
            <label className={workspace ? "relative grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background focus-within:ring-2 focus-within:ring-primary" : ""}>
              {workspace && <Type className="size-4" aria-hidden="true"/>}
              <select aria-label="خط الكتابة" title="خط الكتابة" value={editor.getAttributes("textStyle").fontFamily || "IBM Plex Sans Arabic"}
                onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
                className={workspace ? "absolute inset-0 size-full cursor-pointer opacity-0" : "min-h-11 max-w-40 rounded-xl border border-border bg-background px-2 text-xs"}>
                <option value="IBM Plex Sans Arabic">IBM عربي</option><option value="Aref Ruqaa">عارف رقعة</option>
              </select>
            </label>
            <FontSizeSelect editor={editor} workspace={workspace} />
            <Btn label="عريض" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="size-4" /></Btn>
            <Btn label="مائل" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="size-4" /></Btn>
            <Btn label="تسطير" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><UIcon className="size-4" /></Btn>
            <Btn label="يتوسطه خط" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="size-4" /></Btn>
            <Btn label="تظليل" active={editor.isActive("highlight")} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter className="size-4" /></Btn>
            <Btn label="لون الخط" active={!!editor.getAttributes("textStyle").color} onClick={() => color.current?.click()}><Palette className="size-4" /></Btn>
            <Btn label="حرف مرتفع" active={editor.isActive("superscript")} onClick={() => editor.chain().focus().toggleSuperscript().run()}><SupIcon className="size-4" /></Btn>
            <Btn label="حرف منخفض" active={editor.isActive("subscript")} onClick={() => editor.chain().focus().toggleSubscript().run()}><SubIcon className="size-4" /></Btn>
          </>
        )}
        {group === "paragraph" && (
          <>
            <Btn label="عنوان رئيسي" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 className="size-4" /></Btn>
            <Btn label="عنوان فرعي" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="size-4" /></Btn>
            <Btn label="عنوان صغير" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="size-4" /></Btn>
            <Btn label="فقرة" active={editor.isActive("paragraph")} onClick={() => editor.chain().focus().setParagraph().run()}><Pilcrow className="size-4" /></Btn>
            <Btn label="قائمة" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="size-4" /></Btn>
            <Btn label="قائمة مرقمة" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="size-4" /></Btn>
            <Btn label="مهام" active={editor.isActive("taskList")} onClick={() => editor.chain().focus().toggleTaskList().run()}><ListChecks className="size-4" /></Btn>
            <Btn label="محاذاة يمين" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight className="size-4" /></Btn>
            <Btn label="محاذاة وسط" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter className="size-4" /></Btn>
            <Btn label="محاذاة يسار" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft className="size-4" /></Btn>
          </>
        )}
        {group === "insert" && (
          <>
            <TableTools editor={editor} />
            <Btn label="إدراج أو تعديل رابط" active={editor.isActive("link")} onClick={() => promptForLink(editor)}><LinkIcon className="size-4" /></Btn>
            <Btn label="إدراج صورة داخل الصفحة" onClick={() => imageInput.current?.click()}><ImgIcon className="size-4" /></Btn>
            <Btn label="اقتباس" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="size-4" /></Btn>
            <Btn label="كتلة كود" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code2 className="size-4" /></Btn>
            <Btn label="فاصل" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus className="size-4" /></Btn>
            <DictateButton size="sm" live label="إملاء صوتي داخل الصفحة"
              onText={(t) => insertDictatedText(editor, t)}
              onAudioFile={onAddAttachment} />
            {onAddAttachment && <Btn label="إرفاق ملف" onClick={() => upload.current?.click()}><Paperclip className="size-4" /></Btn>}
          </>
        )}
        <Divider />
        <Btn label="تراجع النص" disabled={!history.canUndo} onClick={() => editor.chain().focus().undo().run()}><Undo2 className="size-4" /></Btn>
        <Btn label="إعادة النص" disabled={!history.canRedo} onClick={() => editor.chain().focus().redo().run()}><Redo2 className="size-4" /></Btn>
      </div>
      <input type="color" ref={color} className="sr-only" aria-label="لون الخط"
        onChange={(event) => editor.chain().focus().setColor(event.target.value).run()} />
      <input type="file" ref={imageInput} accept="image/png,image/jpeg,image/gif,image/webp,image/avif" hidden onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) insertImageFile(editor, file);
      }} />
      <input type="file" ref={upload} hidden onChange={(event) => {
        const f = event.target.files?.[0];
        if (f) onAddAttachment?.(f);
        event.target.value = "";
      }} />
    </div>
  );
}

function Toolbar({ editor, onAddAttachment }: { editor: Editor; onAddAttachment?: (f: File) => void }) {
  const imgInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const colorInput = useRef<HTMLInputElement>(null);
  const history = useHistoryState(editor);

  return (
    <div className="sticky top-0 z-10 -mx-1 overflow-x-auto rounded-2xl bg-card/95 px-2 py-2 shadow-card backdrop-blur">
      <div className="flex items-center gap-1">
        <select aria-label="خط الكتابة" title="خط الكتابة" value={editor.getAttributes("textStyle").fontFamily || "IBM Plex Sans Arabic"}
          onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
          className="h-11 max-w-32 rounded-xl border border-border bg-background px-2 text-xs">
          <option value="IBM Plex Sans Arabic">IBM عربي</option><option value="Aref Ruqaa">عارف رقعة</option>
        </select>
        <FontSizeSelect editor={editor} />
        <Divider />
        <Btn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")} label="عريض"><Bold className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")} label="مائل"><Italic className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive("underline")} label="تسطير"><UIcon className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive("strike")} label="يتوسطه خط"><Strikethrough className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleHighlight().run()} active={editor.isActive("highlight")} label="تظليل"><Highlighter className="size-4" /></Btn>
        <Btn onClick={() => colorInput.current?.click()} active={!!editor.getAttributes("textStyle").color} label="لون النص"><Palette className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleSuperscript().run()} active={editor.isActive("superscript")} label="مرتفع"><SupIcon className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleSubscript().run()} active={editor.isActive("subscript")} label="منخفض"><SubIcon className="size-4" /></Btn>
        <Divider />
        <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive("heading", { level: 1 })} label="عنوان 1"><Heading1 className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })} label="عنوان 2"><Heading2 className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive("heading", { level: 3 })} label="عنوان 3"><Heading3 className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().setParagraph().run()} active={editor.isActive("paragraph")} label="فقرة"><Pilcrow className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive("blockquote")} label="اقتباس"><Quote className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleCodeBlock().run()} active={editor.isActive("codeBlock")} label="كود"><Code2 className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().setHorizontalRule().run()} label="فاصل"><Minus className="size-4" /></Btn>
        <Divider />
        <DictateButton
          size="sm"
          live
          label="إملاء صوتي داخل المحرر"
          className="!bg-transparent !shadow-none hover:bg-primary-soft"
          onText={(t) => insertDictatedText(editor, t)}
          onAudioFile={onAddAttachment}
        />
        <Divider />
        <Btn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive("bulletList")} label="قائمة"><List className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")} label="قائمة مرقمة"><ListOrdered className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive("taskList")} label="قائمة مهام"><ListChecks className="size-4" /></Btn>
        <Divider />
        <Btn onClick={() => editor.chain().focus().setTextAlign("right").run()} active={editor.isActive({ textAlign: "right" })} label="يمين"><AlignRight className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().setTextAlign("center").run()} active={editor.isActive({ textAlign: "center" })} label="وسط"><AlignCenter className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().setTextAlign("left").run()} active={editor.isActive({ textAlign: "left" })} label="يسار"><AlignLeft className="size-4" /></Btn>
        <Divider />
        <Btn onClick={() => promptForLink(editor)} active={editor.isActive("link")} label="رابط"><LinkIcon className="size-4" /></Btn>
        <Btn onClick={() => imgInput.current?.click()} label="صورة"><ImgIcon className="size-4" /></Btn>
        <TableTools editor={editor} />
        {onAddAttachment && (
          <Btn onClick={() => fileInput.current?.click()} label="ملف مرفق"><Paperclip className="size-4" /></Btn>
        )}
        <Divider />
        <Btn onClick={() => editor.chain().focus().undo().run()} disabled={!history.canUndo} label="تراجع"><Undo2 className="size-4" /></Btn>
        <Btn onClick={() => editor.chain().focus().redo().run()} disabled={!history.canRedo} label="إعادة"><Redo2 className="size-4" /></Btn>
      </div>
      <input ref={imgInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" hidden onChange={(e) => {
        const f = e.target.files?.[0]; if (f) insertImageFile(editor, f); e.target.value = "";
      }} />
      <input ref={fileInput} type="file" hidden onChange={(e) => {
        const f = e.target.files?.[0]; if (f && onAddAttachment) onAddAttachment(f); e.target.value = "";
      }} />
      <input ref={colorInput} type="color" hidden onChange={(e) => {
        editor.chain().focus().setColor(e.target.value).run();
      }} />
    </div>
  );
}

function TableTools({ editor }: { editor: Editor }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [header, setHeader] = useState(true);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      inTable: e.isActive("table"),
      merge: e.can().mergeCells(),
      split: e.can().splitCell(),
      addRow: e.can().addRowAfter(),
      addRowBefore: e.can().addRowBefore(),
      addColumnBefore: e.can().addColumnBefore(),
      addColumn: e.can().addColumnAfter(),
      deleteRow: e.can().deleteRow(),
      deleteColumn: e.can().deleteColumn(),
      toggleHeader: e.can().toggleHeaderRow(),
      toggleHeaderColumn: e.can().toggleHeaderColumn(),
      deleteTable: e.can().deleteTable(),
    }),
  });
  const sizes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1" role="group" aria-label="أدوات الجدول">
      {state.inTable ? (
        <>
          <ToolButton label="إضافة صف قبل الحالي" disabled={!state.addRowBefore} onClick={() => editor.chain().focus().addRowBefore().run()}><Plus className="size-3" /><Rows3 className="size-4" /></ToolButton>
          <ToolButton label="إضافة صف بعد الحالي" disabled={!state.addRow} onClick={() => editor.chain().focus().addRowAfter().run()}><Rows3 className="size-4" /><Plus className="size-3" /></ToolButton>
          <ToolButton label="إضافة عمود قبل الحالي" disabled={!state.addColumnBefore} onClick={() => editor.chain().focus().addColumnBefore().run()}><Plus className="size-3" /><Columns3 className="size-4" /></ToolButton>
          <ToolButton label="إضافة عمود بعد الحالي" disabled={!state.addColumn} onClick={() => editor.chain().focus().addColumnAfter().run()}><Columns3 className="size-4" /><Plus className="size-3" /></ToolButton>
          <ToolButton label="حذف الصف" disabled={!state.deleteRow} onClick={() => { if (window.confirm("حذف صف؟")) editor.chain().focus().deleteRow().run(); }}><Rows3 className="size-4" /><Minus className="size-3" /></ToolButton>
          <ToolButton label="حذف العمود" disabled={!state.deleteColumn} onClick={() => { if (window.confirm("حذف عمود؟")) editor.chain().focus().deleteColumn().run(); }}><Columns3 className="size-4" /><Minus className="size-3" /></ToolButton>
          <ToolButton label="دمج الخلايا المحددة" disabled={!state.merge} onClick={() => editor.chain().focus().mergeCells().run()}><Merge className="size-4" /></ToolButton>
          <ToolButton label="تقسيم الخلية" disabled={!state.split} onClick={() => editor.chain().focus().splitCell().run()}><Split className="size-4" /></ToolButton>
          <ToolButton label="تبديل صف العناوين" disabled={!state.toggleHeader} onClick={() => editor.chain().focus().toggleHeaderRow().run()}><TableIcon className="size-4" /></ToolButton>
          <ToolButton label="تبديل عمود العناوين" disabled={!state.toggleHeaderColumn} onClick={() => editor.chain().focus().toggleHeaderColumn().run()}><Columns3 className="size-4" /><Heading1 className="size-3" /></ToolButton>
          <ToolButton label="حذف الجدول" disabled={!state.deleteTable} onClick={() => { if (window.confirm("حذف الجدول بالكامل؟")) editor.chain().focus().deleteTable().run(); }}><Trash2 className="size-4" /></ToolButton>
        </>
      ) : (
        <>
          <select aria-label="عدد صفوف الجدول" title="عدد الصفوف" value={rows} onChange={e => setRows(Number(e.target.value))} className="h-11 rounded-lg border border-border bg-background px-1 text-xs">
            {sizes.map(n => <option key={n} value={n}>{n} صف</option>)}
          </select>
          <select aria-label="عدد أعمدة الجدول" title="عدد الأعمدة" value={cols} onChange={e => setCols(Number(e.target.value))} className="h-11 rounded-lg border border-border bg-background px-1 text-xs">
            {sizes.map(n => <option key={n} value={n}>{n} عمود</option>)}
          </select>
          <ToolButton label="صف عناوين" active={header} aria-pressed={header} onClick={() => setHeader(v => !v)}><Heading1 className="size-4" /></ToolButton>
          <ToolButton label="إدراج جدول" onClick={() => editor.chain().focus().insertTable({ rows, cols, withHeaderRow: header }).run()}><TableIcon className="size-4" /></ToolButton>
        </>
      )}
    </div>
  );
}

function Btn({
  onClick, active, disabled, label, children,
}: { onClick: () => void; active?: boolean; disabled?: boolean; label: string; children: React.ReactNode }) {
  return <ToolButton label={label} active={active} disabled={disabled} onClick={onClick}>{children}</ToolButton>;
}

function Divider() {
  return <span className="mx-0.5 h-6 w-px shrink-0 bg-border" />;
}

function normalizeToHtml(value: string): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (trimmed.startsWith("<")) return value;
  // Plain seed text → wrap each line in a paragraph
  return trimmed
    .split(/\n+/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
