/**
 * GC-Stats - news-editor-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { XIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card, CardContent } from "@osthelia/dashboard-ui/components/card";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { PageHeader } from "@osthelia/dashboard-ui/components/page-header";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminBackLink } from "@/components/admin/admin-back-link";
import { AdminField } from "@/components/admin/admin-field";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import {
  createDashboardNewsArticle,
  updateDashboardNewsArticle,
  syncDashboardNewsRelations,
  searchDashboardNewsAuthors,
  uploadDashboardNewsImage,
  type NewsArticleFieldErrors,
} from "@/actions/dashboard-news";
import { NewsRichTextEditor } from "@/components/dashboard/news/news-rich-text-editor";
import { NewsRelationsPicker, type EntityOption, type NewsRelationsValue } from "@/components/dashboard/news/news-relations-picker";
import { NewsCoverPanel } from "@/components/dashboard/news/news-cover-panel";
import { NewsEditorGuide } from "@/components/dashboard/news/news-editor-guide";
import { NewsStatusActions } from "@/components/dashboard/news/news-status-actions";
import { NewsConversationPanel } from "@/components/dashboard/news/news-conversation-panel";
import type { DashboardNewsArticleDetail, DashboardNewsMessage } from "@/lib/dashboard-news-data";
import { useGame } from "@/lib/use-game";

export function NewsEditorForm({
  organizationId,
  article,
  messages,
  languages,
  canEdit,
  canEditPublished = false,
  canReview = false,
  canPublish,
  canDelete,
  listHref,
}: {
  organizationId: number | null;
  article: DashboardNewsArticleDetail | null;
  messages: DashboardNewsMessage[];
  languages: { code: string; name: string }[];
  canEdit: boolean;
  canEditPublished?: boolean;
  canReview?: boolean;
  canPublish: boolean;
  canDelete: boolean;
  listHref: string;
}) {
  const game = useGame();
  const t = useTranslations("dashboard.news.editor");
  const tNews = useTranslations("dashboard.news");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<NewsArticleFieldErrors>({});

  const [title, setTitle] = useState(article?.title ?? "");
  const [slug, setSlug] = useState(article?.slug ?? "");
  const [lang, setLang] = useState(article?.lang ?? languages[0]?.code ?? "");
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "");
  const [content, setContent] = useState(article?.content ?? "");
  const [author, setAuthor] = useState<EntityOption | null>(article ? { id: article.authorId, label: article.authorName } : null);
  const [relations, setRelations] = useState<NewsRelationsValue>({
    teams: article?.teams ?? [],
    people: article?.people ?? [],
    tournaments: article?.tournaments ?? [],
  });
  const [images, setImages] = useState(article?.images ?? []);
  const [coverUrl, setCoverUrl] = useState(article?.imageCover ?? null);

  const err = (field: keyof NewsArticleFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  const isUnderReview = !!article && (article.status === "in_review" || article.status === "approved");
  const isPublished = !!article && article.status === "published";
  const contentLocked = isUnderReview || (isPublished && !canEditPublished);
  // Draft/changes_requested requires newsEdit, an already published article requires newsEditPublished instead.
  const editable = !contentLocked && (isPublished ? canEditPublished : canEdit);

  function handleSubmit() {
    setFieldErrors({});
    const input = { title, slug, lang, excerpt, content, authorId: author?.id ?? null };

    startTransition(async () => {
      if (!article) {
        const result = await createDashboardNewsArticle(game, organizationId, input);
        if (!result.ok) {
          setFieldErrors(result.fieldErrors);
          return;
        }
        toast.success(t("createSuccess"));
        router.push(`${listHref}/${result.id}`);
        return;
      }

      const result = await updateDashboardNewsArticle(game, organizationId, article.id, input);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        if (result.error) toast.error(t(`error.${result.error}`));
        return;
      }
      const relationsResult = await syncDashboardNewsRelations(game, organizationId, article.id, {
        teamIds: relations.teams.map((r) => r.id),
        personIds: relations.people.map((r) => r.id),
        tournamentIds: relations.tournaments.map((r) => r.id),
      });
      if (!relationsResult.ok) {
        toast.error(t("saveRelationsError"));
        router.refresh();
        return;
      }
      toast.success(t("saveSuccess"));
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        variant="plain"
        back={<AdminBackLink href={listHref} label={tNews("backToList")} />}
        title={article ? t("editTitle") : t("createTitle")}
        actions={organizationId !== null ? <NewsEditorGuide isNew={!article} /> : undefined}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-col gap-4">
              {contentLocked && <p className="text-sm text-muted-foreground">{t("error.locked")}</p>}

              <AdminField label={t("fieldTitle")} htmlFor="news-title" required error={err("title")}>
                <Input id="news-title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={!editable} aria-invalid={!!fieldErrors.title} />
              </AdminField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <AdminField label={t("fieldSlug")} htmlFor="news-slug" hint={t("fieldSlugHint")} error={err("slug")}>
                  <Input id="news-slug" value={slug} onChange={(e) => setSlug(e.target.value)} disabled={!editable} aria-invalid={!!fieldErrors.slug} />
                </AdminField>

                <AdminField label={t("fieldLang")} htmlFor="news-lang" required error={err("lang")}>
                  <AdminSelectField
                    id="news-lang"
                    value={lang}
                    options={languages.map((l) => ({ value: l.code, label: l.name }))}
                    onValueChange={setLang}
                    disabled={!editable}
                    invalid={!!fieldErrors.lang}
                    labels={{ placeholder: t("fieldLangPlaceholder") }}
                  />
                </AdminField>
              </div>

              {organizationId !== null && (
                <AdminField label={t("fieldAuthor")} htmlFor="news-author" hint={t("fieldAuthorHint")} error={err("authorId")}>
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <AdminRemoteSelect
                        id="news-author"
                        value={author ? { value: String(author.id), label: author.label } : null}
                        onChange={(option) => setAuthor(option ? { id: Number(option.value), label: option.label } : null)}
                        search={async (q) => (await searchDashboardNewsAuthors(organizationId, q)).map((r) => ({ value: String(r.id), label: r.name }))}
                        disabled={!editable}
                        invalid={!!fieldErrors.authorId}
                        placeholder={t("fieldAuthorPlaceholder")}
                        searchPlaceholder={t("relationsSearchPlaceholder")}
                        emptyLabel={t("relationsNoResults")}
                      />
                    </div>
                    {author && editable && (
                      <Button type="button" variant="ghost" size="icon" aria-label={t("relationsRemove")} onClick={() => setAuthor(null)}>
                        <XIcon />
                      </Button>
                    )}
                  </div>
                </AdminField>
              )}

              <AdminField label={t("fieldExcerpt")} htmlFor="news-excerpt" hint={t("fieldExcerptHint")} error={err("excerpt")}>
                <Textarea
                  id="news-excerpt"
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  disabled={!editable}
                  aria-invalid={!!fieldErrors.excerpt}
                />
              </AdminField>

              <div data-guide="news-content">
                <AdminField label={t("fieldContent")} htmlFor="news-content" required error={err("content")}>
                  <NewsRichTextEditor
                    id="news-content"
                    content={content}
                    onChange={setContent}
                    disabled={!editable}
                    invalid={!!fieldErrors.content}
                    onUploadImage={
                      article && editable
                        ? async (file) => {
                            const formData = new FormData();
                            formData.append("file", file);
                            const result = await uploadDashboardNewsImage(game, organizationId, article.id, formData);
                            if (!result.ok) {
                              toast.error(t(`error.${result.error}`));
                              return null;
                            }
                            setImages((prev) => [...prev, { id: result.id, url: result.url }]);
                            return result.url;
                          }
                        : undefined
                    }
                  />
                </AdminField>
              </div>
            </CardContent>
          </Card>

          {article && editable && (
            <div data-guide="news-cover">
              <NewsCoverPanel
                organizationId={organizationId}
                newsId={article.id}
                images={images}
                coverUrl={coverUrl}
                onImagesChange={setImages}
                onCoverChange={setCoverUrl}
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {article && (
            <div data-guide="news-status">
              <AdminSectionCard title={t("sectionStatus")}>
                <NewsStatusActions
                  organizationId={organizationId}
                  article={article}
                  canEdit={canEdit}
                  canReview={canReview}
                  canPublish={canPublish}
                  canDelete={canDelete}
                  listHref={listHref}
                />
              </AdminSectionCard>
            </div>
          )}

          {article && (canEdit || canEditPublished) && (
            <div data-guide="news-relations">
              <AdminSectionCard title={t("sectionRelations")}>
                <NewsRelationsPicker organizationId={organizationId} value={relations} onChange={setRelations} />
              </AdminSectionCard>
            </div>
          )}

          {article && (
            <div data-guide="news-conversation">
              <AdminSectionCard title={t("sectionConversation")}>
                <NewsConversationPanel organizationId={organizationId} newsId={article.id} messages={messages} />
              </AdminSectionCard>
            </div>
          )}
        </div>
      </div>

      {editable && (
        <div className="flex justify-end">
          <Button data-guide="news-save" onClick={handleSubmit} disabled={isPending}>
            {isPending && <Spinner />}
            {isPending ? t("saving") : article ? t("saveSubmit") : t("createSubmit")}
          </Button>
        </div>
      )}
    </div>
  );
}
