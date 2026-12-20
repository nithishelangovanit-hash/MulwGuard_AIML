import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_RISK_CONFIG,
  buildDashboardSummary,
  buildGraphPayload,
  generateMuleguardDataset,
  recalculateAllRisks,
  simulateMlScore,
} from './src/lib/dataEngine.ts';
import { MODEL_INFO, NOTEBOOK_EXPERIMENTS, PAYSIM_EDA_FACTS } from './src/lib/modelMetrics.ts';
import type {
  AlertStatus,
  AuthUser,
  InvestigationReportRecord,
  InvestigationStatus,
  ModelKey,
  PredictRequest,
  RiskConfig,
  UserRole,
} from './src/lib/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEMO_EMAIL = (process.env.DEMO_EMAIL || 'demo@muleguard.ai').toLowerCase();
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'MuleGuard@2026';

// In-memory session store (demo-only; never stores real secrets or external PII)
const sessions = new Map<string, AuthUser>();

// In-memory stateful demonstration store (ready for SQLite/PostgreSQL swap)
let riskConfig: RiskConfig = { ...DEFAULT_RISK_CONFIG };
let dataset = generateMuleguardDataset(riskConfig);
let reportHistory: InvestigationReportRecord[] = [];
let auditLog: { timestamp: string; actor: string; action: string; target: string }[] = [
  {
    timestamp: new Date().toISOString(),
    actor: 'System',
    action: 'Seeded deterministic dataset (5,000 transactions, 500 customers, 30 merchants, Project Blue Network)',
    target: 'DATASET',
  },
];

function extractToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

function getSessionUser(req: Request): AuthUser | null {
  const token = extractToken(req);
  if (!token) return null;
  return sessions.get(token) ?? null;
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = getSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in with the demo account.' });
    return;
  }
  (req as Request & { user?: AuthUser }).user = user;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const user = getSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator role required for this action.' });
    return;
  }
  (req as Request & { user?: AuthUser }).user = user;
  next();
}

function resetDemoState(actor: string): void {
  riskConfig = { ...DEFAULT_RISK_CONFIG };
  dataset = generateMuleguardDataset(riskConfig);
  reportHistory = [];
  auditLog = [
    {
      timestamp: new Date().toISOString(),
      actor,
      action: 'Demonstration environment reset to baseline seed state',
      target: 'DEMO_RESET',
    },
  ];
}

const VALID_INV_STATUSES: InvestigationStatus[] = [
  'None',
  'Requires Review',
  'Under Investigation',
  'Cleared',
  'Escalated',
];

const VALID_ALERT_STATUSES: AlertStatus[] = [
  'Open',
  'Under Review',
  'Escalated',
  'Cleared',
  'False Positive',
];

const app = express();
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'MULEGUARD API',
    mode: 'simulated_demo',
    transactions: dataset.transactions.length,
    accounts: dataset.accounts.size,
  });
});

// --- AUTH ---
app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const requestedRole: UserRole = req.body?.role === 'analyst' ? 'analyst' : 'admin';

  if (email !== DEMO_EMAIL || password !== DEMO_PASSWORD) {
    res.status(401).json({ error: 'Invalid credentials. Use demo@muleguard.ai / MuleGuard@2026.' });
    return;
  }

  const user: AuthUser = {
    email: DEMO_EMAIL,
    name: requestedRole === 'admin' ? 'Elena Vance (Demo)' : 'Marcus Chen (Demo)',
    role: requestedRole,
    title: requestedRole === 'admin' ? 'Platform Administrator' : 'Senior Financial Crime Analyst',
  };

  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, user);

  res.json({ token, user, demoMode: true });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractToken(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user, demoMode: true });
});

// --- REQUIRED ML / MODEL ENDPOINTS ---
app.post('/api/predict', (req, res) => {
  const body = req.body as Partial<PredictRequest>;
  const amount = Number(body?.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    res.status(400).json({ error: 'Valid non-negative numeric amount is required.' });
    return;
  }
  const input: PredictRequest = {
    transaction_id: typeof body?.transaction_id === 'string' && body.transaction_id.trim()
      ? body.transaction_id.trim().slice(0, 48)
      : 'TXN-CUSTOM',
    amount,
    oldbalanceOrg: Number(body?.oldbalanceOrg) || 0,
    newbalanceOrig: Number(body?.newbalanceOrig) || 0,
    oldbalanceDest: Number(body?.oldbalanceDest) || 0,
    newbalanceDest: Number(body?.newbalanceDest) || 0,
    type_CASH_IN: Number(body?.type_CASH_IN) ? 1 : 0,
    type_CASH_OUT: Number(body?.type_CASH_OUT) ? 1 : 0,
    type_DEBIT: Number(body?.type_DEBIT) ? 1 : 0,
    type_PAYMENT: Number(body?.type_PAYMENT) ? 1 : 0,
    type_TRANSFER: Number(body?.type_TRANSFER) ? 1 : 0,
  };
  res.json(simulateMlScore(input, riskConfig.activeModel));
});

app.post('/api/analyze', (req, res) => {
  const body = req.body as Partial<PredictRequest> & { sender?: string; receiver?: string };
  const amount = Number(body?.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    res.status(400).json({ error: 'Valid non-negative numeric amount is required.' });
    return;
  }
  const prediction = simulateMlScore(
    {
      transaction_id: typeof body?.transaction_id === 'string' && body.transaction_id.trim()
        ? body.transaction_id.trim().slice(0, 48)
        : 'ANL-CUSTOM',
      amount,
      oldbalanceOrg: Number(body?.oldbalanceOrg) || 0,
      newbalanceOrig: Number(body?.newbalanceOrig) || 0,
      oldbalanceDest: Number(body?.oldbalanceDest) || 0,
      newbalanceDest: Number(body?.newbalanceDest) || 0,
      type_CASH_IN: Number(body?.type_CASH_IN) ? 1 : 0,
      type_CASH_OUT: Number(body?.type_CASH_OUT) ? 1 : 0,
      type_DEBIT: Number(body?.type_DEBIT) ? 1 : 0,
      type_PAYMENT: Number(body?.type_PAYMENT) ? 1 : 0,
      type_TRANSFER: Number(body?.type_TRANSFER) ? 1 : 0,
    },
    riskConfig.activeModel
  );
  const senderAcc = typeof body?.sender === 'string' ? dataset.accounts.get(body.sender.trim()) : undefined;
  const receiverAcc = typeof body?.receiver === 'string' ? dataset.accounts.get(body.receiver.trim()) : undefined;

  res.json({
    ...prediction,
    senderContext: senderAcc
      ? {
          id: senderAcc.id,
          combinedRiskScore: senderAcc.combinedRiskScore,
          roleTag: senderAcc.roleTag,
          graphScore: senderAcc.graphScore,
        }
      : null,
    receiverContext: receiverAcc
      ? {
          id: receiverAcc.id,
          combinedRiskScore: receiverAcc.combinedRiskScore,
          roleTag: receiverAcc.roleTag,
          graphScore: receiverAcc.graphScore,
        }
      : null,
    hybridRecommendation:
      prediction.risk_level === 'HIGH'
        ? 'Queue transaction and linked accounts for manual analyst investigation.'
        : prediction.risk_level === 'MEDIUM'
          ? 'Monitor counterparty velocity over the next 24 hours.'
          : 'No immediate intervention required under current demonstration thresholds.',
  });
});

app.get('/api/model-metrics', (_req, res) => {
  res.json({
    activeModel: riskConfig.activeModel,
    experiments: NOTEBOOK_EXPERIMENTS,
    edaFacts: PAYSIM_EDA_FACTS,
  });
});

app.get('/api/model-information', (_req, res) => {
  res.json({
    ...MODEL_INFO,
    activeModel: riskConfig.activeModel,
    riskConfig,
    datasetStats: {
      transactions: dataset.transactions.length,
      totalAccounts: dataset.accounts.size,
      customers: [...dataset.accounts.values()].filter((a) => a.kind === 'customer').length,
      merchants: [...dataset.accounts.values()].filter((a) => a.kind === 'merchant').length,
      alerts: dataset.alerts.length,
    },
  });
});

// --- DASHBOARD ---
app.get('/api/dashboard', requireAuth, (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type : 'ALL';
  const risk = typeof req.query.risk === 'string' ? req.query.risk : 'ALL';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const summary = buildDashboardSummary(dataset, riskConfig, { type, risk, search });
  res.json({ summary, riskConfig });
});

// --- TRANSACTIONS ---
app.get('/api/transactions', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const type = typeof req.query.type === 'string' ? req.query.type : 'ALL';
  const risk = typeof req.query.risk === 'string' ? req.query.risk : 'ALL';
  const status = typeof req.query.status === 'string' ? req.query.status : 'ALL';
  const blueOnly = req.query.blueOnly === 'true';
  const minStep = Number(req.query.minStep) || 1;
  const maxStep = Number(req.query.maxStep) || 132;
  const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'step';
  const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize) || 25));

  const filtered = dataset.transactions.filter((tx) => {
    if (type !== 'ALL' && tx.type !== type) return false;
    if (risk !== 'ALL' && tx.riskLevel !== risk) return false;
    if (status !== 'ALL' && tx.status !== status) return false;
    if (blueOnly && !tx.isBlueNetwork) return false;
    if (tx.step < minStep || tx.step > maxStep) return false;
    if (search) {
      if (
        !tx.id.toLowerCase().includes(search) &&
        !tx.nameOrig.toLowerCase().includes(search) &&
        !tx.nameDest.toLowerCase().includes(search)
      ) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'amount') return (a.amount - b.amount) * sortDir;
    if (sortBy === 'risk') return (a.riskScore - b.riskScore) * sortDir;
    if (sortBy === 'probability') return (a.mlProbability - b.mlProbability) * sortDir;
    return (a.step - b.step) * sortDir || a.id.localeCompare(b.id);
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  res.json({
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

app.get('/api/transactions/:id', requireAuth, (req, res) => {
  const tx = dataset.transactions.find((t) => t.id === req.params.id);
  if (!tx) {
    res.status(404).json({ error: 'Transaction not found' });
    return;
  }
  const sender = dataset.accounts.get(tx.nameOrig) ?? null;
  const receiver = dataset.accounts.get(tx.nameDest) ?? null;
  const related = dataset.transactions
    .filter(
      (t) =>
        t.id !== tx.id &&
        (t.nameOrig === tx.nameOrig || t.nameDest === tx.nameOrig || t.nameOrig === tx.nameDest || t.nameDest === tx.nameDest)
    )
    .slice(0, 8);
  res.json({ transaction: tx, sender, receiver, related });
});

app.patch('/api/transactions/:id/status', requireAuth, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  const tx = dataset.transactions.find((t) => t.id === req.params.id);
  if (!tx) {
    res.status(404).json({ error: 'Transaction not found' });
    return;
  }
  const status = req.body?.status as InvestigationStatus;
  if (!VALID_INV_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Invalid investigation status' });
    return;
  }
  tx.status = status;
  auditLog.unshift({
    timestamp: new Date().toISOString(),
    actor: user.name,
    action: `Updated transaction status to "${status}"`,
    target: tx.id,
  });
  res.json({ transaction: tx });
});

// --- ACCOUNTS ---
app.get('/api/accounts', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const kind = typeof req.query.kind === 'string' ? req.query.kind : 'ALL';
  const risk = typeof req.query.risk === 'string' ? req.query.risk : 'ALL';
  const limit = Math.min(550, Math.max(10, Number(req.query.limit) || 120));

  const list = [...dataset.accounts.values()]
    .filter((acc) => {
      if (kind !== 'ALL' && acc.kind !== kind) return false;
      if (risk !== 'ALL' && acc.riskLevel !== risk) return false;
      if (search && !acc.id.toLowerCase().includes(search) && !acc.label.toLowerCase().includes(search) && !acc.roleTag.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.combinedRiskScore - a.combinedRiskScore || b.totalIncoming - a.totalIncoming)
    .slice(0, limit);

  res.json({ items: list, total: dataset.accounts.size });
});

app.get('/api/accounts/:id', requireAuth, (req, res) => {
  const acc = dataset.accounts.get(req.params.id);
  if (!acc) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  const txs = dataset.transactions
    .filter((t) => t.nameOrig === acc.id || t.nameDest === acc.id)
    .sort((a, b) => b.step - a.step);
  const alerts = dataset.alerts.filter((a) => a.accountId === acc.id);
  res.json({ account: acc, transactions: txs.slice(0, 60), totalTransactions: txs.length, alerts, riskConfig });
});

app.patch('/api/accounts/:id/status', requireAuth, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  const acc = dataset.accounts.get(req.params.id);
  if (!acc) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  const status = req.body?.status as InvestigationStatus;
  if (!VALID_INV_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  acc.status = status;
  acc.lastUpdated = new Date().toISOString();
  if (typeof req.body?.note === 'string' && req.body.note.trim()) {
    acc.notes.unshift({
      id: `NOTE-${Date.now()}`,
      author: user.name,
      timestamp: acc.lastUpdated,
      text: req.body.note.trim().slice(0, 600),
    });
  }
  auditLog.unshift({
    timestamp: acc.lastUpdated,
    actor: user.name,
    action: `Set account investigation status to "${status}"`,
    target: acc.id,
  });
  res.json({ account: acc });
});

// --- SMURFING ---
app.get('/api/smurfing', requireAuth, (_req, res) => {
  const suspects = [...dataset.accounts.values()]
    .filter((a) => a.kind === 'customer' && (a.smurfingScore >= 35 || (a.isBlueNetwork && a.blueRole === 'collection')))
    .sort((a, b) => b.smurfingScore - a.smurfingScore || b.maxStepFanIn - a.maxStepFanIn)
    .slice(0, 20)
    .map((acc) => {
      const relatedTx = dataset.transactions
        .filter((t) => t.nameDest === acc.id || t.nameOrig === acc.id)
        .sort((a, b) => a.step - b.step);
      const timeline = relatedTx.reduce<{ step: number; incoming: number; outgoing: number; count: number }[]>((arr, tx) => {
        let bucket = arr.find((b) => b.step === tx.step);
        if (!bucket) {
          bucket = { step: tx.step, incoming: 0, outgoing: 0, count: 0 };
          arr.push(bucket);
        }
        if (tx.nameDest === acc.id) bucket.incoming += tx.amount;
        else bucket.outgoing += tx.amount;
        bucket.count += 1;
        return arr;
      }, []);
      return {
        account: acc,
        timeline,
        sampleTransactions: relatedTx.slice(0, 12),
      };
    });

  res.json({ items: suspects, fanInBenchmarkP99: PAYSIM_EDA_FACTS.fanInP99PerStep });
});

// --- MERCHANTS ---
app.get('/api/merchants', requireAuth, (_req, res) => {
  const merchants = [...dataset.accounts.values()]
    .filter((a) => a.kind === 'merchant')
    .sort((a, b) => b.merchantScore - a.merchantScore || b.totalIncoming - a.totalIncoming);

  const customersSummary = [...dataset.accounts.values()].filter((a) => a.kind === 'customer');
  const avgCustVolume =
    customersSummary.length > 0
      ? customersSummary.reduce((s, c) => s + c.totalIncoming, 0) / customersSummary.length
      : 0;
  const avgMerchVolume =
    merchants.length > 0 ? merchants.reduce((s, m) => s + m.totalIncoming, 0) / merchants.length : 0;

  res.json({
    merchants,
    comparison: {
      customerCount: customersSummary.length,
      merchantCount: merchants.length,
      avgCustomerIncoming: Math.round(avgCustVolume * 100) / 100,
      avgMerchantIncoming: Math.round(avgMerchVolume * 100) / 100,
      merchantOutgoingTotal: merchants.reduce((s, m) => s + m.outgoingCount, 0),
    },
  });
});

// --- GRAPH ---
app.get('/api/graph', requireAuth, (req, res) => {
  const mode = req.query.mode === 'blue' || req.query.mode === 'all' ? req.query.mode : 'suspicious';
  const focus = typeof req.query.focus === 'string' && req.query.focus.trim() ? req.query.focus.trim() : undefined;
  const payload = buildGraphPayload(dataset, mode, focus);
  res.json(payload);
});

// --- ALERTS ---
app.get('/api/alerts', requireAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'ALL';
  const risk = typeof req.query.risk === 'string' ? req.query.risk : 'ALL';
  const type = typeof req.query.type === 'string' ? req.query.type : 'ALL';

  const items = dataset.alerts.filter((a) => {
    if (status !== 'ALL' && a.status !== status) return false;
    if (risk !== 'ALL' && a.riskLevel !== risk) return false;
    if (type !== 'ALL' && a.alertType !== type) return false;
    if (
      search &&
      !a.id.toLowerCase().includes(search) &&
      !a.accountId.toLowerCase().includes(search) &&
      !a.transactionId.toLowerCase().includes(search) &&
      !a.summary.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });

  res.json({ items, total: dataset.alerts.length });
});

app.patch('/api/alerts/:id', requireAuth, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  const alert = dataset.alerts.find((a) => a.id === req.params.id);
  if (!alert) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }

  const now = new Date().toISOString();
  if (typeof req.body?.status === 'string') {
    const status = req.body.status as AlertStatus;
    if (!VALID_ALERT_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid alert status' });
      return;
    }
    const prev = alert.status;
    alert.status = status;
    alert.history.unshift({
      timestamp: now,
      actor: user.name,
      action: `Status changed from ${prev} to ${status}`,
    });
    auditLog.unshift({
      timestamp: now,
      actor: user.name,
      action: `Alert status updated to "${status}"`,
      target: alert.id,
    });
  }

  if (typeof req.body?.note === 'string' && req.body.note.trim()) {
    const text = req.body.note.trim().slice(0, 600);
    alert.notes.unshift({
      id: `AN-${Date.now()}`,
      author: user.name,
      timestamp: now,
      text,
    });
    alert.history.unshift({
      timestamp: now,
      actor: user.name,
      action: 'Analyst note added',
    });
  }

  res.json({ alert });
});

// --- REPORTS ---
app.get('/api/reports', requireAuth, (_req, res) => {
  res.json({ items: reportHistory });
});

app.post('/api/reports', requireAuth, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  const targetType = req.body?.targetType === 'transaction' ? 'transaction' : 'account';
  const targetId = String(req.body?.targetId ?? '').trim();

  if (!targetId) {
    res.status(400).json({ error: 'targetId is required' });
    return;
  }

  let combinedRiskScore = 0;
  let riskLevel: InvestigationReportRecord['riskLevel'] = 'LOW';
  let status = 'Requires Review';
  let summary = '';

  if (targetType === 'account') {
    const acc = dataset.accounts.get(targetId);
    if (!acc) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    combinedRiskScore = acc.combinedRiskScore;
    riskLevel = acc.riskLevel;
    status = acc.status;
    summary = acc.explanation[0] ?? 'Automated analytical account assessment.';
  } else {
    const tx = dataset.transactions.find((t) => t.id === targetId);
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }
    combinedRiskScore = tx.riskScore;
    riskLevel = tx.riskLevel;
    status = tx.status;
    summary = tx.explanation[0] ?? 'Automated analytical transaction assessment.';
  }

  const record: InvestigationReportRecord = {
    reportId: `RPT-2026-${String(reportHistory.length + 1).padStart(4, '0')}`,
    createdAt: new Date().toISOString(),
    createdBy: user.name,
    targetType,
    targetId,
    combinedRiskScore,
    riskLevel,
    status,
    summary,
  };
  reportHistory.unshift(record);
  auditLog.unshift({
    timestamp: record.createdAt,
    actor: user.name,
    action: `Generated PDF analytical report for ${targetType} ${targetId}`,
    target: record.reportId,
  });

  res.status(201).json({ report: record });
});

// --- PROJECT BLUE NETWORK SCENARIO ---
app.get('/api/demo/scenario', requireAuth, (_req, res) => {
  const graph = buildGraphPayload(dataset, 'blue');
  const blueTxs = dataset.transactions.filter((t) => t.isBlueNetwork).sort((a, b) => a.step - b.step);
  res.json({
    scenarioName: 'PROJECT BLUE NETWORK',
    steps: dataset.blueScenarioSteps,
    graph,
    transactions: blueTxs,
    isSimulated: true,
  });
});

app.post('/api/demo/reset', requireAuth, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  resetDemoState(user.name);
  res.json({ ok: true, riskConfig, transactions: dataset.transactions.length });
});

// --- ADMIN CONFIG & RECORDS ---
app.get('/api/admin/overview', requireAuth, (req, res) => {
  const accountsArr = [...dataset.accounts.values()];
  const underInvestigation = accountsArr.filter(
    (a) => a.status === 'Under Investigation' || a.status === 'Escalated' || a.status === 'Cleared'
  );
  res.json({
    riskConfig,
    systemStats: {
      transactions: dataset.transactions.length,
      customers: accountsArr.filter((a) => a.kind === 'customer').length,
      merchants: accountsArr.filter((a) => a.kind === 'merchant').length,
      alertsTotal: dataset.alerts.length,
      alertsOpen: dataset.alerts.filter((a) => a.status === 'Open').length,
      reportsGenerated: reportHistory.length,
      storageEngine: 'In-Memory Seeded Store (SQLite / PostgreSQL Schema Ready)',
      apiFramework: 'Express REST API (FastAPI Contract Compatible)',
    },
    investigationRecords: underInvestigation.slice(0, 30).map((a) => ({
      id: a.id,
      kind: a.kind,
      roleTag: a.roleTag,
      combinedRiskScore: a.combinedRiskScore,
      riskLevel: a.riskLevel,
      status: a.status,
      lastUpdated: a.lastUpdated ?? null,
    })),
    auditLog: auditLog.slice(0, 30),
    experiments: NOTEBOOK_EXPERIMENTS,
  });
});

app.put('/api/admin/config', requireAdmin, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  const mlW = Number(req.body?.mlWeight);
  const gW = Number(req.body?.graphWeight);
  const mW = Number(req.body?.merchantWeight);
  const lowT = Number(req.body?.lowThreshold);
  const highT = Number(req.body?.highThreshold);
  const activeModel = req.body?.activeModel as ModelKey | undefined;

  if (!Number.isFinite(mlW) || !Number.isFinite(gW) || !Number.isFinite(mW) || mlW < 0 || gW < 0 || mW < 0) {
    res.status(400).json({ error: 'Weights must be non-negative numbers.' });
    return;
  }
  const sum = mlW + gW + mW;
  if (sum <= 0) {
    res.status(400).json({ error: 'Combined weights must be greater than zero.' });
    return;
  }
  if (!Number.isFinite(lowT) || !Number.isFinite(highT) || lowT < 5 || highT > 99 || lowT >= highT) {
    res.status(400).json({ error: 'Thresholds must satisfy 5 <= LOW < HIGH <= 99.' });
    return;
  }

  riskConfig = {
    mlWeight: Math.round((mlW / sum) * 100) / 100,
    graphWeight: Math.round((gW / sum) * 100) / 100,
    merchantWeight: Math.round((mW / sum) * 100) / 100,
    lowThreshold: Math.round(lowT),
    highThreshold: Math.round(highT),
    activeModel:
      activeModel === 'decision_tree' || activeModel === 'random_forest' || activeModel === 'logistic_regression'
        ? activeModel
        : riskConfig.activeModel,
  };

  recalculateAllRisks(dataset, riskConfig);

  auditLog.unshift({
    timestamp: new Date().toISOString(),
    actor: user.name,
    action: `Updated weights (ML ${Math.round(riskConfig.mlWeight * 100)}% / Graph ${Math.round(riskConfig.graphWeight * 100)}% / Merchant ${Math.round(riskConfig.merchantWeight * 100)}%) & thresholds (${riskConfig.lowThreshold}/${riskConfig.highThreshold})`,
    target: 'RISK_CONFIG',
  });

  res.json({ riskConfig });
});

app.post('/api/admin/model', requireAdmin, (req, res) => {
  const user = (req as Request & { user: AuthUser }).user;
  const activeModel = req.body?.activeModel as ModelKey;
  if (activeModel !== 'decision_tree' && activeModel !== 'random_forest' && activeModel !== 'logistic_regression') {
    res.status(400).json({ error: 'Invalid model key' });
    return;
  }
  riskConfig = { ...riskConfig, activeModel };
  auditLog.unshift({
    timestamp: new Date().toISOString(),
    actor: user.name,
    action: `Switched active scoring profile to "${activeModel}"`,
    target: 'MODEL_SELECT',
  });
  res.json({ riskConfig });
});

// Unknown API routes return 404 JSON
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MULEGUARD server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MULEGUARD server:', err);
  process.exit(1);
});
