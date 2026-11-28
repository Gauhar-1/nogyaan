#!/usr/bin/env node

/**
 * @file src/index.ts
 * @description Master Stdio MCP Server Entry Point for nogyaan.
 * Enforces strict FSM stages, Zod schemas, Anti-Jargon validation,
 * referential integrity checks, and serves the Studio UI on http://localhost:4321.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  ListResourcesRequestSchema,
  ReadResourceRequestSchema
} from '@modelcontextprotocol/sdk/types.js';

import { PresetRegistryService } from './services/preset-registry.service.js';
import { PromptCompilerService } from './services/prompt-compiler.service.js';
import { SessionDagService } from './services/session-dag.service.js';
import { StateManager } from './v2/state-manager.js';
import { WritersRoomService } from './v2/writers-room.service.js';
import { AssetLockerService } from './v2/asset-locker.service.js';
import { DpPitchService } from './v2/dp-pitch.service.js';
import { RerollService } from './v2/reroll.service.js';
import { Medium } from './v2/types.js';
import { generateTreatmentPdfBuffer } from './v2/pdf-generator.js';
import { registerMcpPrompts } from './mcp/prompts.js';
import { registerMcpTools } from './mcp/tools.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Resolves the package root directory relative to import.meta.url by searching upwards.
 */
function getPackageRoot(): string {
  let curr = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(curr, 'package.json'))) {
      return curr;
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

// Initialize Single-Responsibility Services
const promptCompiler = new PromptCompilerService();
const presetRegistry = new PresetRegistryService();
const sessionService = new SessionDagService(undefined, promptCompiler);

// Initialize V2 Architecture Services
const stateManager = new StateManager();
const writersRoom = new WritersRoomService(stateManager);
const assetLocker = new AssetLockerService(stateManager);
const dpPitch = new DpPitchService(stateManager);
const rerollService = new RerollService(stateManager);

function parseJsonBody<T = any>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : ({} as T));
      } catch (err: any) {
        reject(new Error(`Invalid JSON body: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

// ============================================================================
// 1. Studio Web Server (http://localhost:4321) - Zero HTML Entity Corruption
// ============================================================================

export interface SessionSummary {
  sessionId: string;
  filename: string;
  projectId: string;
  project_id: string;
  company?: string;
  product?: string;
  stage?: string;
  core_premise?: string;
  updatedAt: string;
  mtime: number;
  size: number;
}

export function listAllSessions(): SessionSummary[] {
  const sessionsDir = sessionService.getSessionsDir();
  if (!fs.existsSync(sessionsDir)) {
    return [];
  }

  const files = fs.readdirSync(sessionsDir);
  const results: SessionSummary[] = [];

  for (const file of files) {
    if (!file.endsWith('.json') || file.startsWith('.')) continue;
    const fullPath = path.join(sessionsDir, file);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;

      const sessionId = path.basename(file, '.json');
      let parsed: any = {};
      try {
        parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      } catch {}

      const projectId = parsed.project_id || parsed.sessionId || sessionId;
      const company = parsed.company || parsed.brand || '';
      let product = '';
      if (typeof parsed.product === 'string') {
        product = parsed.product;
      } else if (typeof parsed.assets?.product === 'string') {
        product = parsed.assets.product;
      } else if (parsed.assets?.product?.name) {
        product = parsed.assets.product.name;
      }
      const stage = parsed.stage || (parsed.scenes && parsed.scenes.length > 0 ? 'SCENES_DEFINED' : 'INITIAL');
      const corePremise = parsed.core_premise || parsed.coreTheme?.themePremise || parsed.goal || '';

      results.push({
        sessionId,
        filename: file,
        projectId,
        project_id: projectId,
        company,
        product,
        stage,
        core_premise: corePremise,
        updatedAt: stat.mtime.toISOString(),
        mtime: stat.mtimeMs,
        size: stat.size
      });
    } catch {}
  }

  // Sort by mtime descending (most recently modified session first)
  results.sort((a, b) => b.mtime - a.mtime);
  return results;
}

function getStudioSession(requestedId?: string): { sessionId?: string; manager: StateManager } {
  const sessionId = requestedId?.trim() || listAllSessions()[0]?.sessionId;
  if (!sessionId) return { manager: stateManager };
  if (sessionId.startsWith('.') || /[<>:"/\\|?*]/.test(sessionId) || sessionId.includes('\0')) {
    throw new URIError('Invalid session ID.');
  }
  const sessionPath = path.join(sessionService.getSessionsDir(), `${sessionId}.json`);
  return { sessionId, manager: new StateManager(sessionPath, sessionId, true) };
}

function sendStudioSessionError(res: http.ServerResponse, error: unknown): void {
  let status = 500;
  let message = 'Could not read the saved session. Check the NoGyaan server log.';
  if (error instanceof URIError) {
    status = 400;
    message = 'Invalid session ID.';
  } else if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
    status = 404;
    message = 'Saved session not found.';
  } else {
    console.error('[nogyaan] Studio session load failed:', error);
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: message }));
}

function startStudioServer(port: number = 4321): Promise<string> {
  const server = http.createServer((req, res) => {
    const host = req.headers.host;
    const origin = req.headers.origin;
    if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) ||
        (origin && origin !== `http://${host}`)) {
      res.writeHead(403);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://localhost:${port}`);

    // GET /api/sessions: Lists all saved session files in .nogyaan/sessions/ (most recently modified first)
    if (req.method === 'GET' && parsedUrl.pathname === '/api/sessions') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      const sessions = listAllSessions();
      res.end(JSON.stringify(sessions, null, 2));
      return;
    }

    // API endpoint returning current active session state as raw UTF-8 JSON
    if (parsedUrl.pathname === '/api/graph') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      const requestedId =
        parsedUrl.searchParams.get('session') ||
        parsedUrl.searchParams.get('session_id') ||
        parsedUrl.searchParams.get('sessionId') ||
        undefined;
      let currentSession = null;
      try {
        currentSession = requestedId
          ? sessionService.loadSession(requestedId)
          : sessionService.getLatestSession();
      } catch {}
      if (currentSession) {
        res.end(JSON.stringify({ ...currentSession, pending_shot_concepts: undefined }, null, 2));
      } else {
        res.end(JSON.stringify({ status: 'NO_ACTIVE_SESSION' }));
      }
      return;
    }

    // ========================================================================
    // V2 Architecture Endpoints (State, SSE Stream, Pitch & Targeted Re-Roll)
    // ========================================================================

    // 1. Get State (GET /api/state, GET /api/state/:sessionId, GET /api/v2/state, GET /api/v2/state/:sessionId)
    if (
      req.method === 'GET' &&
      (parsedUrl.pathname === '/api/state' ||
       parsedUrl.pathname.startsWith('/api/state/') ||
       parsedUrl.pathname === '/api/v2/state' ||
       parsedUrl.pathname.startsWith('/api/v2/state/'))
    ) {
      try {
        const pathMatch = parsedUrl.pathname.match(/^\/api\/(?:v2\/)?state\/(.+)$/);
        const requestedId = (pathMatch ? decodeURIComponent(pathMatch[1]) : undefined) ||
          parsedUrl.searchParams.get('session') ||
          parsedUrl.searchParams.get('session_id') ||
          parsedUrl.searchParams.get('sessionId') ||
          undefined;
        const { manager } = getStudioSession(requestedId);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(manager.getState(), null, 2));
      } catch (error) {
        sendStudioSessionError(res, error);
      }
      return;
    }

    // 1.5. Native JSON-to-PDF Export (GET /api/v2/export-pdf or /api/v2/pdf or /api/export-pdf)
    if (
      req.method === 'GET' &&
      (parsedUrl.pathname === '/api/v2/export-pdf' ||
       parsedUrl.pathname === '/api/v2/pdf' ||
       parsedUrl.pathname === '/api/export-pdf' ||
       parsedUrl.pathname === '/api/pdf')
    ) {
      try {
        const requestedId =
          parsedUrl.searchParams.get('session') ||
          parsedUrl.searchParams.get('session_id') ||
          parsedUrl.searchParams.get('sessionId') ||
          undefined;

        const { manager } = getStudioSession(requestedId);
        const currentState = manager.getState();
        const pdfBuffer = generateTreatmentPdfBuffer(currentState);
        const filename = currentState.project_id
          ? `nogyaan-${currentState.project_id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-treatment.pdf`
          : 'nogyaan-treatment.pdf';

        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': pdfBuffer.length
        });
        res.end(pdfBuffer);
      } catch (error) {
        sendStudioSessionError(res, error);
      }
      return;
    }

    // 2. Server-Sent Events (SSE) Live Sync Stream (GET /api/v2/events or /api/events)
    if (
      req.method === 'GET' &&
      (parsedUrl.pathname === '/api/v2/events' || parsedUrl.pathname === '/api/events')
    ) {
      const requestedId =
        parsedUrl.searchParams.get('session') ||
        parsedUrl.searchParams.get('session_id') ||
        parsedUrl.searchParams.get('sessionId') ||
        undefined;

      let session: ReturnType<typeof getStudioSession>;
      try {
        session = getStudioSession(requestedId);
      } catch (error) {
        sendStudioSessionError(res, error);
        return;
      }

      const { manager: sm, sessionId } = session;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });

      // Send initial handshake and state
      res.write(`: connected\n\n`);
      res.write(`data: ${JSON.stringify({ type: 'INIT', state: sm.getState(), sessionId })}\n\n`);

      let lastSnapshot = JSON.stringify(sm.getState());
      const refresh = setInterval(() => {
        try {
          const { manager } = getStudioSession(sessionId);
          const state = manager.getState();
          const snapshot = JSON.stringify(state);
          if (snapshot !== lastSnapshot) {
            lastSnapshot = snapshot;
            res.write(`data: ${JSON.stringify({ type: 'STATE_UPDATED', state, sessionId })}\n\n`);
          }
        } catch {
          // A session being saved or removed must not terminate the listener.
        }
      }, 1000);
      const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 15000);
      res.on('close', () => {
        clearInterval(refresh);
        clearInterval(heartbeat);
      });
      return;
    }

    // 3. Update Global Medium (POST /api/v2/medium)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/medium') {
      parseJsonBody<{ medium: Medium }>(req)
        .then((body) => {
          try {
            const newState = stateManager.updateGlobalMedium(body.medium);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, state: newState }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 4. Update Asset Bible (POST /api/v2/assets)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/assets') {
      parseJsonBody(req)
        .then((body) => {
          try {
            const currentState = stateManager.getState();
            const assets = {
              characters: body.characters !== undefined ? body.characters : currentState.assets.characters,
              backgrounds: body.backgrounds !== undefined ? body.backgrounds : currentState.assets.backgrounds,
              product: body.product !== undefined ? body.product : currentState.assets.product
            };
            const newState = stateManager.updateAssetBible(assets);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, state: newState }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 5. Pitch Script Options (POST /api/v2/pitch-script)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/pitch-script') {
      parseJsonBody(req)
        .then(async (body) => {
          try {
            const options = await writersRoom.pitchScriptOptions(body);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, scene_id: body.scene_id, options }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 6. Lock Script Option (POST /api/v2/lock-script)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/lock-script') {
      parseJsonBody(req)
        .then((body) => {
          try {
            const newState = stateManager.lockScript(body.scene_id, body.script);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, state: newState }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 7. Pitch Shot Concepts (POST /api/v2/pitch-shot-concepts)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/pitch-shot-concepts') {
      parseJsonBody(req)
        .then(async (body) => {
          try {
            const pitch = await dpPitch.pitchShotConcepts(body);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, ...pitch }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 7.5. Compile SOTA Prompt (POST /api/v2/compile-sota-prompt)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/compile-sota-prompt') {
      parseJsonBody(req)
        .then(async (body) => {
          try {
            const result = await dpPitch.compileSotaPrompt(body);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 7.8. Pitch Shot Options (POST /api/v2/pitch-shot - Legacy Wrapper)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/pitch-shot') {
      parseJsonBody(req)
        .then(async (body) => {
          try {
            const options = await dpPitch.pitchShotOptions(body);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, scene_id: body.scene_id, shot_id: body.shot_id, options }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 8. Lock Shot Option (POST /api/v2/lock-shot)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/lock-shot') {
      parseJsonBody(req)
        .then((body) => {
          try {
            const spatialFacts = body.spatial_facts || body.spatial_memory_updates;
            const newState = stateManager.lockShot(
              body.scene_id,
              body.shot_id,
              body.shot,
              spatialFacts
            );
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, state: newState }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 8.1. Update Global Director Notes (POST /api/v2/director-notes)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/director-notes') {
      parseJsonBody<{ notes?: string; global_director_notes?: string }>(req)
        .then((body) => {
          try {
            const notes = body.notes !== undefined ? body.notes : (body.global_director_notes || '');
            const newState = stateManager.setGlobalDirectorNotes(notes);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, state: newState }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 8.5. Extract Active Assets & Tag Scenes (POST /api/v2/extract-assets)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/extract-assets') {
      assetLocker.extractActiveAssets()
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: true, extraction: result.extraction, state: result.state }));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // 9. Targeted Re-Roll (POST /api/v2/reroll-node)
    if (req.method === 'POST' && parsedUrl.pathname === '/api/v2/reroll-node') {
      parseJsonBody(req)
        .then(async (body) => {
          try {
            const result = await rerollService.rerollNode({
              node_id: body.node_id,
              user_feedback: body.user_feedback
            });
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: true, result }));
          } catch (err: any) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: err.message }));
          }
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        });
      return;
    }

    // Serve Static Assets from assets/ directory (e.g. /assets/logo.png)
    if (parsedUrl.pathname.startsWith('/assets/')) {
      const pkgRoot = getPackageRoot();
      const relativeAsset = parsedUrl.pathname.replace(/^\/assets\//, '');
      const assetFilePath = path.resolve(pkgRoot, 'assets', relativeAsset);
      const assetsDir = path.resolve(pkgRoot, 'assets');

      if (assetFilePath.startsWith(assetsDir) && fs.existsSync(assetFilePath)) {
        try {
          const stat = fs.statSync(assetFilePath);
          if (stat.isFile()) {
            const ext = path.extname(assetFilePath).toLowerCase();
            const contentTypes: Record<string, string> = {
              '.png': 'image/png',
              '.svg': 'image/svg+xml',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.webp': 'image/webp',
              '.gif': 'image/gif',
              '.ico': 'image/x-icon'
            };
            const contentType = contentTypes[ext] || 'application/octet-stream';
            res.writeHead(200, {
              'Content-Type': contentType,
              'Content-Length': stat.size,
              'Cache-Control': 'public, max-age=86400'
            });
            fs.createReadStream(assetFilePath).pipe(res);
            return;
          }
        } catch {}
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Asset Not Found');
      return;
    }

    // Serve Vendor Libraries (e.g. /vendor/jspdf.umd.min.js for offline native PDF generation)
    if (parsedUrl.pathname === '/vendor/jspdf.umd.min.js') {
      const pkgRoot = getPackageRoot();
      const jspdfCandidates = [
        path.join(pkgRoot, 'node_modules', 'jspdf', 'dist', 'jspdf.umd.min.js'),
        path.resolve(__dirname, '..', 'node_modules', 'jspdf', 'dist', 'jspdf.umd.min.js')
      ];
      for (const p of jspdfCandidates) {
        if (fs.existsSync(p)) {
          res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=86400'
          });
          fs.createReadStream(p).pipe(res);
          return;
        }
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('jsPDF vendor bundle not found.');
      return;
    }

    // Serve Studio Visual Canvas
    if (parsedUrl.pathname === '/' || parsedUrl.pathname === '/index.html') {
      const pkgRoot = getPackageRoot();
      const candidates = [
        path.join(pkgRoot, 'dist', 'ui', 'studio-app.html'),
        path.join(pkgRoot, 'src', 'ui', 'studio-app.html'),
        path.resolve(__dirname, 'ui/studio-app.html'),
        path.resolve(__dirname, '../src/ui/studio-app.html')
      ];

      let html = '';
      for (const c of candidates) {
        if (fs.existsSync(c)) {
          html = fs.readFileSync(c, 'utf-8');
          break;
        }
      }

      if (html) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('studio-app.html not found.');
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  });

  return new Promise((resolve, reject) => {
    function onError(error: NodeJS.ErrnoException): void {
      server.off('listening', onListening);
      if (error.code === 'EADDRINUSE' && port !== 0) {
        port = 0;
        console.error('[nogyaan] Studio default port in use. Selecting an available port.');
        server.listen(port, '127.0.0.1', onListening);
        return;
      }
      reject(error);
    }
    function onListening(): void {
      server.off('error', onError);
      server.on('error', (error) => console.error('[nogyaan] Studio server error:', error));
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Could not determine the Studio URL.'));
        return;
      }
      const origin = `http://localhost:${address.port}`;
      console.error(`[nogyaan] Studio visual canvas running at ${origin}`);
      resolve(origin);
    }
    server.on('error', onError);
    server.listen(port, '127.0.0.1', onListening);
  });
}

// ============================================================================
// 2. MCP Server Definition & Handlers
// ============================================================================

const server = new Server(
  {
    name: 'nogyaan',
    version: '1.0.0'
  },
  {
    capabilities: {
      prompts: {},
      tools: {},
      resources: {}
    }
  }
);

// Register Dynamic MCP Prompts for Claude Slash Commands (/preset-...)
registerMcpPrompts(server, presetRegistry);

let studioOrigin = 'http://localhost:4321';

// Register MCP Tools (list_presets, init_brief, branch_scene, lock_assets, pitch_script_options, pitch_shot_options, etc.)
registerMcpTools(
  server,
  sessionService,
  presetRegistry,
  promptCompiler,
  stateManager,
  writersRoom,
  dpPitch,
  rerollService,
  assetLocker,
  () => studioOrigin
);

// Expose Resources: Current Active Story Graph and V2 State
server.setRequestHandler(ListResourcesRequestSchema, async () => {
  return {
    resources: [
      {
        uri: 'nogyaan://story_graph',
        name: 'nogyaan Story Graph',
        description:
          'Authoritative state machine containing locked decisions, screenplay treatment, assets, and shot list.',
        mimeType: 'application/json'
      },
      {
        uri: 'nogyaan://v2/state',
        name: 'nogyaan V2 State',
        description:
          'V2 State Manager (nogyaan-state.json) containing global medium, asset bible, scenes, and shots.',
        mimeType: 'application/json'
      }
    ]
  };
});

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  if (
    request.params.uri === 'nogyaan://story_graph' ||
    request.params.uri.endsWith('://story_graph')
  ) {
    const session = sessionService.getLatestSession();
    return {
      contents: [
        {
          uri: request.params.uri,
          mimeType: 'application/json',
          text: JSON.stringify({ ...session, pending_shot_concepts: undefined }, null, 2)
        }
      ]
    };
  }

  if (
    request.params.uri === 'nogyaan://v2/state' ||
    request.params.uri.endsWith('://v2/state')
  ) {
    const v2State = stateManager.getState();
    return {
      contents: [
        {
          uri: request.params.uri,
          mimeType: 'application/json',
          text: JSON.stringify(v2State, null, 2)
        }
      ]
    };
  }

  throw new Error(`Resource not found: ${request.params.uri}`);
});

// ============================================================================
// 3. Main Launch
// ============================================================================

async function main() {
  const port = Number(process.env.NOGYAAN_STUDIO_PORT ?? 4321);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid NOGYAAN_STUDIO_PORT.");
  studioOrigin = await startStudioServer(port);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[nogyaan] nogyaan MCP Server running on stdio.');
  return studioOrigin;
}

export const studioReady = main().catch((err) => {
  console.error('[nogyaan] Fatal server error:', err);
  process.exit(1);
});
