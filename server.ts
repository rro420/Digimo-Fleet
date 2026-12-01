import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ExportRowSchema = z.object({
  id: z.string().max(128),
  mode: z.string().max(32),
  status: z.string().max(32),
  requesterName: z.string().max(120),
  department: z.string().max(80),
  pickupAddress: z.string().max(240),
  dropoffAddress: z.string().max(240),
  scheduledAt: z.string().max(64),
  estimatedCost: z.number(),
  assignedDriverName: z.string().max(120).nullable().optional(),
  assignedVehiclePlate: z.string().max(32).nullable().optional(),
  podRecipient: z.string().max(120).nullable().optional(),
});

const ExportPayloadSchema = z.object({
  rows: z.array(ExportRowSchema).max(2000),
});

function csvSafeCell(value: unknown): string {
  const raw = value == null ? '' : String(value);
  // Neutralize CSV formula injection characters (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

interface RealtimeClient {
  ws: WebSocket;
  role: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set<RealtimeClient>();

  wss.on('connection', (ws) => {
    const client: RealtimeClient = { ws, role: 'GUEST' };
    clients.add(client);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          role?: string;
          payload?: Record<string, unknown>;
        };

        if (msg.type === 'join' && typeof msg.role === 'string') {
          client.role = msg.role.slice(0, 32);
          ws.send(JSON.stringify({ type: 'joined', role: client.role }));
          return;
        }

        // Enforce Privacy-by-Design gate on live telemetry broadcasts
        if (msg.type === 'telemetry:update') {
          if (msg.payload?.status !== 'ON_TRIP') {
            ws.send(JSON.stringify({ type: 'error', message: 'Telemetry blocked outside ON_TRIP state' }));
            return;
          }
        }

        if (
          msg.type === 'dispatch:rematch' ||
          msg.type === 'trip:status' ||
          msg.type === 'telemetry:update' ||
          msg.type === 'tracking:stopped'
        ) {
          const outbound = JSON.stringify({
            type: msg.type,
            payload: msg.payload ?? {},
            serverTime: new Date().toISOString(),
          });
          for (const peer of clients) {
            if (peer.ws.readyState === WebSocket.OPEN) {
              peer.ws.send(outbound);
            }
          }
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      clients.delete(client);
    });
  });

  // Health & architecture info endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'digimo-fleet-api',
      connectedSockets: clients.size,
      timestamp: new Date().toISOString(),
    });
  });

  // Real CSV Report Export endpoint for Admin Cockpit
  app.post('/api/reports/export', (req, res) => {
    const parsed = ExportPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid report payload' });
    }

    const headers = [
      'Request ID',
      'Mode',
      'Status',
      'Requester',
      'Department',
      'Pickup',
      'Destination',
      'Scheduled',
      'Estimated Cost (USD)',
      'Assigned Driver',
      'Vehicle Plate',
      'POD Recipient',
    ];

    const csvLines = [
      headers.map(csvSafeCell).join(','),
      ...parsed.data.rows.map((r) =>
        [
          r.id,
          r.mode,
          r.status,
          r.requesterName,
          r.department,
          r.pickupAddress,
          r.dropoffAddress,
          r.scheduledAt,
          r.estimatedCost.toFixed(2),
          r.assignedDriverName ?? '',
          r.assignedVehiclePlate ?? '',
          r.podRecipient ?? '',
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="digimo-fleet-report-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    return res.send(csvLines.join('\r\n'));
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Digimo Fleet server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
