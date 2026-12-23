/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
/* ESM companion build for Vite/Rollup consumers. The existing webpack.config.js
 * remains the UMD/CJS build used by require() and the browser global. */
const base = require('./webpack.config.js');

module.exports = {
  ...base,
  // UMD externals carry commonjs/amd/root mappings that are not valid for an
  // outputModule build. Emit standard ESM imports for the same peer modules.
  externals: [
    // Loaded with import() when a background is used: emit that import() as it is.
    { '@mediapipe/selfie_segmentation': 'import @mediapipe/selfie_segmentation' },
    ...Object.keys(base.externals).filter((name) => name !== '@mediapipe/selfie_segmentation'),
  ],
  externalsType: 'module',
  output: {
    ...base.output,
    filename: 'main.mjs',
    library: { type: 'module' },
    environment: { dynamicImport: true },
    clean: false,
  },
  experiments: { ...(base.experiments || {}), outputModule: true },
};
