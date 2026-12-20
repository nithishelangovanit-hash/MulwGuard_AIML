import type {
  AccountKind,
  AccountProfile,
  AlertItem,
  BlueScenarioStep,
  DashboardSummary,
  GraphEdgeData,
  GraphNodeData,
  InvestigationStatus,
  PredictRequest,
  PredictResponse,
  RiskConfig,
  RiskLevel,
  Transaction,
  TransactionType,
} from './types';

// Deterministic PRNG (Mulberry32) so every reset produces identical, traceable data
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function stepToIso(step: number, offsetMinutes = 0): string {
  // Anchor steps 1..132 across a realistic 5.5-day synthetic window
  const baseMs = Date.UTC(2026, 2, 10, 0, 0, 0);
  const ms = baseMs + (step - 1) * 3600 * 1000 + offsetMinutes * 60 * 1000;
  return new Date(ms).toISOString();
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  mlWeight: 0.5,
  graphWeight: 0.3,
  merchantWeight: 0.2,
  lowThreshold: 40,
  highThreshold: 80,
  activeModel: 'decision_tree',
};

export function classifyRisk(score: number, cfg: RiskConfig): RiskLevel {
  if (score >= cfg.highThreshold) return 'HIGH';
  if (score > cfg.lowThreshold) return 'MEDIUM';
  return 'LOW';
}

/**
 * Clearly labelled deterministic heuristic simulation scorer based on PaySim
 * findings from the supplied notebooks (origin drain pattern, transaction type
 * priors, amount magnitude, destination zero-balance anomalies).
 */
export function simulateMlScore(input: PredictRequest, activeModel: RiskConfig['activeModel'] = 'decision_tree'): PredictResponse {
  const txId = input.transaction_id || `SIM-${Math.floor(Math.random() * 900000 + 100000)}`;
  const amount = Math.max(0, Number(input.amount) || 0);
  const oldOrg = Math.max(0, Number(input.oldbalanceOrg) || 0);
  const newOrg = Math.max(0, Number(input.newbalanceOrig) || 0);
  const oldDest = Math.max(0, Number(input.oldbalanceDest) || 0);
  const newDest = Math.max(0, Number(input.newbalanceDest) || 0);

  const isTransfer = input.type_TRANSFER > 0;
  const isCashOut = input.type_CASH_OUT > 0;
  const isPayment = input.type_PAYMENT > 0;
  const isCashIn = input.type_CASH_IN > 0;
  const isDebit = input.type_DEBIT > 0;

  let logit = -3.4;
  const explanations: string[] = [];
  const contributingFeatures: { feature: string; value: number; impact: number }[] = [];

  // Type risk priors grounded in Notebook 2 (fraud observed exclusively in TRANSFER & CASH_OUT)
  if (isTransfer) {
    logit += 2.15;
    contributingFeatures.push({ feature: 'type_TRANSFER', value: 1, impact: 0.28 });
    explanations.push('TRANSFER transaction type carries elevated fraud prevalence in benchmark data (0.77%)');
  } else if (isCashOut) {
    logit += 1.65;
    contributingFeatures.push({ feature: 'type_CASH_OUT', value: 1, impact: 0.21 });
    explanations.push('CASH_OUT channel is frequently associated with rapid fund liquidation');
  } else if (isPayment) {
    logit -= 1.8;
    contributingFeatures.push({ feature: 'type_PAYMENT', value: 1, impact: -0.22 });
  } else if (isCashIn) {
    logit -= 1.5;
    contributingFeatures.push({ feature: 'type_CASH_IN', value: 1, impact: -0.18 });
  } else if (isDebit) {
    logit -= 1.1;
    contributingFeatures.push({ feature: 'type_DEBIT', value: 1, impact: -0.12 });
  }

  // Origin balance drain pattern (98.41% of fraud in Notebook 2)
  const deltaOrg = oldOrg - newOrg;
  const exactDrain = amount > 0 && Math.abs(deltaOrg - amount) <= Math.max(1, amount * 0.015);
  const fullDrain = oldOrg > 0 && newOrg <= 1 && (isTransfer || isCashOut);

  if (exactDrain && fullDrain && (isTransfer || isCashOut)) {
    logit += 2.7;
    contributingFeatures.push({ feature: 'origin_full_drain', value: round2(deltaOrg), impact: 0.34 });
    explanations.push('Sender balance completely drained in exact match with transaction amount');
  } else if (exactDrain && (isTransfer || isCashOut)) {
    logit += 1.3;
    contributingFeatures.push({ feature: 'origin_exact_delta', value: round2(deltaOrg), impact: 0.16 });
    explanations.push('Sender balance reduction closely matches transaction amount');
  }

  // Amount signal
  if (amount >= 250000) {
    logit += 1.75;
    contributingFeatures.push({ feature: 'amount', value: round2(amount), impact: 0.24 });
    explanations.push('High-value transaction significantly exceeds typical median activity');
  } else if (amount >= 75000) {
    logit += 0.9;
    contributingFeatures.push({ feature: 'amount', value: round2(amount), impact: 0.11 });
    explanations.push('Elevated transaction amount relative to routine account transfers');
  } else if (amount >= 8500 && amount <= 10000) {
    logit += 0.85;
    contributingFeatures.push({ feature: 'amount_threshold_band', value: round2(amount), impact: 0.12 });
    explanations.push('Amount clusters just below common 10,000 reporting threshold (review for structuring)');
  } else {
    contributingFeatures.push({ feature: 'amount', value: round2(amount), impact: -0.04 });
  }

  // Destination balance anomaly (receiving into dormant/empty account without expected increment)
  if ((isTransfer || isCashOut) && oldDest === 0 && newDest === 0 && amount >= 20000) {
    logit += 1.55;
    contributingFeatures.push({ feature: 'dest_balance_unchanged', value: 0, impact: 0.2 });
    explanations.push('Destination balance remained zero despite substantial incoming transfer/cash-out');
  } else if (oldDest === 0 && amount >= 50000 && (isTransfer || isCashOut)) {
    logit += 0.8;
    contributingFeatures.push({ feature: 'oldbalanceDest', value: 0, impact: 0.1 });
    explanations.push('Receiving account had zero prior balance before high-value movement');
  }

  // Small model personality adjustment to reflect notebook precision/recall trade-offs
  if (activeModel === 'logistic_regression') {
    logit += 0.35; // higher recall / more sensitive
  } else if (activeModel === 'random_forest') {
    logit -= 0.15; // more conservative / higher precision
  }

  const rawProb = 1 / (1 + Math.exp(-logit));
  const fraudProbability = round2(clamp(rawProb, 0.01, 0.99));
  const riskScore = Math.round(fraudProbability * 100);
  const riskLevel: RiskLevel = riskScore >= 80 ? 'HIGH' : riskScore > 40 ? 'MEDIUM' : 'LOW';
  const prediction: 'NORMAL' | 'SUSPICIOUS' = riskLevel === 'HIGH' || fraudProbability >= 0.55 ? 'SUSPICIOUS' : 'NORMAL';

  if (explanations.length === 0) {
    explanations.push('Transaction balances and channel align with typical low-risk behaviour');
  }

  const modelLabels: Record<RiskConfig['activeModel'], string> = {
    decision_tree: 'Decision Tree (Pre-Txn Simulation Profile)',
    random_forest: 'Random Forest (High-Precision Simulation Profile)',
    logistic_regression: 'Logistic Regression (High-Recall Simulation Profile)',
  };

  return {
    transaction_id: txId,
    fraud_probability: fraudProbability,
    risk_score: riskScore,
    risk_level: riskLevel,
    prediction,
    model_used: modelLabels[activeModel],
    scoring_mode: 'simulated_heuristic_demo',
    explanation: explanations,
    contributing_features: contributingFeatures.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)),
  };
}

export interface GeneratedDataset {
  transactions: Transaction[];
  accounts: Map<string, AccountProfile>;
  alerts: AlertItem[];
  blueScenarioSteps: BlueScenarioStep[];
}

export const BLUE_IDS = {
  collection: 'C-BLUE-COL-01',
  receiver: 'C-BLUE-RCV-01',
  merchants: ['M-BLUE-01', 'M-BLUE-02'],
  customers: [
    'C-BLUE-01',
    'C-BLUE-02',
    'C-BLUE-03',
    'C-BLUE-04',
    'C-BLUE-05',
    'C-BLUE-06',
    'C-BLUE-07',
    'C-BLUE-08',
  ],
};

function makeEmptyTypeCounts(): Record<TransactionType, number> {
  return {
    CASH_IN: 0,
    CASH_OUT: 0,
    DEBIT: 0,
    PAYMENT: 0,
    TRANSFER: 0,
  };
}

export function generateMuleguardDataset(config: RiskConfig = DEFAULT_RISK_CONFIG): GeneratedDataset {
  const rng = createRng(20260319);

  // 500 customer accounts (490 standard/ring + 10 Project Blue customer accounts = 500 total)
  const regularCustomers: string[] = [];
  for (let i = 1; i <= 490; i++) {
    regularCustomers.push(`C${String(100000 + i * 197)}`);
  }

  // 30 merchant accounts (28 regular + 2 Project Blue merchants = 30 total)
  const regularMerchants: string[] = [];
  for (let i = 1; i <= 28; i++) {
    regularMerchants.push(`M${String(200000 + i * 313)}`);
  }

  // Background suspicious rings (for realistic smurfing & mule discovery beyond Project Blue)
  const ringHubs = [regularCustomers[0], regularCustomers[1], regularCustomers[2]]; // 3 hubs
  const ringReceivers = [regularCustomers[3], regularCustomers[4], regularCustomers[5]];
  const anomalousMerchants = [regularMerchants[0], regularMerchants[1]];

  const allTransactions: Transaction[] = [];
  let txCounter = 1;

  const balances = new Map<string, number>();
  for (const c of [...regularCustomers, ...BLUE_IDS.customers, BLUE_IDS.collection, BLUE_IDS.receiver]) {
    balances.set(c, round2(15000 + rng() * 280000));
  }
  for (const m of [...regularMerchants, ...BLUE_IDS.merchants]) {
    balances.set(m, round2(5000 + rng() * 140000));
  }

  const pushTx = (opts: {
    step: number;
    offsetMinutes?: number;
    type: TransactionType;
    amount: number;
    nameOrig: string;
    nameDest: string;
    forceOriginBalance?: number;
    forceNewOriginBalance?: number;
    forceDestBalance?: number;
    forceNewDestBalance?: number;
    isFraud: boolean;
    isFlaggedFraud?: boolean;
    isBlueNetwork?: boolean;
    blueStep?: number;
    extraExplanation?: string[];
  }): Transaction => {
    const id = `TXN${String(txCounter++).padStart(5, '0')}`;
    const amt = round2(opts.amount);
    const oldOrg = opts.forceOriginBalance !== undefined ? round2(opts.forceOriginBalance) : round2(balances.get(opts.nameOrig) ?? amt + 2000);
    const newOrg =
      opts.forceNewOriginBalance !== undefined
        ? round2(opts.forceNewOriginBalance)
        : opts.type === 'CASH_IN'
          ? round2(oldOrg + amt)
          : round2(Math.max(0, oldOrg - amt));
    const oldDest = opts.forceDestBalance !== undefined ? round2(opts.forceDestBalance) : round2(balances.get(opts.nameDest) ?? 0);
    const newDest =
      opts.forceNewDestBalance !== undefined
        ? round2(opts.forceNewDestBalance)
        : opts.type === 'CASH_OUT'
          ? oldDest
          : round2(oldDest + amt);

    balances.set(opts.nameOrig, newOrg);
    if (opts.type !== 'CASH_OUT') {
      balances.set(opts.nameDest, newDest);
    }

    const mlResult = simulateMlScore(
      {
        transaction_id: id,
        amount: amt,
        oldbalanceOrg: oldOrg,
        newbalanceOrig: newOrg,
        oldbalanceDest: oldDest,
        newbalanceDest: newDest,
        type_CASH_IN: opts.type === 'CASH_IN' ? 1 : 0,
        type_CASH_OUT: opts.type === 'CASH_OUT' ? 1 : 0,
        type_DEBIT: opts.type === 'DEBIT' ? 1 : 0,
        type_PAYMENT: opts.type === 'PAYMENT' ? 1 : 0,
        type_TRANSFER: opts.type === 'TRANSFER' ? 1 : 0,
      },
      config.activeModel
    );

    const explanation = [...mlResult.explanation];
    if (opts.extraExplanation) {
      for (const line of opts.extraExplanation) {
        if (!explanation.includes(line)) explanation.push(line);
      }
    }

    const tx: Transaction = {
      id,
      step: opts.step,
      timestamp: stepToIso(opts.step, opts.offsetMinutes ?? Math.floor(rng() * 58)),
      type: opts.type,
      amount: amt,
      nameOrig: opts.nameOrig,
      oldbalanceOrg: oldOrg,
      newbalanceOrig: newOrg,
      nameDest: opts.nameDest,
      oldbalanceDest: oldDest,
      newbalanceDest: newDest,
      isFraud: opts.isFraud,
      isFlaggedFraud: Boolean(opts.isFlaggedFraud),
      mlProbability: mlResult.fraud_probability,
      riskScore: mlResult.risk_score,
      riskLevel: classifyRisk(mlResult.risk_score, config),
      prediction: mlResult.prediction,
      status: mlResult.risk_score >= config.highThreshold ? 'Requires Review' : 'None',
      explanation,
      contributingFeatures: mlResult.contributing_features.map((f) => ({
        feature: f.feature,
        value: typeof f.value === 'number' ? f.value.toLocaleString('en-US') : String(f.value),
        impact: f.impact,
      })),
      isBlueNetwork: opts.isBlueNetwork,
      blueStep: opts.blueStep,
    } as Transaction;

    allTransactions.push(tx);
    return tx;
  };

  // --- 1. PROJECT BLUE NETWORK (20 curated, story-driven transactions across steps 108..128) ---
  // Step 2-3: 8 connected customers deposit structured amounts into C-BLUE-COL-01
  const blueDepositAmounts = [9450, 9820, 9180, 9640, 8950, 9760, 9320, 9580]; // total = 75,700
  const blueDepositTxIds: string[] = [];
  for (let i = 0; i < BLUE_IDS.customers.length; i++) {
    const cust = BLUE_IDS.customers[i];
    const amt = blueDepositAmounts[i];
    const step = i < 4 ? 112 : 113;
    const tx = pushTx({
      step,
      offsetMinutes: i * 6 + 3,
      type: 'TRANSFER',
      amount: amt,
      nameOrig: cust,
      nameDest: BLUE_IDS.collection,
      forceOriginBalance: amt + round2(180 + rng() * 1400),
      isFraud: true,
      isBlueNetwork: true,
      blueStep: i < 4 ? 2 : 3,
      extraExplanation: [
        'Part of coordinated fan-in collection pattern below 10,000 threshold (Project Blue Network)',
      ],
    });
    blueDepositTxIds.push(tx.id);
  }

  // Secondary round of smaller split deposits from 4 Blue customers to amplify fan-in & fragmentation
  const blueSplitAmounts = [4850, 4920, 4680, 4790]; // total = 19,240 -> cumulative ~94,940
  const blueSplitTxIds: string[] = [];
  for (let i = 0; i < 4; i++) {
    const cust = BLUE_IDS.customers[i];
    const tx = pushTx({
      step: 114,
      offsetMinutes: i * 8 + 10,
      type: 'TRANSFER',
      amount: blueSplitAmounts[i],
      nameOrig: cust,
      nameDest: BLUE_IDS.collection,
      forceOriginBalance: blueSplitAmounts[i] + 450,
      isFraud: true,
      isBlueNetwork: true,
      blueStep: 4,
      extraExplanation: [
        'Repeated fragmented transfer to the same collection account within a 2-hour window',
      ],
    });
    blueSplitTxIds.push(tx.id);
  }

  // Merchant layering payments (2 merchant accounts in Blue Network)
  const blueMerchantTxIds: string[] = [];
  const blueMerchTx1 = pushTx({
    step: 116,
    offsetMinutes: 12,
    type: 'PAYMENT',
    amount: 14800,
    nameOrig: BLUE_IDS.collection,
    nameDest: BLUE_IDS.merchants[0],
    isFraud: false,
    isBlueNetwork: true,
    blueStep: 5,
    extraExplanation: ['Unusually large payment routed from a high fan-in collection hub'],
  });
  const blueMerchTx2 = pushTx({
    step: 116,
    offsetMinutes: 28,
    type: 'PAYMENT',
    amount: 11200,
    nameOrig: BLUE_IDS.collection,
    nameDest: BLUE_IDS.merchants[1],
    isFraud: false,
    isBlueNetwork: true,
    blueStep: 5,
    extraExplanation: ['Merchant receives abrupt high-value outlier payment from suspicious hub'],
  });
  blueMerchantTxIds.push(blueMerchTx1.id, blueMerchTx2.id);

  // Add normal-ish baseline payments to Blue merchants so their anomaly CV stands out
  const blueMerchBase1 = pushTx({
    step: 108,
    offsetMinutes: 15,
    type: 'PAYMENT',
    amount: 245,
    nameOrig: BLUE_IDS.customers[0],
    nameDest: BLUE_IDS.merchants[0],
    isFraud: false,
    isBlueNetwork: true,
    blueStep: 1,
  });
  const blueMerchBase2 = pushTx({
    step: 109,
    offsetMinutes: 22,
    type: 'PAYMENT',
    amount: 310,
    nameOrig: BLUE_IDS.customers[2],
    nameDest: BLUE_IDS.merchants[1],
    isFraud: false,
    isBlueNetwork: true,
    blueStep: 1,
  });

  // Consolidation sweep from C-BLUE-COL-01 to C-BLUE-RCV-01 (exact drain pattern!)
  const blueSweepTx = pushTx({
    step: 118,
    offsetMinutes: 9,
    type: 'TRANSFER',
    amount: 268500,
    nameOrig: BLUE_IDS.collection,
    nameDest: BLUE_IDS.receiver,
    forceOriginBalance: 268500,
    forceNewOriginBalance: 0,
    forceDestBalance: 0,
    forceNewDestBalance: 0,
    isFraud: true,
    isFlaggedFraud: true,
    isBlueNetwork: true,
    blueStep: 6,
    extraExplanation: [
      'Rapid consolidation sweep draining collection account to zero balance',
      'Destination account exhibited zero prior balance before high-value receipt',
    ],
  });

  // Follow-up CASH_OUT liquidation from C-BLUE-RCV-01
  const blueCashoutTx1 = pushTx({
    step: 120,
    offsetMinutes: 4,
    type: 'CASH_OUT',
    amount: 165000,
    nameOrig: BLUE_IDS.receiver,
    nameDest: regularCustomers[20],
    forceOriginBalance: 165000,
    forceNewOriginBalance: 0,
    forceDestBalance: 0,
    forceNewDestBalance: 0,
    isFraud: true,
    isBlueNetwork: true,
    blueStep: 7,
    extraExplanation: ['Immediate CASH_OUT liquidation following consolidation transfer'],
  });
  const blueCashoutTx2 = pushTx({
    step: 121,
    offsetMinutes: 19,
    type: 'CASH_OUT',
    amount: 103500,
    nameOrig: BLUE_IDS.receiver,
    nameDest: regularCustomers[21],
    forceOriginBalance: 103500,
    forceNewOriginBalance: 0,
    forceDestBalance: 0,
    forceNewDestBalance: 0,
    isFraud: true,
    isBlueNetwork: true,
    blueStep: 7,
    extraExplanation: ['Secondary exit CASH_OUT completes rapid fund pass-through'],
  });

  // Add one legitimate-looking small return edge for realism
  const blueReturnTx = pushTx({
    step: 122,
    offsetMinutes: 11,
    type: 'TRANSFER',
    amount: 1850,
    nameOrig: BLUE_IDS.collection,
    nameDest: BLUE_IDS.customers[1],
    isFraud: false,
    isBlueNetwork: true,
    blueStep: 8,
    extraExplanation: ['Partial kickback/return flow back to originating feeder node'],
  });

  // --- 2. Additional Smurfing / Mule Rings (background clusters) ---
  for (let r = 0; r < ringHubs.length; r++) {
    const hub = ringHubs[r];
    const rcv = ringReceivers[r];
    const startStep = 24 + r * 31;
    const feeders = regularCustomers.slice(10 + r * 12, 18 + r * 12);

    // 10 structured incoming transfers
    for (let j = 0; j < 10; j++) {
      const feeder = feeders[j % feeders.length];
      const amt = round2(8600 + rng() * 1300);
      pushTx({
        step: startStep + (j >= 5 ? 1 : 0),
        type: 'TRANSFER',
        amount: amt,
        nameOrig: feeder,
        nameDest: hub,
        forceOriginBalance: amt + round2(rng() * 1500),
        isFraud: j % 2 === 0,
      });
    }

    // Consolidation sweep
    const sweepAmt = round2(180000 + rng() * 240000);
    pushTx({
      step: startStep + 3,
      type: 'TRANSFER',
      amount: sweepAmt,
      nameOrig: hub,
      nameDest: rcv,
      forceOriginBalance: sweepAmt,
      forceNewOriginBalance: 0,
      forceDestBalance: 0,
      forceNewDestBalance: 0,
      isFraud: true,
      isFlaggedFraud: sweepAmt > 200000,
    });

    // Cash out exit
    pushTx({
      step: startStep + 5,
      type: 'CASH_OUT',
      amount: sweepAmt,
      nameOrig: rcv,
      nameDest: regularCustomers[60 + r],
      forceOriginBalance: sweepAmt,
      forceNewOriginBalance: 0,
      forceDestBalance: 0,
      forceNewDestBalance: 0,
      isFraud: true,
    });
  }

  // --- 3. Anomalous merchant spikes (for Merchant Intelligence page) ---
  for (let mIdx = 0; mIdx < anomalousMerchants.length; mIdx++) {
    const merch = anomalousMerchants[mIdx];
    for (let k = 0; k < 22; k++) {
      const cust = regularCustomers[80 + mIdx * 25 + k];
      const isSpike = k >= 19;
      pushTx({
        step: 15 + Math.floor(rng() * 110),
        type: 'PAYMENT',
        amount: isSpike ? round2(18500 + rng() * 24000) : round2(120 + rng() * 480),
        nameOrig: cust,
        nameDest: merch,
        isFraud: false,
        extraExplanation: isSpike
          ? ['High-variance outlier payment relative to this merchant historical average']
          : undefined,
      });
    }
  }

  // --- 4. Isolated synthetic fraud transactions (PaySim distribution) ---
  const fraudTarget = 75;
  for (let i = 0; i < fraudTarget; i++) {
    const isTransfer = rng() < 0.49;
    const type: TransactionType = isTransfer ? 'TRANSFER' : 'CASH_OUT';
    const orig = regularCustomers[Math.floor(rng() * regularCustomers.length)];
    let dest = regularCustomers[Math.floor(rng() * regularCustomers.length)];
    if (dest === orig) dest = regularCustomers[(Math.floor(rng() * regularCustomers.length) + 1) % regularCustomers.length];
    const amt = round2(28000 + Math.pow(rng(), 1.8) * 650000);
    const step = 1 + Math.floor(rng() * 131);
    pushTx({
      step,
      type,
      amount: amt,
      nameOrig: orig,
      nameDest: dest,
      forceOriginBalance: amt,
      forceNewOriginBalance: 0,
      forceDestBalance: 0,
      forceNewDestBalance: isTransfer ? 0 : round2(rng() * 200),
      isFraud: true,
      isFlaggedFraud: isTransfer && amt > 200000 && rng() < 0.3,
    });
  }

  // --- 5. Fill up to EXACTLY 5,000 transactions with realistic PaySim type proportions ---
  // Target mix inspired by Notebook 2: CASH_OUT 35%, PAYMENT 34%, CASH_IN 22%, TRANSFER 8%, DEBIT 1%
  const remaining = 5000 - allTransactions.length;
  for (let i = 0; i < remaining; i++) {
    const roll = rng();
    let type: TransactionType;
    if (roll < 0.35) type = 'CASH_OUT';
    else if (roll < 0.69) type = 'PAYMENT';
    else if (roll < 0.91) type = 'CASH_IN';
    else if (roll < 0.99) type = 'TRANSFER';
    else type = 'DEBIT';

    const orig = regularCustomers[Math.floor(rng() * regularCustomers.length)];
    let dest: string;
    if (type === 'PAYMENT') {
      dest = regularMerchants[Math.floor(rng() * regularMerchants.length)];
    } else {
      dest = regularCustomers[Math.floor(rng() * regularCustomers.length)];
      if (dest === orig) dest = regularCustomers[(Math.floor(rng() * regularCustomers.length) + 7) % regularCustomers.length];
    }

    const amt =
      type === 'PAYMENT'
        ? round2(18 + Math.pow(rng(), 2.2) * 1450)
        : type === 'DEBIT'
          ? round2(25 + rng() * 2400)
          : type === 'CASH_IN'
            ? round2(1200 + Math.pow(rng(), 1.8) * 195000)
            : type === 'TRANSFER'
              ? round2(1500 + Math.pow(rng(), 1.9) * 280000)
              : round2(900 + Math.pow(rng(), 1.9) * 175000);

    const step = 1 + Math.floor(rng() * 132);
    pushTx({
      step,
      type,
      amount: amt,
      nameOrig: orig,
      nameDest: dest,
      isFraud: false,
    });
  }

  // Sort chronologically descending by step then id for quick browsing (still 5,000 exact)
  allTransactions.sort((a, b) => b.step - a.step || a.id.localeCompare(b.id));

  // Build accounts & compute graph, merchant, smurfing, hybrid risk scores
  const accounts = buildAccountProfiles(allTransactions, regularCustomers, regularMerchants, config);

  // Build alerts consistent with dataset
  const alerts = buildAlerts(allTransactions, accounts, config);

  // Build 10-step Project Blue Network interactive simulation script
  const blueScenarioSteps: BlueScenarioStep[] = [
    {
      stepNumber: 1,
      title: 'Baseline Activity Established',
      phase: 'Initialization',
      description:
        'Eight customer accounts (C-BLUE-01 through C-BLUE-08) and two retail merchants (M-BLUE-01, M-BLUE-02) operate with ordinary low-value payment behaviour.',
      analyticalNote: 'Baseline merchant payment average is ~277.50 with minimal variance and zero high-risk flags.',
      activeNodeIds: [...BLUE_IDS.customers.slice(0, 3), ...BLUE_IDS.merchants],
      activeEdgePairs: [
        [BLUE_IDS.customers[0], BLUE_IDS.merchants[0]],
        [BLUE_IDS.customers[2], BLUE_IDS.merchants[1]],
      ],
      transactionIds: [blueMerchBase1.id, blueMerchBase2.id],
      collectionRiskScore: 12,
      receiverRiskScore: 8,
      alertsTriggered: [],
    },
    {
      stepNumber: 2,
      title: 'First Wave of Structured Deposits',
      phase: 'Smurfing Ingress',
      description:
        'Four separate customer accounts send transfers clustered between 9,180 and 9,820 into collection account C-BLUE-COL-01 within a single hour.',
      analyticalNote: 'Amounts fall just below a common 10,000 monitoring band — consistent with potential structuring.',
      activeNodeIds: [...BLUE_IDS.customers.slice(0, 4), BLUE_IDS.collection],
      activeEdgePairs: BLUE_IDS.customers.slice(0, 4).map((c) => [c, BLUE_IDS.collection]),
      transactionIds: blueDepositTxIds.slice(0, 4),
      collectionRiskScore: 44,
      receiverRiskScore: 8,
      alertsTriggered: ['Fan-In Threshold Watch (4 unique senders / step)'],
    },
    {
      stepNumber: 3,
      title: 'Second Wave Escalates Fan-In',
      phase: 'Smurfing Ingress',
      description:
        'Four additional accounts (C-BLUE-05 through C-BLUE-08) deposit 8,950–9,760 into C-BLUE-COL-01, bringing unique incoming senders to 8 in two consecutive hours.',
      analyticalNote: 'Benchmark PaySim 99th percentile fan-in is 4 unique senders per step; 8+ triggers immediate review.',
      activeNodeIds: [...BLUE_IDS.customers, BLUE_IDS.collection],
      activeEdgePairs: BLUE_IDS.customers.map((c) => [c, BLUE_IDS.collection]),
      transactionIds: blueDepositTxIds.slice(4, 8),
      collectionRiskScore: 63,
      receiverRiskScore: 10,
      alertsTriggered: ['Potential Smurfing Cluster Detected'],
    },
    {
      stepNumber: 4,
      title: 'Repeated Split Transfers Detected',
      phase: 'Fragmentation',
      description:
        'Four originating accounts initiate follow-up transfers between 4,680 and 4,920 back into the same collection hub within 40 minutes.',
      analyticalNote: 'Repeated fragmentation from the same counterparties raises velocity and graph centrality scores.',
      activeNodeIds: [...BLUE_IDS.customers.slice(0, 4), BLUE_IDS.collection],
      activeEdgePairs: BLUE_IDS.customers.slice(0, 4).map((c) => [c, BLUE_IDS.collection]),
      transactionIds: blueSplitTxIds,
      collectionRiskScore: 74,
      receiverRiskScore: 14,
      alertsTriggered: ['Repeated Counterparty Fragmentation'],
    },
    {
      stepNumber: 5,
      title: 'Unusual Merchant Routing',
      phase: 'Layering',
      description:
        'C-BLUE-COL-01 routes two outlier payments (14,800 and 11,200) to merchants M-BLUE-01 and M-BLUE-02 — nearly 40–60x their historical average ticket size.',
      analyticalNote: 'Merchant behavioural scoring flags abrupt coefficient-of-variation spikes for review.',
      activeNodeIds: [BLUE_IDS.collection, ...BLUE_IDS.merchants],
      activeEdgePairs: [
        [BLUE_IDS.collection, BLUE_IDS.merchants[0]],
        [BLUE_IDS.collection, BLUE_IDS.merchants[1]],
      ],
      transactionIds: blueMerchantTxIds,
      collectionRiskScore: 81,
      receiverRiskScore: 18,
      alertsTriggered: ['Suspicious Merchant Activity (M-BLUE-01, M-BLUE-02)'],
    },
    {
      stepNumber: 6,
      title: 'Consolidation Sweep Executed',
      phase: 'Aggregation & Transfer',
      description:
        'C-BLUE-COL-01 transfers 268,500 to receiving account C-BLUE-RCV-01, fully draining the origin balance to zero while destination balance remains zero in the ledger snapshot.',
      analyticalNote: 'Exact origin balance drain matches 98.41% of fraud records in the supplied PaySim benchmark.',
      activeNodeIds: [BLUE_IDS.collection, BLUE_IDS.receiver],
      activeEdgePairs: [[BLUE_IDS.collection, BLUE_IDS.receiver]],
      transactionIds: [blueSweepTx.id],
      collectionRiskScore: 93,
      receiverRiskScore: 72,
      alertsTriggered: ['High-Risk Transaction: 268,500 Consolidation Sweep'],
    },
    {
      stepNumber: 7,
      title: 'Rapid Cash-Out Liquidation',
      phase: 'Exit Stage',
      description:
        'C-BLUE-RCV-01 rapidly executes two CASH_OUT transactions totaling 268,500 (165,000 + 103,500), yielding a 100% pass-through ratio within 3 hours of receipt.',
      analyticalNote: 'Near-instant collection → transfer → cash-out pattern is the primary hallmark of potential mule activity.',
      activeNodeIds: [BLUE_IDS.collection, BLUE_IDS.receiver],
      activeEdgePairs: [[BLUE_IDS.collection, BLUE_IDS.receiver]],
      transactionIds: [blueCashoutTx1.id, blueCashoutTx2.id],
      collectionRiskScore: 95,
      receiverRiskScore: 91,
      alertsTriggered: ['Potential Mule Account: Rapid Pass-Through (C-BLUE-RCV-01)'],
    },
    {
      stepNumber: 8,
      title: 'Kickback Return Flow Observed',
      phase: 'Network Feedback',
      description:
        'A smaller 1,850 transfer returns from C-BLUE-COL-01 back to C-BLUE-02, creating a bi-directional link that strengthens cluster cohesion.',
      analyticalNote: 'Graph analytics highlights bidirectional cycles connecting feeder nodes and collection hubs.',
      activeNodeIds: [BLUE_IDS.collection, BLUE_IDS.customers[1]],
      activeEdgePairs: [[BLUE_IDS.collection, BLUE_IDS.customers[1]]],
      transactionIds: [blueReturnTx.id],
      collectionRiskScore: 96,
      receiverRiskScore: 91,
      alertsTriggered: ['Bi-Directional Cycle Flagged'],
    },
    {
      stepNumber: 9,
      title: 'Hybrid Risk Scoring Complete',
      phase: 'Assessment',
      description:
        'MULEGUARD combines simulated ML scoring (50%), graph network indicators (30%), and merchant anomaly signals (20%) to rank C-BLUE-COL-01 and C-BLUE-RCV-01 in the HIGH risk band.',
      analyticalNote: 'Scores represent automated decision-support indicators — never a finding of criminal guilt.',
      activeNodeIds: [...BLUE_IDS.customers, BLUE_IDS.collection, ...BLUE_IDS.merchants, BLUE_IDS.receiver],
      activeEdgePairs: [
        ...BLUE_IDS.customers.map((c) => [c, BLUE_IDS.collection] as [string, string]),
        [BLUE_IDS.collection, BLUE_IDS.merchants[0]],
        [BLUE_IDS.collection, BLUE_IDS.merchants[1]],
        [BLUE_IDS.collection, BLUE_IDS.receiver],
      ],
      transactionIds: [blueSweepTx.id, blueCashoutTx1.id, blueCashoutTx2.id],
      collectionRiskScore: accounts.get(BLUE_IDS.collection)?.combinedRiskScore ?? 94,
      receiverRiskScore: accounts.get(BLUE_IDS.receiver)?.combinedRiskScore ?? 89,
      alertsTriggered: ['Hybrid Score Exceeds HIGH Threshold (≥ 80)'],
    },
    {
      stepNumber: 10,
      title: 'Investigation Case Ready for Review',
      phase: 'Action & Reporting',
      description:
        'Alerts are queued for analyst triage. Analysts can mark C-BLUE-COL-01 as Under Investigation, explore its graph neighbourhood, or generate a PDF analytical report with mandatory disclaimers.',
      analyticalNote: 'Simulated scenario complete. All Project Blue records are integrated into live dashboard pages.',
      activeNodeIds: [...BLUE_IDS.customers, BLUE_IDS.collection, ...BLUE_IDS.merchants, BLUE_IDS.receiver],
      activeEdgePairs: [
        ...BLUE_IDS.customers.map((c) => [c, BLUE_IDS.collection] as [string, string]),
        [BLUE_IDS.collection, BLUE_IDS.merchants[0]],
        [BLUE_IDS.collection, BLUE_IDS.merchants[1]],
        [BLUE_IDS.collection, BLUE_IDS.receiver],
      ],
      transactionIds: [blueSweepTx.id],
      collectionRiskScore: accounts.get(BLUE_IDS.collection)?.combinedRiskScore ?? 94,
      receiverRiskScore: accounts.get(BLUE_IDS.receiver)?.combinedRiskScore ?? 89,
      alertsTriggered: ['Case Packet Generated for Analyst Review'],
    },
  ];

  return { transactions: allTransactions, accounts, alerts, blueScenarioSteps };
}

export function buildAccountProfiles(
  transactions: Transaction[],
  regularCustomers: string[],
  regularMerchants: string[],
  config: RiskConfig
): Map<string, AccountProfile> {
  const accounts = new Map<string, AccountProfile>();

  const ensureAccount = (id: string, kind: AccountKind): AccountProfile => {
    const existing = accounts.get(id);
    if (existing) return existing;

    const isBlue =
      id === BLUE_IDS.collection ||
      id === BLUE_IDS.receiver ||
      BLUE_IDS.customers.includes(id) ||
      BLUE_IDS.merchants.includes(id);

    let blueRole: AccountProfile['blueRole'] | undefined;
    if (id === BLUE_IDS.collection) blueRole = 'collection';
    else if (id === BLUE_IDS.receiver) blueRole = 'receiver';
    else if (BLUE_IDS.customers.includes(id)) blueRole = 'connected_customer';
    else if (BLUE_IDS.merchants.includes(id)) blueRole = 'merchant';

    const profile: AccountProfile = {
      id,
      kind,
      label:
        id === BLUE_IDS.collection
          ? 'Blue Collection Hub'
          : id === BLUE_IDS.receiver
            ? 'Blue Receiving Account'
            : id.startsWith('M-BLUE-')
              ? `Blue Merchant ${id.slice(-2)}`
              : id.startsWith('C-BLUE-')
                ? `Blue Feeder ${id.slice(-2)}`
                : kind === 'merchant'
                  ? `Merchant ${id}`
                  : `Customer ${id}`,
      roleTag: kind === 'merchant' ? 'Standard Merchant' : 'Standard Customer',
      clusterId: isBlue ? 'PROJECT-BLUE' : undefined,
      isBlueNetwork: isBlue,
      blueRole,
      incomingCount: 0,
      outgoingCount: 0,
      totalIncoming: 0,
      totalOutgoing: 0,
      avgIncoming: 0,
      avgOutgoing: 0,
      uniqueSenders: 0,
      uniqueReceivers: 0,
      uniqueCounterparties: 0,
      maxStepFanIn: 0,
      inOutRatio: 0,
      passThroughRatio: 0,
      amountStdDev: 0,
      amountCV: 0,
      typeCounts: makeEmptyTypeCounts(),
      firstStep: 999,
      lastStep: 0,
      mlScore: 0,
      graphScore: 0,
      merchantScore: 0,
      combinedRiskScore: 0,
      riskLevel: 'LOW',
      smurfingScore: 0,
      smurfingSignals: [],
      merchantSignals: [],
      graphIndicators: [],
      explanation: [],
      status: 'None',
      notes: [],
    };
    accounts.set(id, profile);
    return profile;
  };

  for (const c of [...regularCustomers, ...BLUE_IDS.customers, BLUE_IDS.collection, BLUE_IDS.receiver]) {
    ensureAccount(c, 'customer');
  }
  for (const m of [...regularMerchants, ...BLUE_IDS.merchants]) {
    ensureAccount(m, 'merchant');
  }

  // Aggregation maps
  const sendersMap = new Map<string, Set<string>>();
  const receiversMap = new Map<string, Set<string>>();
  const stepSendersMap = new Map<string, Map<number, Set<string>>>();
  const inAmountsMap = new Map<string, number[]>();
  const mlScoresMap = new Map<string, number[]>();
  const smallInCountMap = new Map<string, number>();
  const largeOutCountMap = new Map<string, number>();

  for (const tx of transactions) {
    const origKind: AccountKind = tx.nameOrig.startsWith('M') ? 'merchant' : 'customer';
    const destKind: AccountKind = tx.nameDest.startsWith('M') ? 'merchant' : 'customer';
    const orig = ensureAccount(tx.nameOrig, origKind);
    const dest = ensureAccount(tx.nameDest, destKind);

    orig.outgoingCount += 1;
    orig.totalOutgoing = round2(orig.totalOutgoing + tx.amount);
    orig.typeCounts[tx.type] += 1;
    orig.firstStep = Math.min(orig.firstStep, tx.step);
    orig.lastStep = Math.max(orig.lastStep, tx.step);

    dest.incomingCount += 1;
    dest.totalIncoming = round2(dest.totalIncoming + tx.amount);
    dest.typeCounts[tx.type] += 1;
    dest.firstStep = Math.min(dest.firstStep, tx.step);
    dest.lastStep = Math.max(dest.lastStep, tx.step);

    if (!receiversMap.has(orig.id)) receiversMap.set(orig.id, new Set());
    receiversMap.get(orig.id)!.add(dest.id);

    if (!sendersMap.has(dest.id)) sendersMap.set(dest.id, new Set());
    sendersMap.get(dest.id)!.add(orig.id);

    if (!stepSendersMap.has(dest.id)) stepSendersMap.set(dest.id, new Map());
    const destSteps = stepSendersMap.get(dest.id)!;
    if (!destSteps.has(tx.step)) destSteps.set(tx.step, new Set());
    destSteps.get(tx.step)!.add(orig.id);

    if (!inAmountsMap.has(dest.id)) inAmountsMap.set(dest.id, []);
    inAmountsMap.get(dest.id)!.push(tx.amount);

    if (!mlScoresMap.has(orig.id)) mlScoresMap.set(orig.id, []);
    mlScoresMap.get(orig.id)!.push(tx.riskScore);
    if (!mlScoresMap.has(dest.id)) mlScoresMap.set(dest.id, []);
    mlScoresMap.get(dest.id)!.push(Math.round(tx.riskScore * (destKind === 'merchant' ? 0.55 : 0.85)));

    if (tx.amount >= 3000 && tx.amount <= 10500 && tx.type === 'TRANSFER') {
      smallInCountMap.set(dest.id, (smallInCountMap.get(dest.id) ?? 0) + 1);
    }
    if (tx.amount >= 45000 && (tx.type === 'TRANSFER' || tx.type === 'CASH_OUT')) {
      largeOutCountMap.set(orig.id, (largeOutCountMap.get(orig.id) ?? 0) + 1);
    }
  }

  for (const acc of accounts.values()) {
    if (acc.firstStep === 999) acc.firstStep = 1;
    const sSet = sendersMap.get(acc.id) ?? new Set();
    const rSet = receiversMap.get(acc.id) ?? new Set();
    const cpSet = new Set([...sSet, ...rSet]);

    acc.uniqueSenders = sSet.size;
    acc.uniqueReceivers = rSet.size;
    acc.uniqueCounterparties = cpSet.size;

    acc.avgIncoming = acc.incomingCount > 0 ? round2(acc.totalIncoming / acc.incomingCount) : 0;
    acc.avgOutgoing = acc.outgoingCount > 0 ? round2(acc.totalOutgoing / acc.outgoingCount) : 0;
    acc.inOutRatio = acc.totalOutgoing > 0 ? round2(acc.totalIncoming / acc.totalOutgoing) : acc.totalIncoming > 0 ? 99 : 0;
    acc.passThroughRatio =
      acc.totalIncoming > 0 ? round2(Math.min(2.0, acc.totalOutgoing / acc.totalIncoming)) : 0;

    // Max unique senders per single step
    let maxFanIn = 0;
    const dSteps = stepSendersMap.get(acc.id);
    if (dSteps) {
      for (const st of dSteps.values()) {
        if (st.size > maxFanIn) maxFanIn = st.size;
      }
    }
    acc.maxStepFanIn = maxFanIn;

    // Incoming amount variation (std dev & CV)
    const inAmts = inAmountsMap.get(acc.id) ?? [];
    if (inAmts.length > 1 && acc.avgIncoming > 0) {
      const variance = inAmts.reduce((sum, x) => sum + (x - acc.avgIncoming) ** 2, 0) / inAmts.length;
      acc.amountStdDev = round2(Math.sqrt(variance));
      acc.amountCV = round2(acc.amountStdDev / acc.avgIncoming);
    }

    // 1. ML Score (peak + mean weighted)
    const mlList = mlScoresMap.get(acc.id) ?? [];
    if (mlList.length > 0) {
      const sorted = [...mlList].sort((a, b) => b - a);
      const topAvg = sorted.slice(0, Math.min(3, sorted.length)).reduce((s, n) => s + n, 0) / Math.min(3, sorted.length);
      acc.mlScore = Math.round(clamp(topAvg, 5, 99));
    } else {
      acc.mlScore = 6;
    }

    // 2. Graph Score (fan-in, counterparties, pass-through, repeated links)
    let gScore = 10;
    const gIndicators: string[] = [];
    if (acc.maxStepFanIn >= 4) {
      gScore += 32;
      gIndicators.push(`Step fan-in reached ${acc.maxStepFanIn} unique senders (99th pct benchmark is 4)`);
    }
    if (acc.uniqueSenders >= 6 && acc.kind === 'customer') {
      gScore += 22;
      gIndicators.push(`High customer fan-in across ${acc.uniqueSenders} unique senders`);
    }
    if (acc.kind === 'customer' && acc.totalIncoming >= 30000 && acc.passThroughRatio >= 0.75) {
      gScore += 28;
      gIndicators.push(`Rapid pass-through ratio of ${(acc.passThroughRatio * 100).toFixed(0)}%`);
    }
    if (acc.isBlueNetwork && (acc.blueRole === 'collection' || acc.blueRole === 'receiver')) {
      gScore = Math.max(gScore, acc.blueRole === 'collection' ? 96 : 86);
      gIndicators.push('Central bridge node within Project Blue Network cluster');
    }
    acc.graphScore = Math.round(clamp(gScore, 5, 99));
    acc.graphIndicators = gIndicators;

    // 3. Smurfing Score
    const smallIns = smallInCountMap.get(acc.id) ?? 0;
    const largeOuts = largeOutCountMap.get(acc.id) ?? 0;
    let sScore = 0;
    const sSignals: string[] = [];
    if (acc.kind === 'customer') {
      if (smallIns >= 4) {
        sScore += 38;
        sSignals.push(`${smallIns} structured incoming deposits clustered near 3,000–10,500`);
      }
      if (acc.uniqueSenders >= 5) {
        sScore += 26;
        sSignals.push(`Funds collected from ${acc.uniqueSenders} unique originating accounts`);
      }
      if (largeOuts >= 1 && smallIns >= 2) {
        sScore += 28;
        sSignals.push(`Collection followed by ${largeOuts} large outbound consolidation/exit transfer(s)`);
      }
      if (acc.incomingCount > acc.uniqueSenders + 2 && smallIns >= 3) {
        sScore += 10;
        sSignals.push('Repeated fragmented transfers from overlapping counterparties');
      }
      if (acc.isBlueNetwork && acc.blueRole === 'collection') {
        sScore = Math.max(sScore, 95);
      }
    }
    acc.smurfingScore = Math.round(clamp(sScore, 0, 99));
    acc.smurfingSignals = sSignals;

    // 4. Merchant Behavioral Score
    let mScore = 8;
    const mSignals: string[] = [];
    if (acc.kind === 'merchant') {
      if (acc.amountCV >= 1.5 && acc.incomingCount >= 3) {
        mScore += 42;
        mSignals.push(`High payment amount variance (CV = ${acc.amountCV.toFixed(2)})`);
      }
      const maxIn = inAmts.length > 0 ? Math.max(...inAmts) : 0;
      if (maxIn >= 10000 && acc.avgIncoming > 0 && maxIn / acc.avgIncoming >= 2.2) {
        mScore += 34;
        mSignals.push(`Outlier incoming payment of ${maxIn.toLocaleString('en-US')} exceeds typical ticket size`);
      }
      if (acc.isBlueNetwork && acc.blueRole === 'merchant') {
        mScore = Math.max(mScore, 82);
        mSignals.push('Received high-value transfer originating from suspicious collection hub C-BLUE-COL-01');
      }
    } else if (acc.isBlueNetwork && (acc.blueRole === 'collection' || acc.blueRole === 'receiver')) {
      mScore = acc.blueRole === 'collection' ? 84 : 58;
      mSignals.push('Transacts directly with anomalous merchant accounts M-BLUE-01 / M-BLUE-02');
    } else if (acc.typeCounts.PAYMENT > 0 && acc.totalOutgoing > 50000) {
      mScore = 24;
    }
    acc.merchantScore = Math.round(clamp(mScore, 5, 99));
    acc.merchantSignals = mSignals;

    // Combine with configurable weights
    recalculateAccountRisk(acc, config);

    // Build readable explanations
    const exp: string[] = [...gIndicators, ...sSignals, ...mSignals];
    if (acc.mlScore >= 75) {
      exp.unshift(`Peak simulated ML transaction risk reached ${acc.mlScore}/100`);
    }
    if (exp.length === 0) {
      exp.push('Activity volume, counterparty diversity, and balance trends remain within typical baseline limits.');
    }
    acc.explanation = exp.slice(0, 6);
  }

  return accounts;
}

export function recalculateAccountRisk(acc: AccountProfile, config: RiskConfig): void {
  const totalW = config.mlWeight + config.graphWeight + config.merchantWeight || 1;
  const wMl = config.mlWeight / totalW;
  const wGraph = config.graphWeight / totalW;
  const wMerch = config.merchantWeight / totalW;

  acc.combinedRiskScore = Math.round(
    clamp(acc.mlScore * wMl + acc.graphScore * wGraph + acc.merchantScore * wMerch, 0, 100)
  );
  acc.riskLevel = classifyRisk(acc.combinedRiskScore, config);

  if (acc.kind === 'merchant') {
    acc.roleTag =
      acc.riskLevel === 'HIGH'
        ? 'Suspicious Merchant'
        : acc.riskLevel === 'MEDIUM'
          ? 'Merchant Under Review'
          : 'Standard Merchant';
  } else if (acc.smurfingScore >= 65 && acc.passThroughRatio >= 0.7) {
    acc.roleTag = 'Potential Mule Account';
  } else if (acc.isBlueNetwork && acc.blueRole === 'collection') {
    acc.roleTag = 'Potential Mule Account';
  } else if (acc.isBlueNetwork && acc.blueRole === 'receiver') {
    acc.roleTag = 'Potential Mule Account';
  } else if (acc.riskLevel === 'HIGH') {
    acc.roleTag = 'Potential Mule Account';
  } else if (acc.riskLevel === 'MEDIUM') {
    acc.roleTag = 'Suspicious Activity';
  } else {
    acc.roleTag = 'Standard Customer';
  }

  if (acc.status === 'None' && acc.riskLevel === 'HIGH') {
    acc.status = 'Requires Review';
  }
}

export function recalculateAllRisks(dataset: GeneratedDataset, config: RiskConfig): void {
  for (const tx of dataset.transactions) {
    tx.riskLevel = classifyRisk(tx.riskScore, config);
  }
  for (const acc of dataset.accounts.values()) {
    recalculateAccountRisk(acc, config);
  }
  for (const alert of dataset.alerts) {
    const acc = dataset.accounts.get(alert.accountId);
    const tx = dataset.transactions.find((t) => t.id === alert.transactionId);
    const score = Math.max(acc?.combinedRiskScore ?? 0, tx?.riskScore ?? 0);
    alert.riskScore = score;
    alert.riskLevel = classifyRisk(score, config);
  }
}

function buildAlerts(
  transactions: Transaction[],
  accounts: Map<string, AccountProfile>,
  config: RiskConfig
): AlertItem[] {
  const alerts: AlertItem[] = [];
  let counter = 1;
  const seen = new Set<string>();

  const pushAlert = (opts: {
    accountId: string;
    transactionId: string;
    alertType: AlertItem['alertType'];
    riskScore: number;
    timestamp: string;
    step: number;
    summary: string;
    isBlueNetwork?: boolean;
  }) => {
    const key = `${opts.accountId}:${opts.alertType}`;
    if (seen.has(key)) return;
    seen.add(key);
    const level = classifyRisk(opts.riskScore, config);
    alerts.push({
      id: `ALT-${String(counter++).padStart(4, '0')}`,
      accountId: opts.accountId,
      transactionId: opts.transactionId,
      alertType: opts.alertType,
      riskLevel: level,
      riskScore: opts.riskScore,
      timestamp: opts.timestamp,
      step: opts.step,
      status: opts.isBlueNetwork ? 'Open' : level === 'HIGH' ? 'Open' : 'Under Review',
      summary: opts.summary,
      isBlueNetwork: opts.isBlueNetwork,
      notes: [],
      history: [
        {
          timestamp: opts.timestamp,
          actor: 'MULEGUARD Scoring Engine',
          action: `Alert generated (${level}, score ${opts.riskScore}/100)`,
        },
      ],
    });
  };

  // Account-level alerts (smurfing, mule, merchant)
  const sortedAccounts = [...accounts.values()].sort((a, b) => b.combinedRiskScore - a.combinedRiskScore);
  for (const acc of sortedAccounts) {
    const relTx = transactions.find((t) => t.nameDest === acc.id || t.nameOrig === acc.id);
    if (!relTx) continue;

    if (acc.smurfingScore >= 65) {
      pushAlert({
        accountId: acc.id,
        transactionId: relTx.id,
        alertType: 'Potential Smurfing',
        riskScore: Math.max(acc.combinedRiskScore, acc.smurfingScore),
        timestamp: relTx.timestamp,
        step: relTx.step,
        summary: acc.smurfingSignals[0] ?? 'Coordinated structured deposits detected across unique senders.',
        isBlueNetwork: acc.isBlueNetwork,
      });
    }
    if (acc.roleTag === 'Potential Mule Account') {
      pushAlert({
        accountId: acc.id,
        transactionId: relTx.id,
        alertType: 'Potential Mule Account',
        riskScore: acc.combinedRiskScore,
        timestamp: relTx.timestamp,
        step: relTx.step,
        summary: `Account flagged for investigation (combined risk ${acc.combinedRiskScore}/100; pass-through ${(acc.passThroughRatio * 100).toFixed(0)}%).`,
        isBlueNetwork: acc.isBlueNetwork,
      });
    }
    if (acc.kind === 'merchant' && acc.merchantScore >= 65) {
      pushAlert({
        accountId: acc.id,
        transactionId: relTx.id,
        alertType: 'Suspicious Merchant Activity',
        riskScore: Math.max(acc.combinedRiskScore, acc.merchantScore),
        timestamp: relTx.timestamp,
        step: relTx.step,
        summary: acc.merchantSignals[0] ?? 'Abnormal payment variance detected for merchant account.',
        isBlueNetwork: acc.isBlueNetwork,
      });
    }
  }

  // Top high-risk individual transactions
  const highTx = transactions.filter((t) => t.riskScore >= config.highThreshold).slice(0, 45);
  for (const tx of highTx) {
    pushAlert({
      accountId: tx.nameOrig,
      transactionId: tx.id,
      alertType: 'High-Risk Transaction',
      riskScore: tx.riskScore,
      timestamp: tx.timestamp,
      step: tx.step,
      summary: tx.explanation[0] ?? `High-risk ${tx.type} of ${tx.amount.toLocaleString('en-US')} requires review.`,
      isBlueNetwork: tx.isBlueNetwork,
    });
  }

  return alerts.sort((a, b) => b.riskScore - a.riskScore || b.step - a.step);
}

export function buildDashboardSummary(
  dataset: GeneratedDataset,
  config: RiskConfig,
  filters?: { type?: string; risk?: string; search?: string }
): DashboardSummary {
  const txList = dataset.transactions.filter((tx) => {
    if (filters?.type && filters.type !== 'ALL' && tx.type !== filters.type) return false;
    if (filters?.risk && filters.risk !== 'ALL' && tx.riskLevel !== filters.risk) return false;
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      if (!tx.id.toLowerCase().includes(q) && !tx.nameOrig.toLowerCase().includes(q) && !tx.nameDest.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const fraudTxCount = txList.filter((t) => t.isFraud).length;
  const highRiskTxCount = txList.filter((t) => t.riskLevel === 'HIGH').length;
  const detectedTruePos = txList.filter((t) => t.isFraud && (t.riskLevel === 'HIGH' || t.riskLevel === 'MEDIUM')).length;
  const detectionRate = fraudTxCount > 0 ? round2((detectedTruePos / fraudTxCount) * 100) : 0;

  const accountsArr = [...dataset.accounts.values()];
  const suspiciousAccounts = accountsArr.filter((a) => a.riskLevel === 'HIGH' || a.riskLevel === 'MEDIUM').length;
  const potentialMuleAccounts = accountsArr.filter((a) => a.roleTag === 'Potential Mule Account').length;

  // 12 chronological buckets across steps 1..132
  const buckets = Array.from({ length: 12 }, (_, idx) => {
    const start = idx * 11 + 1;
    const end = start + 10;
    return {
      bucket: `S${start}–${end}`,
      stepRange: `Steps ${start}–${end}`,
      start,
      end,
      legitimate: 0,
      suspicious: 0,
      totalVolume: 0,
    };
  });

  const typeMap: Record<TransactionType, { total: number; suspicious: number; volume: number }> = {
    CASH_OUT: { total: 0, suspicious: 0, volume: 0 },
    TRANSFER: { total: 0, suspicious: 0, volume: 0 },
    CASH_IN: { total: 0, suspicious: 0, volume: 0 },
    PAYMENT: { total: 0, suspicious: 0, volume: 0 },
    DEBIT: { total: 0, suspicious: 0, volume: 0 },
  };

  let lowCount = 0;
  let medCount = 0;
  let highCount = 0;

  for (const tx of txList) {
    const bIdx = clamp(Math.floor((tx.step - 1) / 11), 0, 11);
    const isSusp = tx.riskLevel === 'HIGH' || tx.isFraud;
    if (isSusp) buckets[bIdx].suspicious += 1;
    else buckets[bIdx].legitimate += 1;
    buckets[bIdx].totalVolume = round2(buckets[bIdx].totalVolume + tx.amount);

    typeMap[tx.type].total += 1;
    if (isSusp) typeMap[tx.type].suspicious += 1;
    typeMap[tx.type].volume = round2(typeMap[tx.type].volume + tx.amount);

    if (tx.riskLevel === 'LOW') lowCount += 1;
    else if (tx.riskLevel === 'MEDIUM') medCount += 1;
    else highCount += 1;
  }

  const recentEvents = txList
    .filter((t) => t.riskLevel === 'HIGH' || t.riskLevel === 'MEDIUM')
    .slice(0, 8)
    .map((tx) => ({
      id: `EVT-${tx.id}`,
      txId: tx.id,
      accountId: tx.nameOrig,
      type: tx.type,
      amount: tx.amount,
      riskLevel: tx.riskLevel,
      riskScore: tx.riskScore,
      timestamp: tx.timestamp,
      summary: tx.explanation[0] ?? 'Elevated anomaly score requires analyst review',
    }));

  const topHighRiskAccounts = accountsArr
    .sort((a, b) => b.combinedRiskScore - a.combinedRiskScore || b.totalIncoming - a.totalIncoming)
    .slice(0, 10)
    .map((a) => ({
      id: a.id,
      kind: a.kind,
      roleTag: a.roleTag,
      combinedRiskScore: a.combinedRiskScore,
      mlScore: a.mlScore,
      graphScore: a.graphScore,
      merchantScore: a.merchantScore,
      riskLevel: classifyRisk(a.combinedRiskScore, config),
      status: a.status,
      totalVolume: round2(a.totalIncoming + a.totalOutgoing),
    }));

  return {
    kpis: {
      totalTransactions: txList.length,
      fraudulentTransactions: fraudTxCount,
      suspiciousAccounts,
      potentialMuleAccounts,
      highRiskTransactions: highRiskTxCount,
      fraudDetectionRate: detectionRate,
    },
    activitySeries: buckets.map(({ bucket, stepRange, legitimate, suspicious, totalVolume }) => ({
      bucket,
      stepRange,
      legitimate,
      suspicious,
      totalVolume,
    })),
    fraudDistribution: [
      { name: 'Legitimate (Simulated)', value: Math.max(0, txList.length - fraudTxCount), color: '#10B981' },
      { name: 'Flagged / Suspicious', value: fraudTxCount, color: '#EF4444' },
    ],
    riskDistribution: [
      { level: 'LOW', count: lowCount, color: '#10B981' },
      { level: 'MEDIUM', count: medCount, color: '#F59E0B' },
      { level: 'HIGH', count: highCount, color: '#EF4444' },
    ],
    typeAnalysis: (Object.keys(typeMap) as TransactionType[]).map((type) => ({
      type,
      total: typeMap[type].total,
      suspicious: typeMap[type].suspicious,
      avgAmount: typeMap[type].total > 0 ? round2(typeMap[type].volume / typeMap[type].total) : 0,
      volume: typeMap[type].volume,
    })),
    recentEvents,
    topHighRiskAccounts,
  };
}

export function buildGraphPayload(
  dataset: GeneratedDataset,
  mode: 'blue' | 'suspicious' | 'all' = 'suspicious',
  focusAccount?: string
): { nodes: GraphNodeData[]; edges: GraphEdgeData[] } {
  const includedNodeIds = new Set<string>();

  if (focusAccount && dataset.accounts.has(focusAccount)) {
    includedNodeIds.add(focusAccount);
    for (const tx of dataset.transactions) {
      if (tx.nameOrig === focusAccount) includedNodeIds.add(tx.nameDest);
      if (tx.nameDest === focusAccount) includedNodeIds.add(tx.nameOrig);
      if (includedNodeIds.size >= 42) break;
    }
  } else if (mode === 'blue') {
    for (const id of [BLUE_IDS.collection, BLUE_IDS.receiver, ...BLUE_IDS.customers, ...BLUE_IDS.merchants]) {
      includedNodeIds.add(id);
    }
  } else if (mode === 'suspicious') {
    const top = [...dataset.accounts.values()]
      .filter((a) => a.isBlueNetwork || a.riskLevel === 'HIGH' || a.smurfingScore >= 60)
      .sort((a, b) => b.combinedRiskScore - a.combinedRiskScore)
      .slice(0, 28);
    for (const acc of top) includedNodeIds.add(acc.id);
    // Add direct feeders to make clusters visually meaningful
    for (const tx of dataset.transactions) {
      if (includedNodeIds.size >= 48) break;
      if (includedNodeIds.has(tx.nameDest) && tx.amount >= 3000) {
        includedNodeIds.add(tx.nameOrig);
      }
    }
  } else {
    const sample = [...dataset.accounts.values()]
      .sort((a, b) => b.incomingCount + b.outgoingCount - (a.incomingCount + a.outgoingCount))
      .slice(0, 52);
    for (const acc of sample) includedNodeIds.add(acc.id);
  }

  const edgeMap = new Map<string, GraphEdgeData>();
  for (const tx of dataset.transactions) {
    if (!includedNodeIds.has(tx.nameOrig) || !includedNodeIds.has(tx.nameDest)) continue;
    const key = `${tx.nameOrig}->${tx.nameDest}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.txCount += 1;
      existing.totalAmount = round2(existing.totalAmount + tx.amount);
      if (!existing.types.includes(tx.type)) existing.types.push(tx.type);
      const rank = { LOW: 0, MEDIUM: 1, HIGH: 2 };
      if (rank[tx.riskLevel] > rank[existing.maxRiskLevel]) existing.maxRiskLevel = tx.riskLevel;
      if (tx.isBlueNetwork) existing.isBlueNetwork = true;
    } else {
      edgeMap.set(key, {
        id: key,
        source: tx.nameOrig,
        target: tx.nameDest,
        txCount: 1,
        totalAmount: round2(tx.amount),
        maxRiskLevel: tx.riskLevel,
        types: [tx.type],
        isBlueNetwork: tx.isBlueNetwork,
        blueStep: tx.blueStep,
      });
    }
  }

  const nodes: GraphNodeData[] = [...includedNodeIds]
    .map((id) => dataset.accounts.get(id))
    .filter((a): a is AccountProfile => Boolean(a))
    .map((acc) => ({
      id: acc.id,
      kind: acc.kind,
      label: acc.label,
      roleTag: acc.roleTag,
      riskLevel: acc.riskLevel,
      riskScore: acc.combinedRiskScore,
      txCount: acc.incomingCount + acc.outgoingCount,
      totalVolume: round2(acc.totalIncoming + acc.totalOutgoing),
      incomingCount: acc.incomingCount,
      outgoingCount: acc.outgoingCount,
      totalIncoming: acc.totalIncoming,
      totalOutgoing: acc.totalOutgoing,
      uniqueCounterparties: acc.uniqueCounterparties,
      graphIndicators: acc.graphIndicators,
      clusterId: acc.clusterId,
      isBlueNetwork: acc.isBlueNetwork,
      blueRole: acc.blueRole,
      status: acc.status,
    }));

  return { nodes, edges: [...edgeMap.values()] };
}
