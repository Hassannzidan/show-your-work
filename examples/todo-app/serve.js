// A tiny app to try the plugin on: node serve.js [port]
const http = require('http'), fs = require('fs'), path = require('path')
const port = Number(process.argv[2] ?? 4173)
http.createServer((_, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(fs.readFileSync(path.join(__dirname, 'index.html'))) }).listen(port, () => console.log(`http://localhost:${port}`))
