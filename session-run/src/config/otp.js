const fs = require('node:fs');
const path = require('node:path');

const localResolverPath = path.resolve(__dirname, '..', '..', '.env.otp.js');

// An environment with a changing OTP can have a local, git-ignored .env.otp.js
// that exports (envValue) => otp. Without it the env value is used as is.
function resolveOtp(value) {
  return fs.existsSync(localResolverPath) ? require(localResolverPath)(value) : value;
}

module.exports = { resolveOtp };
