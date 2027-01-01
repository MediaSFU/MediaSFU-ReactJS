// A camera that ends by itself (unplugged, permission withdrawn) goes off for everybody, and its owner is told.
// Run: node tests/cameraEnds.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const read = (file) => fs.readFileSync(path.join(__dirname, '../src/consumers', file), 'utf8');
const own = {};
new Function('exports', 'require', ts.transpileModule(read('sendOutcome.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(own, require);

const aCamera = () => {
  const heard = [];
  return { heard, addEventListener: (name, run) => { assert.equal(name, 'ended'); heard.push(run); }, end: () => heard.splice(0).forEach((run) => run()) };
};
const aRoom = (camera) => {
  const room = { videoAlreadyOn: true, localStreamVideo: { getVideoTracks: () => [room.camera] }, camera, log: [], alerts: [] };
  Object.assign(room, {
    updateVideoAlreadyOn: (on) => { room.videoAlreadyOn = on; room.log.push(`button ${on ? 'on' : 'off'}`); },
    disconnectSendTransportVideo: async ({ parameters }) => { room.log.push(`sending stopped, ${parameters.videoAlreadyOn ? 'on' : 'off'}`); },
    showAlert: (alert) => room.alerts.push(alert),
  });
  return { room, parameters: { getUpdatedAllParams: () => room } };
};
const soon = () => new Promise((resolve) => setTimeout(resolve, 30));

(async () => {
  let camera = aCamera(); let { room, parameters } = aRoom(camera);
  own.watchCamera({ camera, parameters, wait: 5 });
  await soon();
  assert.deepEqual(room.log, [], 'nothing happens while it runs');
  camera.end(); await soon();
  assert.deepEqual(room.log, ['button off', 'sending stopped, off']);
  assert.equal(room.alerts.length, 1);
  assert.match(room.alerts[0].message, /camera was disconnected/);

  camera = aCamera(); ({ room, parameters } = aRoom(camera));
  own.watchCamera({ camera, parameters, wait: 5 });
  room.videoAlreadyOn = false; camera.end(); await soon();
  assert.deepEqual([room.log, room.alerts], [[], []], 'switched off by its owner: no second time, no message');

  camera = aCamera(); ({ room, parameters } = aRoom(camera));
  own.watchCamera({ camera, parameters, wait: 5 });
  camera.end(); room.camera = aCamera(); await soon();
  assert.deepEqual([room.log, room.alerts], [[], []], 'another camera is in its place');

  own.watchCamera({ camera: undefined, parameters }); own.watchCamera({ camera: {}, parameters });

  assert.match(read('streamSuccessVideo.ts'), /if \(!sent\) \{[\s\S]*?return;\s+\}\s+watchCamera\(/, 'watched once it is really sent');
  console.log('cameraEnds: all passed');
})().catch((error) => { console.error(error); process.exit(1); });
