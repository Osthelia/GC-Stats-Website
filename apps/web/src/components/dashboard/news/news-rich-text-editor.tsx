/**
 * GC-Stats - news-rich-text-editor
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import ImageExtension from "@tiptap/extension-image";
import { Color } from "@tiptap/extension-color";
import type { Editor } from "@tiptap/react";
import { ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { RichTextEditor, RichTextToolbarButton } from "@osthelia/dashboard-ui/components/rich-text-editor";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { useImagePicker } from "@/components/forms/use-image-picker";
import { formatLabel } from "@/lib/image-upload";
import { NEWS_FONT_SIZES } from "@/lib/news-font-sizes";

// Color is kept so imported articles do not lose it on save, the toolbar does not offer it.
const EXTENSIONS = [Color, ImageExtension.configure({ inline: false })];

/**
 * The shared dashboard rich text editor, storing HTML. Output stays inside
 * lib/news-content-sanitize.ts's server-side allow-list.
 *
 * Image insertion needs an already-saved article (news_images rows FK to
 * news.id), pass `onUploadImage` only once the article exists.
 */
export function NewsRichTextEditor({
  id,
  content,
  onChange,
  onUploadImage,
  disabled,
  invalid,
}: {
  id: string;
  content: string;
  onChange: (html: string) => void;
  onUploadImage?: (file: File) => Promise<string | null>;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const t = useTranslations("dashboard.news.editor.toolbar");
  const tImage = useTranslations("imageUpload");
  const [uploading, setUploading] = useState(false);
  // The picker lives outside the toolbar, so the editor is remembered when the image button is pressed.
  const [editor, setEditor] = useState<Editor | null>(null);

  async function handleImagePick(file: File) {
    if (!onUploadImage || uploading) return;
    setUploading(true);
    try {
      const url = await onUploadImage(file);
      if (url) editor?.chain().focus().setImage({ src: url }).run();
    } finally {
      setUploading(false);
    }
  }

  const picker = useImagePicker({ preset: "article", onPick: (file) => void handleImagePick(file) });
  const busy = uploading || picker.checking;

  return (
    <div className="flex flex-col gap-2">
      <RichTextEditor
        id={id}
        value={content}
        onChange={(_, current) => onChange(current.getHTML())}
        disabled={disabled}
        invalid={invalid}
        underline
        codeBlock
        headingLevels={[1, 2, 3, 4, 5, 6]}
        extensions={EXTENSIONS}
        headingMenu={[1, 2, 3, 4]}
        fontSizes={NEWS_FONT_SIZES}
        className="[&_.ProseMirror]:min-h-80"
        labels={{
          toolbar: t("toolbar"),
          bold: t("bold"),
          italic: t("italic"),
          underline: t("underline"),
          strike: t("strike"),
          heading2: t("h2"),
          heading3: t("h3"),
          bulletList: t("bulletList"),
          orderedList: t("orderedList"),
          quote: t("blockquote"),
          rule: t("rule"),
          codeBlock: t("code"),
          textStyle: t("textStyle"),
          paragraph: t("paragraph"),
          headings: { 1: t("h1"), 2: t("h2"), 3: t("h3"), 4: t("h4") },
          textSize: t("textSize"),
          defaultSize: t("defaultSize"),
          link: t("link"),
          unlink: t("unlink"),
          undo: t("undo"),
          redo: t("redo"),
          linkPlaceholder: t("linkPrompt"),
          linkApply: t("linkApply"),
          linkCancel: t("linkCancel"),
        }}
        toolbarExtra={(current) => (
          <RichTextToolbarButton
            label={onUploadImage ? t("image") : t("imageDisabled")}
            disabled={disabled || !onUploadImage || busy}
            onClick={() => {
              setEditor(current);
              picker.openFilePicker();
            }}
          >
            {busy ? <Spinner /> : <ImageIcon />}
          </RichTextToolbarButton>
        )}
      />
      {picker.element}
      {picker.error && (
        <p role="alert" className="text-xs text-destructive">
          {tImage(`error.${picker.error}`, { max: picker.preset.maxMb, min: picker.preset.minSide, formats: picker.preset.accept.map(formatLabel).join(", ") })}
        </p>
      )}
    </div>
  );
}
