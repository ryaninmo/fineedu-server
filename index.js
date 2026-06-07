const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

let waitingPlayer = null;
const rooms = new Map();

io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);

  socket.on('match', () => {
    if (waitingPlayer) {
      const roomId = 'room_' + Date.now();
      socket.join(roomId);
      io.sockets.sockets.get(waitingPlayer)?.join(roomId);

      const room = {
        players: [waitingPlayer, socket.id],
        scores: { [waitingPlayer]: 0, [socket.id]: 0 },
        master: waitingPlayer
      };
      rooms.set(roomId, room);

      io.to(roomId).emit('matchSuccess', {
        roomId,
        players: room.players,
        master: room.master
      });

      console.log('匹配成功，房间:', roomId);
      waitingPlayer = null;
    } else {
      waitingPlayer = socket.id;
      socket.emit('waiting');
    }
  });

  socket.on('cancelMatch', () => {
    if (waitingPlayer === socket.id) {
      waitingPlayer = null;
    }
  });

  socket.on('answer', (data) => {
    const { roomId, questionId, isCorrect } = data;
    const room = rooms.get(roomId);
    if (!room) return;

    if (isCorrect) {
      room.scores[socket.id] = (room.scores[socket.id] || 0) + 10;
    }

    socket.to(roomId).emit('opponentAnswered', {
      questionId,
      opponentScore: room.scores[socket.id]
    });
  });

  socket.on('gameOver', (data) => {
    const { roomId, finalScores } = data;
    const room = rooms.get(roomId);
    if (room && room.master === socket.id) {
      const other = room.players.find(id => id !== socket.id);
      const myScore = finalScores[socket.id] || 0;
      const oppScore = finalScores[other] || 0;
      io.to(roomId).emit('result', {
        scores: finalScores,
        winner: myScore > oppScore ? socket.id : other
      });
    }
  });

  socket.on('disconnect', () => {
    if (waitingPlayer === socket.id) waitingPlayer = null;
    for (let [roomId, room] of rooms.entries()) {
      if (room.players.includes(socket.id)) {
        io.to(roomId).emit('opponentLeft');
        rooms.delete(roomId);
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('游戏服务器运行在端口 ' + PORT);
});