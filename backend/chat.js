const { Server } = require('socket.io');
const { Message } = require('./models');
const { customerRoles, userFromCookie, requireActiveSession } = require('./auth');
const { requestParticipant, conversationOpen, withOpenConversation } = require('./requests');
const { fail, text } = require('./validation');
const { sql } = require('./database');

function chatMessage(item) {
  return {
    id: String(item._id), requestId: item.requestId, listingId: item.listingId,
    senderId: item.senderId, receiverId: item.receiverId, text: item.text, createdAt: item.createdAt,
  };
}

function attachChat(server, origins, app) {
  const io = new Server(server, {
    cors: { origin: origins, credentials: true },
    allowRequest: (req, callback) => callback(null,
      (!req.headers.origin || origins.includes(req.headers.origin)) && req.headers['sec-fetch-site'] !== 'cross-site'),
    maxHttpBufferSize: 12000,
  });
  // Logout closes only sockets attached to that login, including other tabs.
  app.locals.disconnectChatSession = key => io.in('session:' + key).disconnectSockets(true);

  io.use(async (socket, next) => {
    try {
      socket.data.user = await userFromCookie(socket.handshake.headers.cookie, true);
      if (!customerRoles.includes(socket.data.user.role)) return next(new Error('This account cannot use request chat.'));
      next();
    } catch {
      next(new Error('Sign in to use chat.'));
    }
  });
  io.on('connection', socket => {
    const user = socket.data.user;
    socket.join('session:' + user.sessionKey);
    requireActiveSession(user).catch(() => socket.disconnect(true));
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, user.sessionExpiresAt - Date.now()));
    socket.on('disconnect', () => clearTimeout(timer));
    socket.on('chat:join', async (input, reply) => {
      if (typeof reply !== 'function') return;
      if (socket.data.joining) return reply({ ok: false, message: 'A conversation is already opening.' });
      socket.data.joining = true;
      try {
        const request = await requestParticipant(input?.requestId, user.id);
        await requireActiveSession(user);
        if (!socket.connected) return;
        const room = 'request:' + request.id;
        // Each socket listens to one request room at a time.
        if (socket.data.requestRoom && socket.data.requestRoom !== room) await socket.leave(socket.data.requestRoom);
        await socket.join(room);
        socket.data.requestRoom = room;
        const history = await Message.find({ requestId: request.id }).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
        const incoming = request.owner_id === user.id;
        const [other] = await sql('SELECT name FROM users WHERE id=?', [incoming ? request.receiver_id : request.owner_id]);
        reply({ ok: true, messages: history.reverse().map(chatMessage),
          conversation: { name: request.listing_name, partner: other?.name, incoming, closed: !await conversationOpen(request) } });
      } catch (error) {
        reply({ ok: false, message: error.status ? error.message : 'Could not load chat.' });
      } finally {
        socket.data.joining = false;
      }
    });
    socket.on('chat:send', async (input, reply) => {
      if (typeof reply !== 'function') return;
      try {
        const message = await withOpenConversation(input?.requestId, user.id, async (request, connection) => {
          await requireActiveSession(user, connection);
          if (!socket.connected || !socket.rooms.has('request:' + request.id)) fail(403, 'Open the request chat before sending a message.');
          return Message.create({
            requestId: request.id, listingId: request.listing_id, senderId: user.id,
            receiverId: request.owner_id === user.id ? request.receiver_id : request.owner_id,
            text: text(input.text, 'Message', 800),
          });
        });
        // Only participant sockets that opened this conversation receive the message.
        io.to('request:' + message.requestId).emit('chat:message', chatMessage(message));
        reply({ ok: true });
      } catch (error) {
        reply({ ok: false, closed: error.status === 409, message: error.status ? error.message : 'Could not send message.' });
      }
    });
  });
}

module.exports = { attachChat };
