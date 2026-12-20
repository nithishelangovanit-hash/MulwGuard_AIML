import type { ExperimentSuite } from './types';

/**
 * Exact experimentally measured results imported directly from the two
 * supplied PaySim notebooks:
 *  - mulegaurd_ai.ipynb (83,561-row early sample, stratified 80/20 split)
 *  - muleguard.ipynb    (1,172,840-row sample steps 1-132, chronological split)
 *
 * Metrics that were not computed in a given notebook run are explicitly set to null.
 */
export const NOTEBOOK_EXPERIMENTS: ExperimentSuite[] = [
  {
    id: 'chronological_1_17m',
    label: '1.17M Chronological Split',
    sourceNotebook: 'muleguard.ipynb',
    datasetSummary:
      '1,172,840 PaySim rows (steps 1–132). 1 row with NaN target dropped (step 132, CASH_IN), leaving 1,172,839 labelled records.',
    splitStrategy:
      'Chronological out-of-time split: Train steps 1–105 (1,059,580 rows, 1,254 fraud) vs Test steps 106–132 (113,259 rows, 256 fraud). Pre-transaction features only to avoid post-transaction balance leakage.',
    totalRows: 1172839,
    fraudRows: 1510,
    fraudRatePct: 0.1287,
    trainRows: 1059580,
    testRows: 113259,
    testFraudRows: 256,
    baselineAccuracy: 0.998713,
    models: [
      {
        key: 'decision_tree',
        name: 'Decision Tree (Pre-Txn, No Step)',
        hyperparameters: 'max_depth=10, class_weight="balanced"',
        featuresUsed: '8 pre-transaction features (amount, oldbalanceOrg, oldbalanceDest, 5 one-hot types)',
        accuracy: 0.998843,
        precision: 0.937063,
        recall: 0.523438,
        f1: 0.671679,
        rocAuc: 0.979102,
        prAuc: 0.672918,
        confusionMatrix: [
          [112994, 9],
          [122, 134],
        ],
        featureImportances: [
          { feature: 'oldbalanceOrg', importance: 0.546591 },
          { feature: 'amount', importance: 0.247325 },
          { feature: 'oldbalanceDest', importance: 0.148984 },
          { feature: 'type_CASH_OUT', importance: 0.052119 },
          { feature: 'type_TRANSFER', importance: 0.003507 },
          { feature: 'type_CASH_IN', importance: 0.001475 },
          { feature: 'type_DEBIT', importance: 0.0 },
          { feature: 'type_PAYMENT', importance: 0.0 },
        ],
      },
      {
        key: 'logistic_regression',
        name: 'Logistic Regression (StandardScaler)',
        hyperparameters: 'StandardScaler + balanced class weights',
        featuresUsed: '9 features including step (amount, oldbalanceOrg, oldbalanceDest, step, 5 one-hot types)',
        accuracy: 0.98024,
        precision: 0.041628,
        recall: 0.351563,
        f1: 0.074442,
        rocAuc: 0.877896,
        prAuc: 0.125272,
        confusionMatrix: [
          [110931, 2072],
          [166, 90],
        ],
      },
      {
        key: 'decision_tree_with_step',
        name: 'Decision Tree (With Step — Diagnostic)',
        hyperparameters: 'max_depth=10, class_weight="balanced" (included raw step index)',
        featuresUsed: '9 features including raw step index (demonstrates time-extrapolation failure)',
        accuracy: 0.00226,
        precision: 0.00226,
        recall: 1.0,
        f1: 0.00451,
        rocAuc: 0.5,
        prAuc: 0.00226,
        confusionMatrix: [
          [0, 113003],
          [0, 256],
        ],
        isDiagnostic: true,
        notes:
          'Step accounted for 71.82% feature importance. On unseen future steps 106–132, every test row fell into leaf 110 (92/92 fraud in training), causing 100% false-positive collapse.',
      },
    ],
    findings: [
      'Majority-class baseline accuracy is 99.8713% — raw accuracy is misleading on 1:775.71 imbalanced data; PR-AUC and Recall/Precision govern utility.',
      'Fraud occurs exclusively in TRANSFER (748 / 97,225 = 0.7693%) and CASH_OUT (762 / 415,313 = 0.1835%); zero fraud observed in PAYMENT (397,439), CASH_IN (254,778), or DEBIT (8,084).',
      'Origin balance drain pattern (oldbalanceOrg - newbalanceOrig == amount) appears in 98.41% of fraud (1,486/1,510) vs 20.31% of legitimate transactions (TRANSFER: 99.33% vs 4.09%).',
      'Removing raw step eliminated chronological extrapolation collapse and lifted Decision Tree PR-AUC from 0.002260 to 0.672918 (only 9 false positives in 113,259 test rows).',
      'Random Forest was not yet executed on the 1.17M chronological split in the supplied notebook; see the 83k stratified experiment tab for its measured baseline.',
    ],
  },
  {
    id: 'stratified_83k',
    label: '83.5k Stratified Baseline',
    sourceNotebook: 'mulegaurd_ai.ipynb',
    datasetSummary:
      '83,561 PaySim rows (steps 1–10). 1 NaN target dropped, leaving 83,560 labelled records (83,448 legitimate, 112 fraud; 0.134%).',
    splitStrategy:
      'Stratified 80/20 random split: Train 66,848 rows (90 fraud) vs Test 16,712 rows (22 fraud). Includes 10 post-transaction PaySim features.',
    totalRows: 83560,
    fraudRows: 112,
    fraudRatePct: 0.134,
    trainRows: 66848,
    testRows: 16712,
    testFraudRows: 22,
    models: [
      {
        key: 'random_forest',
        name: 'Random Forest',
        hyperparameters: 'n_estimators=100, max_depth=15, class_weight="balanced"',
        featuresUsed: '10 features (amount, old/new origin & dest balances, 5 one-hot types)',
        accuracy: 0.999162,
        precision: 0.9,
        recall: 0.409091,
        f1: 0.5625,
        rocAuc: null,
        prAuc: 0.630652,
        confusionMatrix: null,
        notes: 'ROC-AUC and confusion matrix counts were not printed in the supplied 83k notebook run.',
      },
      {
        key: 'decision_tree',
        name: 'Decision Tree',
        hyperparameters: 'max_depth=10, class_weight="balanced"',
        featuresUsed: '10 features (amount, old/new origin & dest balances, 5 one-hot types)',
        accuracy: 0.99617,
        precision: 0.2,
        recall: 0.636364,
        f1: 0.304348,
        rocAuc: null,
        prAuc: 0.312351,
        confusionMatrix: null,
        notes: 'ROC-AUC and confusion matrix counts were not printed in the supplied 83k notebook run.',
      },
      {
        key: 'logistic_regression',
        name: 'Logistic Regression',
        hyperparameters: 'class_weight="balanced"',
        featuresUsed: '10 features (amount, old/new origin & dest balances, 5 one-hot types)',
        accuracy: 0.860639,
        precision: 0.009358,
        recall: 1.0,
        f1: 0.018542,
        rocAuc: null,
        prAuc: 0.237225,
        confusionMatrix: null,
        notes: 'Caught all 22 test fraud rows (100% recall) at the cost of very low precision (0.94%).',
      },
    ],
    findings: [
      'Fraudulent amounts averaged 550,255.93 (median 34,198.25, max 10,000,000.00) vs legitimate mean 167,976.22 (median 48,759.38, max 6,072,832.27).',
      'Transaction graph over first 10,000 rows contained 16,397 nodes and 10,000 directed edges; top receiver C985934102 reached in-degree 62 (78 in 83k, 98 in 1.17M).',
      'Random Forest achieved the strongest precision (90.0%) and PR-AUC (0.6307) on the 83.5k sample, while Decision Tree captured higher recall (63.6%).',
      'Notebook 2 supersedes this split with a leak-free chronological evaluation because random splits mix future and past steps.',
    ],
  },
];

export const PAYSIM_EDA_FACTS = {
  totalAccounts: 1676770,
  customerAccounts: 1279368,
  merchantAccounts: 397402,
  merchantOutgoingCount: 0,
  fanInP99PerStep: 4.0,
  fanInMaxPerStep: 32,
  fanInAboveP99Records: 5500,
  topObservedReceiver: {
    id: 'C985934102',
    inDegree10k: 62,
    inDegree83k: 78,
    inDegree1_17m: 98,
  },
  typeDistribution1_17m: [
    { type: 'CASH_OUT', count: 415313, fraud: 762, fraudRatePct: 0.1835 },
    { type: 'PAYMENT', count: 397439, fraud: 0, fraudRatePct: 0.0 },
    { type: 'CASH_IN', count: 254778, fraud: 0, fraudRatePct: 0.0 },
    { type: 'TRANSFER', count: 97225, fraud: 748, fraudRatePct: 0.7693 },
    { type: 'DEBIT', count: 8084, fraud: 0, fraudRatePct: 0.0 },
  ],
  drainPattern1_17m: [
    { category: 'All Transactions', fraudPct: 98.41, legitPct: 20.31 },
    { category: 'TRANSFER', fraudPct: 99.33, legitPct: 4.09 },
    { category: 'CASH_OUT', fraudPct: 97.51, legitPct: 10.58 },
  ],
};

export const MODEL_INFO = {
  engineName: 'MULEGUARD PaySim Scoring Engine',
  runtimeMode: 'Simulated Decision-Support Engine (Demo Mode)',
  backendNote:
    'Live REST API endpoints (/api/predict, /api/analyze, /api/model-metrics, /api/model-information) are served by the Express Node.js backend for this interactive demonstration. Schema and request/response contracts are directly compatible with a Python FastAPI + Scikit-learn + NetworkX + SQLite/PostgreSQL production deployment.',
  expectedFeatures: [
    'amount',
    'oldbalanceOrg',
    'newbalanceOrig',
    'oldbalanceDest',
    'newbalanceDest',
    'type_CASH_IN',
    'type_CASH_OUT',
    'type_DEBIT',
    'type_PAYMENT',
    'type_TRANSFER',
  ],
  caveat:
    'Live per-transaction probabilities in this demo are generated by a deterministic heuristic simulation inspired by the notebook feature importances (origin balance drain ratio, transaction type risk, amount magnitude, and destination balance anomalies). They are not live serialized scikit-learn inference outputs and must not be treated as proof of financial crime.',
};
