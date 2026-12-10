const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {execFile,spawnSync} = require("node:child_process");

const ROOT = __dirname;
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8001);
const MAX_REQUEST_BYTES = 12_000;
const KEY_FILE = process.env.LOCALAPPDATA
 ? path.join(process.env.LOCALAPPDATA,"IlefPortfolio","gemini-api-key.dpapi")
 : null;

const contentTypes = new Map([
 [".glb","model/gltf-binary"],
 [".html","text/html; charset=utf-8"],
 [".apk","application/vnd.android.package-archive"],
 [".jpeg","image/jpeg"],
 [".jpg","image/jpeg"],
 [".js","text/javascript; charset=utf-8"],
 [".mjs","text/javascript; charset=utf-8"],
 [".pdf","application/pdf"],
 [".png","image/png"],
 [".svg","image/svg+xml"]
]);

function loadLocalGeminiKey() {
 if (process.env.GEMINI_API_KEY) return;
 if (!KEY_FILE || !fs.existsSync(KEY_FILE)) return;

 const result = spawnSync(
  "powershell.exe",
  [
   "-NoLogo","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass",
   "-File",path.join(ROOT,"read-gemini-key.ps1")
  ],
  {encoding:"utf8",windowsHide:true}
 );
 if (result.error || result.status !== 0 || !result.stdout.trim()) {
  throw new Error("Could not read the encrypted local Gemini key. Run setup-gemini.bat again.");
 }
 process.env.GEMINI_API_KEY = result.stdout.trim();
}

async function readRequestBody(request) {
 const chunks = [];
 let size = 0;
 for await (const chunk of request) {
  size += chunk.length;
  if (size > MAX_REQUEST_BYTES) {
   request.resume();
   const error = new Error("REQUEST_TOO_LARGE");
   error.statusCode = 413;
   throw error;
  }
  chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}

function sendError(response,status,error) {
 const body = Buffer.from(JSON.stringify({error}));
 response.writeHead(status,{
  "Content-Type":"application/json; charset=utf-8",
  "Content-Length":body.length,
  "Cache-Control":"no-store",
  "X-Content-Type-Options":"nosniff"
 });
 response.end(body);
}

function serveStatic(request,response,url) {
 if (request.method !== "GET" && request.method !== "HEAD") {
  response.writeHead(405,{"Allow":"GET, HEAD"});
  response.end();
  return;
 }

 let decodedPath;
 try {
  decodedPath = decodeURIComponent(url.pathname);
 } catch {
  response.writeHead(400);
  response.end();
  return;
 }

 const relativePath = decodedPath === "/" ? "portfolio.html" : decodedPath.replace(/^[/\\]+/,"");
 const filePath = path.resolve(ROOT,relativePath);
 const rootPrefix = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
 if (!filePath.startsWith(rootPrefix) || filePath === ROOT ||
     /(^|[\\/])\./.test(relativePath) ||
     /(^|[\\/])netlify([\\/]|$)/i.test(relativePath) ||
     /^(server\.js|package\.json|netlify\.toml|.*\.ps1|.*\.bat)$/i.test(path.basename(filePath))) {
  response.writeHead(404);
  response.end();
  return;
 }

 const contentType = contentTypes.get(path.extname(filePath).toLowerCase());
 if (!contentType) {
  response.writeHead(404);
  response.end();
  return;
 }

 fs.stat(filePath,(statError,stats) => {
  if (statError || !stats.isFile()) {
   response.writeHead(404);
   response.end();
   return;
  }

  response.writeHead(200,{
   "Content-Type":contentType,
   "Content-Length":stats.size,
   "X-Content-Type-Options":"nosniff"
  });
  if (request.method === "HEAD") {
   response.end();
   return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on("error",() => {
   if (!response.headersSent) response.writeHead(500);
   response.end();
  });
  stream.pipe(response);
 });
}

async function start() {
 loadLocalGeminiKey();
 const {default:chatHandler} = await import("./netlify/functions/chat.mjs");

 const server = http.createServer(async (request,response) => {
  const url = new URL(request.url,"http://" + HOST + ":" + PORT);
  if (url.pathname !== "/api/chat") {
   serveStatic(request,response,url);
   return;
  }
  if (request.method !== "POST") {
   sendError(response,405,"METHOD_NOT_ALLOWED");
   return;
  }

  try {
   const body = await readRequestBody(request);
   const webRequest = new Request(url,{
    method:request.method,
    headers:request.headers,
    body
   });
   const result = await chatHandler(webRequest,{ip:request.socket.remoteAddress});
   const responseBody = Buffer.from(await result.arrayBuffer());
   response.writeHead(result.status,Object.fromEntries(result.headers));
   response.end(responseBody);
  } catch (error) {
   console.error("Local chat request failed:",error.statusCode || error.name || "Error");
   sendError(response,error.statusCode || 500,error.statusCode ? error.message : "AI_UNAVAILABLE");
  }
 });

 server.on("error",error => {
  if (error.code === "EADDRINUSE") {
   console.error(`Port ${PORT} is already in use. Close the other portfolio server and try again.`);
  } else {
   console.error("Could not start the local portfolio server:",error.message);
  }
  process.exitCode = 1;
 });

 server.listen(PORT,HOST,() => {
  const url = `http://${HOST}:${PORT}/portfolio.html`;
  console.log(`Portfolio: ${url}`);
  console.log("Keep this window open while using the site. Press Ctrl+C to stop.");
  if (!process.env.GEMINI_API_KEY) {
   console.log("AI is not configured yet. Run setup-gemini.bat to enable Gemini replies.");
  }
  execFile("cmd.exe",["/d","/s","/c",`start "" "${url}"`],error => {
   if (error) console.error("The portfolio server is running; open its URL in your browser.");
  });
 });
}

start().catch(error => {
 console.error(error.message);
 process.exitCode = 1;
});
