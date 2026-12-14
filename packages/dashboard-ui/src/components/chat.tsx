"use client";

import * as React from "react";
import { SendIcon } from "lucide-react";
import { cn } from "@osthelia/dashboard-ui/lib/utils";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";

type ChatMessage = {
  id: string | number;
  /** Display name of the author. */
  author: string;
  body: React.ReactNode;
  /** `start` bubbles sit on the left, `end` bubbles on the right (the side of the people answering). */
  side: "start" | "end";
  /** Small label next to the author (role, "Requester"...). */
  tag?: string;
  /** Pre formatted date or time, shown under the bubble. */
  meta?: React.ReactNode;
  /** A step of the thread (status change...), written as a centered line instead of a bubble. */
  event?: boolean;
};

type ChatSendResult = { ok: true } | { ok: false; error: string };

type ChatProps = {
  messages: ChatMessage[];
  /** Called with the trimmed text, resolves with the server verdict. A failed result keeps the draft and shows its error. */
  onSend?: (body: string) => Promise<ChatSendResult>;
  /** Text shown when there is no message. */
  emptyLabel: string;
  placeholder?: string;
  sendLabel: string;
  /** Replaces the composer (resolved thread, no permission...). */
  readOnlyLabel?: string;
  maxLength?: number;
  className?: string;
  /** Height of the message area. */
  messagesClassName?: string;
};

/** Message thread with a composer. Enter sends, Shift+Enter adds a new line. */
function Chat({ messages, onSend, emptyLabel, placeholder, sendLabel, readOnlyLabel, maxLength, className, messagesClassName }: ChatProps) {
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const endRef = React.useRef<HTMLDivElement>(null);

  // Keep the latest message in view, inside the scroll area only.
  React.useEffect(() => {
    const end = endRef.current;
    if (end?.parentElement) end.parentElement.scrollTop = end.parentElement.scrollHeight;
  }, [messages.length]);

  async function submit() {
    const body = draft.trim();
    if (!onSend || pending || !body) return;
    setPending(true);
    setError(null);
    const result = await onSend(body);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDraft("");
  }

  return (
    <div data-slot="chat" className={cn("flex flex-col gap-3", className)}>
      <div className={cn("flex max-h-[28rem] min-h-40 flex-col gap-3 overflow-y-auto rounded-xl bg-muted/30 p-3", messagesClassName)}>
        {messages.length === 0 ? (
          <p className="m-auto text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          messages.map((message) =>
            message.event ? (
              <p key={message.id} className="px-2 text-center text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{message.author}</span> {message.body}
                {message.meta && <span className="block">{message.meta}</span>}
              </p>
            ) : (
              <div key={message.id} className={cn("flex max-w-[85%] flex-col gap-1", message.side === "end" ? "items-end self-end" : "items-start self-start")}>
                <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{message.author}</span>
                  {message.tag && <span className="rounded-full bg-muted px-1.5 py-px">{message.tag}</span>}
                </div>
                <p
                  className={cn(
                    "rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap",
                    message.side === "end" ? "rounded-tr-md bg-primary text-primary-foreground" : "rounded-tl-md border border-border/60 bg-card",
                  )}
                >
                  {message.body}
                </p>
                {message.meta && <span className="px-1 text-xs text-muted-foreground">{message.meta}</span>}
              </div>
            ),
          )
        )}
        <div ref={endRef} />
      </div>

      {onSend ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-end gap-2">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
              rows={1}
              maxLength={maxLength}
              disabled={pending}
              aria-invalid={error ? true : undefined}
              placeholder={placeholder}
              className="max-h-40 min-h-10 flex-1 resize-none"
            />
            <Button type="button" size="icon" aria-label={sendLabel} disabled={pending || !draft.trim()} onClick={() => void submit()}>
              {pending ? <Spinner /> : <SendIcon />}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      ) : (
        readOnlyLabel && <p className="text-sm text-muted-foreground">{readOnlyLabel}</p>
      )}
    </div>
  );
}

export { Chat };
export type { ChatMessage, ChatSendResult, ChatProps };
