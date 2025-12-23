class ConnectionManager {
  constructor(io) {
    this.io = io;
    this.waitingByInterest = new Map();
    this.waitingNoInterest = [];
    this.activePairs = new Map();
    this.socketInterests = new Map();
  }

  normalizeInterests(interests) {
    if (!Array.isArray(interests)) return [];
    return interests
      .map((tag) => (tag || "").toString().trim().toLowerCase())
      .filter(Boolean);
  }

  removeFromWaiting(socketId) {
    this.waitingNoInterest = this.waitingNoInterest.filter((id) => id !== socketId);
    const interests = this.socketInterests.get(socketId) || [];
    interests.forEach((tag) => {
      const pool = this.waitingByInterest.get(tag);
      if (pool) {
        pool.delete(socketId);
        if (pool.size === 0) {
          this.waitingByInterest.delete(tag);
        }
      }
    });
  }

  findInterestMatch(socketId, interests) {
    for (const tag of interests) {
      const pool = this.waitingByInterest.get(tag);
      if (pool && pool.size > 0) {
        const partnerId = [...pool].find((id) => id !== socketId);
        if (partnerId) {
          this.removeFromWaiting(partnerId);
          return { partnerId, commonInterest: tag };
        }
      }
    }
    return null;
  }

  startSession(socketAId, socketBId, commonInterest = null) {
    this.removeFromWaiting(socketAId);
    this.removeFromWaiting(socketBId);
    this.activePairs.set(socketAId, socketBId);
    this.activePairs.set(socketBId, socketAId);

    this.io.to(socketAId).emit("session_start", { commonInterest });
    this.io.to(socketBId).emit("session_start", { commonInterest });
  }

  matchOrQueue(socket) {
    const socketId = socket.id;
    const interests = this.socketInterests.get(socketId) || [];

    if (interests.length > 0) {
      const match = this.findInterestMatch(socketId, interests);
      if (match) {
        this.startSession(socketId, match.partnerId, match.commonInterest);
        return;
      }

      interests.forEach((tag) => {
        if (!this.waitingByInterest.has(tag)) {
          this.waitingByInterest.set(tag, new Set());
        }
        this.waitingByInterest.get(tag).add(socketId);
      });
      return;
    }

    // No interests supplied: match with next available random user in the no-interest pool.
    if (this.waitingNoInterest.length > 0) {
      const partnerId = this.waitingNoInterest.shift();
      this.startSession(socketId, partnerId, null);
      return;
    }

    this.waitingNoInterest.push(socketId);
  }

  handleJoin(socket, interests = []) {
    const normalized = this.normalizeInterests(interests);
    this.socketInterests.set(socket.id, normalized);
    this.removeFromWaiting(socket.id);
    this.matchOrQueue(socket);
  }

  handleMessage(senderId, text) {
    const partnerId = this.activePairs.get(senderId);
    if (partnerId) {
      this.io.to(partnerId).emit("chat_message", { from: "stranger", text });
    }
  }

  handleTyping(senderId, isTyping) {
    const partnerId = this.activePairs.get(senderId);
    if (partnerId) {
      this.io.to(partnerId).emit("typing", { isTyping });
    }
  }

  endSession(socketId, reason = "partner_left") {
    const partnerId = this.activePairs.get(socketId);
    if (partnerId) {
      this.activePairs.delete(socketId);
      this.activePairs.delete(partnerId);
      this.io.to(partnerId).emit("session_ended", { reason });
    }
  }

  handleSkip(socket) {
    const socketId = socket.id;
    const partnerId = this.activePairs.get(socketId);

    if (partnerId) {
      this.endSession(socketId, "partner_skipped");
      const partnerSocket = this.io.sockets.sockets.get(partnerId);
      if (partnerSocket) {
        // Requeue partner with their previous interests.
        this.matchOrQueue(partnerSocket);
      }
    }

    this.matchOrQueue(socket);
  }

  handleDisconnect(socketId) {
    const partnerId = this.activePairs.get(socketId);
    this.removeFromWaiting(socketId);
    this.activePairs.delete(socketId);
    this.socketInterests.delete(socketId);

    if (partnerId) {
      this.activePairs.delete(partnerId);
      this.io.to(partnerId).emit("session_ended", { reason: "partner_disconnected" });
      const partnerSocket = this.io.sockets.sockets.get(partnerId);
      if (partnerSocket) {
        // Place partner back into the queue to find a new match.
        this.matchOrQueue(partnerSocket);
      }
    }
  }

  handleStop(socket) {
    const socketId = socket.id;
    const partnerId = this.activePairs.get(socketId);

    // If in an active session, end it for the partner and requeue them.
    if (partnerId) {
      this.activePairs.delete(socketId);
      this.activePairs.delete(partnerId);
      this.io.to(partnerId).emit("session_ended", { reason: "partner_disconnected" });
      const partnerSocket = this.io.sockets.sockets.get(partnerId);
      if (partnerSocket) {
        this.matchOrQueue(partnerSocket);
      }
    }

    // Remove the stopper from any queues and clear their interests.
    this.removeFromWaiting(socketId);
    this.socketInterests.delete(socketId);
  }
}

module.exports = ConnectionManager;
