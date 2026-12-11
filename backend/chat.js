const { Server } = require('socket.io');
const { Message } = require('./models');
const { userFromCookie } = require('./auth');
const { requestParticipant } = require('./requests');
const { fail, text } = require('./validation');
const { sql } = require('./database');

function chatMessage(item) {
  return {
    id: String(item._id), requestId: item.requestId, listingId: item.listingId,
    senderId: item.senderId, receiverId: item.receiverId, text: item.text, createdAt: item.createdAt,
  };
}

function attachChat(server, origins) {
  const io = new Server(server, {
    cors: { origin: origins, credentials: true },
    allowRequest: (req, callback) => callback(null,
      (!req.headers.origin || origins.includes(req.headers.origin)) && req.headers['sec-fetch-site'] !== 'cross-site'),
    maxHttpBufferSize: 12000,
  });

  io.use(async (socket, next) => {
    try {
      socket.data.user = await userFromCookie(socket.handshake.headers.cookie, true);
      next();
    } catch {
      next(new Error('Sign in to use chat.'));
    }
  });
  io.on('connection', socket => {
    const user = socket.data.user;
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, user.sessionExpiresAt - Date.now()));
    socket.on('disconnect', () => clearTimeout(timer));
    socket.on('chat:join', async (input, reply) => {
      if (typeof reply !== 'function') return;
      try {
        const request = await requestParticipant(input?.requestId, user.id);
        const room = 'request:' + request.id;
        for (const current of socket.rooms) {
          if (current !== socket.id && current !== room) await socket.leave(current);
        }
        await socket.join(room);
        const history = await Message.find({ requestId: request.id }).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
        const incoming = request.owner_id === user.id;
        const [other] = await sql('SELECT name FROM users WHERE id=?', [incoming ? request.receiver_id : request.owner_id]);
        reply({ ok: true, messages: history.reverse().map(chatMessage),
          conversation: { name: request.listing_name, partner: other?.name, incoming } });
      } catch (error) {
        reply({ ok: false, message: error.status ? error.message : 'Could not load chat.' });
      }
    });
    socket.on('chat:send', async (input, reply) => {
      if (typeof reply !== 'function') return;
      try {
        const request = await requestParticipant(input?.requestId, user.id);
        const room = 'request:' + request.id;
        if (!socket.rooms.has(room)) fail(403, 'Open the request chat before sending a message.');
        const message = await Message.create({
          requestId: request.id, listingId: request.listing_id, senderId: user.id,
          receiverId: request.owner_id === user.id ? request.receiver_id : request.owner_id,
          text: text(input.text, 'Message', 800),
        });
        io.to(room).emit('chat:message', chatMessage(message));
        reply({ ok: true });
      } catch (error) {
        reply({ ok: false, message: error.status ? error.message : 'Could not send message.' });
      }
    });
  });
}

module.exports = { attachChat };
