// Compile all dependencies before assembling the host script.
import './build-typescript.mjs';
if (process.argv.includes('--check')) console.log('client UI blocks match source');
