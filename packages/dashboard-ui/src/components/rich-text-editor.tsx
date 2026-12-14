"use client";

import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Content, Editor, Extensions, JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { FontSize, TextStyle } from "@tiptap/extension-text-style";
import {
  BoldIcon,
  CheckIcon,
  ChevronDownIcon,
  CodeIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  QuoteIcon,
  Redo2Icon,
  StrikethroughIcon,
  UnderlineIcon,
  Undo2Icon,
  UnlinkIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@osthelia/dashboard-ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@osthelia/dashboard-ui/components/dropdown-menu";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { cn } from "@osthelia/dashboard-ui/lib/utils";

type RichTextEditorLabels = {
  bold: string;
  italic: string;
  strike: string;
  heading2: string;
  heading3: string;
  bulletList: string;
  orderedList: string;
  quote: string;
  rule: string;
  link: string;
  unlink: string;
  undo: string;
  redo: string;
  linkPlaceholder: string;
  linkApply: string;
  linkCancel: string;
  /** Accessible name of the toolbar. */
  toolbar: string;
  /** Only shown with the `underline` option. */
  underline?: string | undefined;
  /** Only shown with the `codeBlock` option. */
  codeBlock?: string | undefined;
  /** Name of the style menu, shown with the `headingMenu` option. */
  textStyle?: string | undefined;
  paragraph?: string | undefined;
  /** Name of each level offered by the `headingMenu` option. */
  headings?: Partial<Record<1 | 2 | 3 | 4 | 5 | 6, string>> | undefined;
  /** Name of the size menu, shown with the `fontSizes` option. */
  textSize?: string | undefined;
  defaultSize?: string | undefined;
};

type RichTextEditorProps = {
  id?: string | undefined;
  /** Tiptap JSON document or HTML string. Read once, then the editor owns the content. */
  value: Content;
  /** Receives the JSON document, and the editor for the callers that store HTML (`editor.getHTML()`). */
  onChange: (value: JSONContent, editor: Editor) => void;
  /** Adds an underline button. */
  underline?: boolean | undefined;
  /** Adds a code block button and keeps inline code. */
  codeBlock?: boolean | undefined;
  /** Heading levels the content may hold. The toolbar always offers 2 and 3. */
  headingLevels?: (1 | 2 | 3 | 4 | 5 | 6)[] | undefined;
  /** Replaces the two heading buttons with a style menu offering these levels (they must be in `headingLevels`). */
  headingMenu?: (1 | 2 | 3 | 4 | 5 | 6)[] | undefined;
  /** Adds a text size menu with these CSS sizes, "18px" for instance. */
  fontSizes?: string[] | undefined;
  /** More Tiptap extensions (image, text color...). Read once. */
  extensions?: Extensions | undefined;
  /** More toolbar buttons, after the built-in ones. */
  toolbarExtra?: ((editor: Editor) => React.ReactNode) | undefined;
  labels: RichTextEditorLabels;
  invalid?: boolean | undefined;
  describedBy?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
};

type ExtensionOptions = Pick<RichTextEditorProps, "underline" | "codeBlock" | "headingLevels" | "extensions" | "fontSizes">;

// Only nodes the public page can render: the caller opts into anything beyond the default set
function buildExtensions({ underline, codeBlock, headingLevels = [2, 3], extensions = [], fontSizes }: ExtensionOptions): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: headingLevels },
      ...(codeBlock ? {} : { codeBlock: false, code: false }),
      ...(underline ? {} : { underline: false }),
      link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto"], HTMLAttributes: { rel: "noopener noreferrer nofollow" } },
    }),
    ...(fontSizes ? [TextStyle, FontSize] : []),
    ...extensions,
  ];
}

const CONTENT_STYLES = cn(
  "[&_.ProseMirror]:min-h-40 [&_.ProseMirror]:px-3.5 [&_.ProseMirror]:py-3 [&_.ProseMirror]:text-base [&_.ProseMirror]:leading-relaxed [&_.ProseMirror]:outline-none md:[&_.ProseMirror]:text-sm",
  "[&_.ProseMirror_p]:my-2 [&_.ProseMirror_p:first-child]:mt-0 [&_.ProseMirror_p:last-child]:mb-0",
  "[&_.ProseMirror_h1]:mt-5 [&_.ProseMirror_h1]:mb-2 [&_.ProseMirror_h1]:text-2xl [&_.ProseMirror_h1]:font-bold [&_.ProseMirror_h1:first-child]:mt-0",
  "[&_.ProseMirror_h4]:mt-3 [&_.ProseMirror_h4]:mb-1 [&_.ProseMirror_h4]:font-semibold [&_.ProseMirror_h4:first-child]:mt-0",
  "[&_.ProseMirror_h2]:mt-4 [&_.ProseMirror_h2]:mb-2 [&_.ProseMirror_h2]:text-xl [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h2:first-child]:mt-0",
  "[&_.ProseMirror_h3]:mt-3 [&_.ProseMirror_h3]:mb-1.5 [&_.ProseMirror_h3]:text-lg [&_.ProseMirror_h3]:font-semibold [&_.ProseMirror_h3:first-child]:mt-0",
  "[&_.ProseMirror_ul]:my-2 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ol]:my-2 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6",
  "[&_.ProseMirror_blockquote]:my-2 [&_.ProseMirror_blockquote]:border-l-2 [&_.ProseMirror_blockquote]:border-primary/50 [&_.ProseMirror_blockquote]:pl-4 [&_.ProseMirror_blockquote]:text-muted-foreground",
  "[&_.ProseMirror_hr]:my-4 [&_.ProseMirror_hr]:border-border [&_.ProseMirror_a]:text-primary [&_.ProseMirror_a]:underline [&_.ProseMirror_a]:underline-offset-2",
  "[&_.ProseMirror_img]:my-3 [&_.ProseMirror_img]:max-w-full [&_.ProseMirror_img]:rounded-lg",
  "[&_.ProseMirror_pre]:my-3 [&_.ProseMirror_pre]:overflow-x-auto [&_.ProseMirror_pre]:rounded-lg [&_.ProseMirror_pre]:bg-muted [&_.ProseMirror_pre]:p-3 [&_.ProseMirror_pre]:text-xs",
  "[&_.ProseMirror_code]:rounded [&_.ProseMirror_code]:bg-muted [&_.ProseMirror_code]:px-1",
);

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean | undefined;
  disabled?: boolean | undefined;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the selection in the editor when a button is pressed
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(active && "bg-accent text-accent-foreground")}
    >
      {children}
    </Button>
  );
}

// Toolbar dropdown showing the current choice, the focus goes back to the text once it closes
function ToolbarMenu({
  label,
  value,
  options,
  disabled,
  onSelect,
  className,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean | undefined;
  onSelect: (value: string) => void;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="sm" aria-label={label} title={label} disabled={disabled} className={cn("justify-between", className)}>
          <span className="truncate">{options.find((option) => option.value === value)?.label ?? value}</span>
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
        <DropdownMenuRadioGroup value={value} onValueChange={onSelect}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />;
}

function LinkBar({ editor, labels, onClose }: { editor: Editor; labels: RichTextEditorLabels; onClose: () => void }) {
  const [href, setHref] = React.useState<string>(() => (editor.getAttributes("link").href as string | undefined) ?? "");

  function apply() {
    const value = href.trim();
    if (value) editor.chain().focus().extendMarkRange("link").setLink({ href: value }).run();
    else editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose();
  }

  return (
    <div className="flex items-center gap-2 border-t border-border p-2">
      <Input
        autoFocus
        type="url"
        value={href}
        placeholder={labels.linkPlaceholder}
        aria-label={labels.link}
        className="h-8"
        onChange={(event) => setHref(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          } else if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      />
      <Button type="button" size="icon-sm" aria-label={labels.linkApply} title={labels.linkApply} onClick={apply}>
        <CheckIcon />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={labels.linkCancel} title={labels.linkCancel} onClick={onClose}>
        <XIcon />
      </Button>
    </div>
  );
}

/** Rich text field with a formatting toolbar. Emits the content as a Tiptap JSON document. */
function RichTextEditor({
  id,
  value,
  onChange,
  labels,
  invalid,
  describedBy,
  disabled,
  className,
  underline,
  codeBlock,
  headingLevels,
  extensions,
  toolbarExtra,
  headingMenu,
  fontSizes,
}: RichTextEditorProps) {
  const [editorExtensions] = React.useState(() => buildExtensions({ underline, codeBlock, headingLevels, extensions, fontSizes }));
  const [linkOpen, setLinkOpen] = React.useState(false);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: editorExtensions,
    content: value,
    editable: !disabled,
    // Avoids a server and client markup mismatch, the editor mounts on the client
    immediatelyRender: false,
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        role: "textbox",
        "aria-multiline": "true",
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
      },
    },
    onUpdate: ({ editor: current }) => onChangeRef.current(current.getJSON(), current),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            bold: current.isActive("bold"),
            italic: current.isActive("italic"),
            strike: current.isActive("strike"),
            underline: current.isActive("underline"),
            codeBlock: current.isActive("codeBlock"),
            level: String(current.getAttributes("heading").level ?? 0),
            fontSize: (current.getAttributes("textStyle").fontSize as string | undefined) ?? "",
            h2: current.isActive("heading", { level: 2 }),
            h3: current.isActive("heading", { level: 3 }),
            bullet: current.isActive("bulletList"),
            ordered: current.isActive("orderedList"),
            quote: current.isActive("blockquote"),
            link: current.isActive("link"),
            canUndo: current.can().undo(),
            canRedo: current.can().redo(),
          }
        : null,
  });

  React.useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  if (!editor || !state) {
    return <div aria-hidden="true" className={cn("min-h-56 rounded-xl border border-input bg-card shadow-xs", className)} />;
  }

  const chain = () => editor.chain().focus();

  return (
    <div
      data-slot="rich-text-editor"
      aria-invalid={invalid || undefined}
      className={cn(
        "rounded-xl border border-input bg-card shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        disabled && "opacity-50",
        className,
      )}
    >
      <div role="toolbar" aria-label={labels.toolbar} className="flex flex-wrap items-center gap-0.5 border-b border-border p-1.5">
        <ToolbarButton label={labels.bold} active={state.bold} disabled={disabled} onClick={() => chain().toggleBold().run()}>
          <BoldIcon />
        </ToolbarButton>
        <ToolbarButton label={labels.italic} active={state.italic} disabled={disabled} onClick={() => chain().toggleItalic().run()}>
          <ItalicIcon />
        </ToolbarButton>
        <ToolbarButton label={labels.strike} active={state.strike} disabled={disabled} onClick={() => chain().toggleStrike().run()}>
          <StrikethroughIcon />
        </ToolbarButton>
        {underline && (
          <ToolbarButton label={labels.underline ?? ""} active={state.underline} disabled={disabled} onClick={() => chain().toggleUnderline().run()}>
            <UnderlineIcon />
          </ToolbarButton>
        )}
        <Divider />
        {headingMenu ? (
          <ToolbarMenu
            label={labels.textStyle ?? ""}
            className="w-32"
            disabled={disabled}
            value={state.level}
            options={[
              { value: "0", label: labels.paragraph ?? "" },
              ...headingMenu.map((level) => ({ value: String(level), label: labels.headings?.[level] ?? `H${level}` })),
            ]}
            onSelect={(next) => {
              if (next === "0") chain().setParagraph().run();
              else
                chain()
                  .setHeading({ level: Number(next) as 1 | 2 | 3 | 4 | 5 | 6 })
                  .run();
            }}
          />
        ) : (
          <>
            <ToolbarButton label={labels.heading2} active={state.h2} disabled={disabled} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
              <Heading2Icon />
            </ToolbarButton>
            <ToolbarButton label={labels.heading3} active={state.h3} disabled={disabled} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
              <Heading3Icon />
            </ToolbarButton>
          </>
        )}
        {fontSizes && (
          <ToolbarMenu
            label={labels.textSize ?? ""}
            className="w-28"
            disabled={disabled}
            value={state.fontSize}
            options={[{ value: "", label: labels.defaultSize ?? "" }, ...fontSizes.map((size) => ({ value: size, label: size.replace("px", " px") }))]}
            onSelect={(next) => {
              if (next) chain().setFontSize(next).run();
              else chain().unsetFontSize().run();
            }}
          />
        )}
        <Divider />
        <ToolbarButton label={labels.bulletList} active={state.bullet} disabled={disabled} onClick={() => chain().toggleBulletList().run()}>
          <ListIcon />
        </ToolbarButton>
        <ToolbarButton label={labels.orderedList} active={state.ordered} disabled={disabled} onClick={() => chain().toggleOrderedList().run()}>
          <ListOrderedIcon />
        </ToolbarButton>
        <ToolbarButton label={labels.quote} active={state.quote} disabled={disabled} onClick={() => chain().toggleBlockquote().run()}>
          <QuoteIcon />
        </ToolbarButton>
        <ToolbarButton label={labels.rule} disabled={disabled} onClick={() => chain().setHorizontalRule().run()}>
          <MinusIcon />
        </ToolbarButton>
        {codeBlock && (
          <ToolbarButton label={labels.codeBlock ?? ""} active={state.codeBlock} disabled={disabled} onClick={() => chain().toggleCodeBlock().run()}>
            <CodeIcon />
          </ToolbarButton>
        )}
        <Divider />
        <ToolbarButton label={labels.link} active={state.link || linkOpen} disabled={disabled} onClick={() => setLinkOpen((open) => !open)}>
          <LinkIcon />
        </ToolbarButton>
        {state.link && (
          <ToolbarButton label={labels.unlink} disabled={disabled} onClick={() => chain().extendMarkRange("link").unsetLink().run()}>
            <UnlinkIcon />
          </ToolbarButton>
        )}
        {toolbarExtra?.(editor)}
        <span className="ml-auto flex items-center gap-0.5">
          <ToolbarButton label={labels.undo} disabled={disabled || !state.canUndo} onClick={() => chain().undo().run()}>
            <Undo2Icon />
          </ToolbarButton>
          <ToolbarButton label={labels.redo} disabled={disabled || !state.canRedo} onClick={() => chain().redo().run()}>
            <Redo2Icon />
          </ToolbarButton>
        </span>
      </div>
      {linkOpen && <LinkBar editor={editor} labels={labels} onClose={() => setLinkOpen(false)} />}
      <EditorContent editor={editor} className={CONTENT_STYLES} />
    </div>
  );
}

export { RichTextEditor, ToolbarButton as RichTextToolbarButton };
export type { RichTextEditorLabels, RichTextEditorProps };
