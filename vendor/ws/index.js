'use strict';

const WebSocket = require('./lib/websocket.js');

WebSocket.createWebSocketStream = require('./lib/stream.js');
WebSocket.Server = require('./lib/websocket-server.js');
WebSocket.Receiver = require('./lib/receiver.js');
WebSocket.Sender = require('./lib/sender.js');

WebSocket.WebSocket = WebSocket;
WebSocket.WebSocketServer = WebSocket.Server;

module.exports = WebSocket;

