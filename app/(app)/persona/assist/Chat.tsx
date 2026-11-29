"use client";

import { ChatThread, Composer } from "@/components/assist/ChatThread";
import { useAssistChat } from "@/components/assist/useAssistChat";

export function Chat() {
  const chat = useAssistChat();
  return (
    <div className="flex min-h-[60vh] flex-col">
      <div className="flex-1">
        <ChatThread turns={chat.turns} busy={chat.busy} error={chat.error} onDecide={chat.decide} onStart={chat.send} />
      </div>
      <div className="sticky bottom-0 mt-6 bg-canvas py-3">
        <Composer onSend={chat.send} busy={chat.busy} />
        {chat.turns.length ? (
          <button type="button" onClick={chat.reset} className="mt-2 text-[12px] text-muted hover:text-ink">
            Start a new chat
          </button>
        ) : null}
      </div>
    </div>
  );
}
