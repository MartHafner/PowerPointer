'use strict';
const crypto = require('crypto');

// Generates a cryptographically secure numeric PIN with a configurable length.
function generatePin(length = 4) {
  const safeLength = Number.isInteger(length) && length >= 4 && length <= 12 ? length : 4;
  return String(crypto.randomInt(0, 10 ** safeLength)).padStart(safeLength, '0');
}

module.exports = { generatePin };

// starting the script directly will print a new passcode to the console (npm run passcode) 
if (require.main === module){
  console.log(`Passcode: ${generatePin()}`);
}