'use strict';

// Preloaded into a server under test with NODE_OPTIONS=--require. Requests for
// Google's hosts go to the stand-in on FAKE_GOOGLE_PORT instead, so the real
// HTTP code runs without the real Google. The original host is passed along.

const http = require('node:http');
const https = require('node:https');

const realRequest = https.request;

https.request = function request(options, callback) {
  const host = options && typeof options === 'object' ? String(options.host || options.hostname || '') : '';
  if (!/(^|\.)googleapis\.com$/.test(host)) return realRequest.apply(this, arguments);
  return http.request({
    ...options,
    host: '127.0.0.1',
    hostname: undefined,
    port: Number(process.env.FAKE_GOOGLE_PORT),
    headers: { ...options.headers, 'X-Original-Host': host },
  }, callback);
};
