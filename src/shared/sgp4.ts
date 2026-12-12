// The parts of the satellite.js package this site uses, imported file by file.
//
// Why not `from 'satellite.js'`: the package's front door also re-exports a
// WebAssembly build with its own worker threads. A bundler that enters there
// has to build that worker too (and fails on it), and the browser would be
// sent code this site never runs. The package lists no other way in, so the
// files are named by path. When upgrading satellite.js, check they still exist.
export { jday } from '../../node_modules/satellite.js/dist/ext.js';
export { json2satrec } from '../../node_modules/satellite.js/dist/io.js';
export { gstime, propagate } from '../../node_modules/satellite.js/dist/propagation.js';
export { shadowFraction } from '../../node_modules/satellite.js/dist/shadow.js';
export { sunPos } from '../../node_modules/satellite.js/dist/sun.js';
export {
  degreesLat,
  degreesLong,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
} from '../../node_modules/satellite.js/dist/transforms.js';
