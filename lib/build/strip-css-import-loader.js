/**
 * Webpack pre-loader: drops the remote Google Fonts @import from
 * semantic-ui-css. Lato is self-hosted via @fontsource/lato instead, which
 * removes a render-blocking third-party request chain on every cold load.
 */
module.exports = function stripCssImport(source) {
  return source.replace(/@import\s+url\(https:\/\/fonts\.googleapis\.com[^)]*\);?/g, "");
};
