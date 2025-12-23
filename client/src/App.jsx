import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { clsx } from "clsx";
import {
  Loader2,
  Sparkles,
  Send,
  LogOut,
  Tag,
  MessageSquare,
} from "lucide-react";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:4000";

const createId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const MessageBubble = ({ message }) => {
  const isSystem = message.author === "system";
  const isSelf = message.author === "self";
  const align = isSystem ? "justify-center" : isSelf ? "justify-end" : "justify-start";
  const bubbleStyles = isSystem
    ? "text-slate-400 italic text-sm"
    : isSelf
      ? "bg-cyan-400/90 text-slate-900"
      : "bg-slate-800 text-slate-100";

  return (
    <div className={clsx("flex", align, "mb-2 px-1")}> 
      <div className={clsx("max-w-[80%] rounded-2xl px-4 py-2 shadow", bubbleStyles)}>
        {message.text}
      </div>
    </div>
  );
};

function App() {
  const [status, setStatus] = useState("idle"); // idle | searching | chatting
  const [interestsInput, setInterestsInput] = useState("");
  const [queuedInterests, setQueuedInterests] = useState([]);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [commonInterest, setCommonInterest] = useState(null);
  const [strangerTyping, setStrangerTyping] = useState(false);

  const socketRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    const socket = io(SERVER_URL, {
      transports: ["websocket", "polling"], // Allow fallback to polling for restrictive networks/ISPs
    });
    socketRef.current = socket;

    socket.on("connect", () => setStatus("idle"));

    socket.on("session_start", ({ commonInterest: sharedTag = null } = {}) => {
      setCommonInterest(sharedTag);
      setStatus("chatting");
      setStrangerTyping(false);
      setMessages((prev) => [
        ...prev,
        {
          id: createId(),
          author: "system",
          text: sharedTag
            ? `Matched! You both like ${sharedTag}. Say hi!`
            : "You are now connected to a stranger.",
        },
      ]);
    });

    socket.on("chat_message", ({ text }) => {
      if (!text) return;
      setMessages((prev) => [...prev, { id: createId(), author: "stranger", text }]);
    });

    socket.on("typing", ({ isTyping }) => {
      setStrangerTyping(Boolean(isTyping));
    });

    socket.on("session_ended", ({ reason }) => {
      setCommonInterest(null);
      setStatus("searching");
      setStrangerTyping(false);
      const message =
        reason === "partner_skipped"
          ? "The stranger skipped. Finding someone new..."
          : "The stranger disconnected. Searching again...";
      setMessages((prev) => [...prev, { id: createId(), author: "system", text: message }]);
    });

    socket.on("disconnect", () => {
      setStatus("idle");
      setStrangerTyping(false);
    });

    return () => {
      socket.disconnect();
      clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const parsedInterests = interestsInput
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

  const handleStart = () => {
    const tags = parsedInterests;
    setQueuedInterests(tags);
    setMessages([{ id: createId(), author: "system", text: "Searching for someone to chat..." }]);
    setCommonInterest(null);
    setStatus("searching");
    socketRef.current?.emit("join_queue", { interests: tags });
  };

  const handleSend = () => {
    const text = messageText.trim();
    if (!text || status !== "chatting") return;

    setMessages((prev) => [...prev, { id: createId(), author: "self", text }]);
    socketRef.current?.emit("chat_message", { text });
    setMessageText("");
    socketRef.current?.emit("typing", { isTyping: false });
  };

  const handleSkip = () => {
    // Skip current stranger and immediately look for a new one.
    if (status !== "chatting" && status !== "searching") return;
    socketRef.current?.emit("skip_session");
    setMessages((prev) => [
      ...prev,
      { id: createId(), author: "system", text: "Looking for a new stranger..." },
    ]);
    setStatus("searching");
    setCommonInterest(null);
    setStrangerTyping(false);
  };

  const handleStop = () => {
    // Completely leave the chat and stop searching.
    if (status === "idle") return;
    socketRef.current?.emit("stop_session");
    setStatus("idle");
    setCommonInterest(null);
    setQueuedInterests([]);
    setStrangerTyping(false);
    setMessages((prev) => [
      ...prev,
      { id: createId(), author: "system", text: "You left the chat. Start again when you're ready." },
    ]);
  };

  const handleInputChange = (value) => {
    setMessageText(value);
    if (status === "chatting") {
      socketRef.current?.emit("typing", { isTyping: true });
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socketRef.current?.emit("typing", { isTyping: false });
      }, 900);
    }
  };

  const disabledSend = status !== "chatting" || !messageText.trim();

  return (
    <div className="min-h-screen bg-gradient-to-b from-surface via-black to-surface">
      <div className="max-w-6xl mx-auto px-4 py-10">
        <header className="flex flex-col gap-3 mb-6">
          <div className="flex items-center gap-2 text-cyan-300 text-sm uppercase tracking-[0.2em] font-semibold">
            <Sparkles className="h-4 w-4" />
            Anonymous Chat
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-white">Talk to strangers with matching interests.</h1>
          <p className="text-slate-400 max-w-3xl">
            Chat with strangers about common interests. Add a few tags to find someone who likes the same things you do.
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-[1.05fr_1.2fr]">
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 shadow-xl">
            <div className="flex items-start gap-3 mb-4">
              <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-200"><MessageSquare className="h-5 w-5" /></div>
              <div>
                <p className="text-lg font-semibold text-white">Start chatting</p>
                <p className="text-sm text-slate-400">Match instantly or by shared interests.</p>
              </div>
            </div>

            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="interests">
              Interests (optional)
            </label>
            <input
              id="interests"
              type="text"
              value={interestsInput}
              onChange={(e) => setInterestsInput(e.target.value)}
              placeholder="anime, coding, cats"
              className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            {parsedInterests.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {parsedInterests.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 text-cyan-200 px-3 py-1 text-xs border border-cyan-500/30"
                  >
                    <Tag className="h-3 w-3" />
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-5 flex flex-col gap-3">
              <button
                onClick={handleStart}
                disabled={status === "searching"}
                className={clsx(
                  "w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold transition",
                  status === "searching"
                    ? "bg-slate-700 text-slate-300 cursor-not-allowed"
                    : "bg-cyan-500 hover:bg-cyan-400 text-slate-900"
                )}
              >
                {status === "searching" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
                {status === "searching" ? "Looking for a partner..." : "Start Chatting"}
              </button>
              <p className="text-xs text-slate-500 text-center">Chat with strangers about common interests.</p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 shadow-xl flex flex-col min-h-[560px]">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <p className="text-sm text-slate-400">You are talking to a stranger.</p>
                <p className="text-lg font-semibold text-white">
                  {status === "chatting" && commonInterest
                    ? `You both like ${commonInterest}`
                    : status === "chatting"
                      ? "Connected"
                      : status === "searching"
                        ? "Searching for someone..."
                        : "Waiting to start"}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
                <span className="text-slate-400 capitalize">{status}</span>
              </div>
            </div>

            <div className="flex-1 overflow-hidden flex flex-col">
              <div className="flex-1 overflow-y-auto py-4 pr-1 space-y-1">
                {messages.length === 0 && (
                  <div className="text-center text-slate-500 text-sm mt-10">No messages yet. Say hi when you are matched!</div>
                )}
                {messages.map((msg) => (
                  <MessageBubble key={msg.id} message={msg} />
                ))}
                {strangerTyping && (
                  <div className="text-left text-xs text-slate-500 italic px-1">Stranger is typing...</div>
                )}
                <div ref={endRef} />
              </div>

              <div className="border-t border-slate-800 pt-3 mt-2">
                <div className="flex items-start gap-2">
                  <textarea
                    value={messageText}
                    onChange={(e) => handleInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    disabled={status !== "chatting"}
                    placeholder={status === "chatting" ? "Say hi..." : "Start chatting to send messages"}
                    rows={3}
                    className="flex-1 resize-none rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <button
                    onClick={handleSend}
                    disabled={disabledSend}
                    className={clsx(
                      "mt-0.5 inline-flex h-12 w-12 items-center justify-center rounded-xl border text-white transition",
                      disabledSend
                        ? "border-slate-800 bg-slate-800/70 text-slate-500 cursor-not-allowed"
                        : "bg-cyan-500 hover:bg-cyan-400 border-cyan-400 text-slate-900"
                    )}
                    aria-label="Send message"
                  >
                    <Send className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex justify-between items-center mt-3 text-xs text-slate-500">
                  <span>
                    {queuedInterests.length ? `Looking for: ${queuedInterests.join(", ")}` : "Random chat"}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleSkip}
                      disabled={status !== "chatting" && status !== "searching"}
                      className={clsx(
                        "inline-flex items-center gap-1 font-medium",
                        status === "chatting" || status === "searching"
                          ? "text-amber-300 hover:text-amber-200"
                          : "text-slate-600 cursor-not-allowed"
                      )}
                    >
                      <LogOut className="h-4 w-4" />
                      Skip
                    </button>
                    <button
                      onClick={handleStop}
                      disabled={status === "idle"}
                      className={clsx(
                        "inline-flex items-center gap-1 font-medium",
                        status === "idle"
                          ? "text-slate-600 cursor-not-allowed"
                          : "text-red-300 hover:text-red-200"
                      )}
                    >
                      <LogOut className="h-4 w-4" />
                      Stop
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
