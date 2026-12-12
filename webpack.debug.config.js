const path = require('node:path')
// eslint-disable-next-line import-x/no-extraneous-dependencies
const CopyPlugin = require('copy-webpack-plugin')

module.exports = {
  mode: 'development',
  entry: './debug/stream.js',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'main.js',
  },
  watch: true,
  plugins: [
    new CopyPlugin([
      { from: 'debug/index.html', to: './' },
    ]),
  ],
}
