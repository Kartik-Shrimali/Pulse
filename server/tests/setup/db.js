const os = require('os');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// One in-memory server per test file, so every file starts with an empty
// database and no file can see another file's data.
let mongoServer;

// Only matters on the first run on a machine, when the MongoDB binary (several
// hundred MB, pinned in package.json) is downloaded. After that it is cached in
// ~/.cache/mongodb-binaries and the server starts in a few seconds.
const START_TIMEOUT_MS = 15 * 60 * 1000;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  // mongoose.connect directly instead of connectDB, so test output is not
  // filled with a "MongoDB connected" line for every file.
  // The driver normally loads `os` with import(), which Jest blocks. It then
  // silently sends empty client metadata and MongoDB rejects the connection
  // ("Missing required sub-document 'driver'"), so we hand it `os` directly.
  await mongoose.connect(mongoServer.getUri(), { runtimeAdapters: { os } });
}, START_TIMEOUT_MS);

afterAll(async () => {
  // Both must close, or Jest stays open waiting on the connection.
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});
