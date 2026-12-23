// /get: always the newest Buds, so pages and posters never need a new link.
const APK_URL = require("../lib/apk");

module.exports = (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
  res.setHeader("Location", APK_URL);
  res.status(302).end();
};
