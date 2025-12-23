const http = require("http");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");
const ConnectionManager = require("./connectionManager");

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

const connectionManager = new ConnectionManager(io);

io.on("connection", (socket) => {
  console.log(`Socket connected ${socket.id}`);

  socket.on("join_queue", (payload = {}) => {
    const interests = Array.isArray(payload.interests) ? payload.interests : [];
    connectionManager.handleJoin(socket, interests);
  });

  socket.on("chat_message", (payload = {}) => {
    const text = typeof payload.text === "string" ? payload.text : "";
    if (text.trim()) {
      connectionManager.handleMessage(socket.id, text.trim());
    }
  });

  socket.on("typing", (payload = {}) => {
    const isTyping = Boolean(payload.isTyping);
    connectionManager.handleTyping(socket.id, isTyping);
  });

  socket.on("skip_session", () => {
    connectionManager.handleSkip(socket);
  });

  socket.on("stop_session", () => {
    connectionManager.handleStop(socket);
  });

  socket.on("disconnect", () => {
    connectionManager.handleDisconnect(socket.id);
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
