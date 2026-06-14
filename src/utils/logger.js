'use strict';

const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(process.cwd(), 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const logFile = path.join(LOG_DIR, `trades_${new Date().toISOString().split('T')[0]}.log`);

function timestamp() {
  return new Date().toISOString().replace('T', ' ').split('.')[0];
}

function log(level, msg, data = null) {
  const line = `[${timestamp()}] [${level}] ${msg}${data ? ' ' + JSON.stringify(data) : ''}`;
  fs.appendFileSync(logFile, line + '\n');
  return line;
}

module.exports = {
  info: (msg, data) => log('INFO ', msg, data),
  warn: (msg, data) => log('WARN ', msg, data),
  error: (msg, data) => log('ERROR', msg, data),
  trade: (msg, data) => log('TRADE', msg, data),
  signal: (msg, data) => log('SIGNAL', msg, data),
  logFile
};
