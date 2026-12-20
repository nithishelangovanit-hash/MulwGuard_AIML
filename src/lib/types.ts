export type UserRole = 'admin' | 'analyst';

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
  title: string;
}

export type TransactionType = 'CASH_IN' | 'CASH_OUT' | 'DEBIT' | 'PAYMENT' | 'TRANSFER';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type InvestigationStatus =
  | 'None'
  | 'Requires Review'
  | 'Under Investigation'
  | 'Cleared'
  | 'Escalated';

export type AlertStatus =
  | 'Open'
  | 'Under Review'
  | 'Escalated'
  | 'Cleared'
  | 'False Positive';

export type ModelKey = 'random_forest' | 'decision_tree' | 'logistic_regression';

export interface RiskConfig {
  mlWeight: number; // default 0.50
  graphWeight: number; // default 0.30
  merchantWeight: number; // default 0.20
  lowThreshold: number; // <= lowThreshold is LOW (default 40)
  highThreshold: number; // >= highThreshold is HIGH (default 80)
  activeModel: ModelKey;
}

export interface Transaction {
  id: string;
  step: number;
  timestamp: string;
  type: TransactionType;
  amount: number;
  nameOrig: string;
  oldbalanceOrg: number;
  newbalanceOrig: number;
  nameDest: string;
  oldbalanceDest: number;
  newbalanceDest: number;
  isFraud: boolean; // synthetic simulation ground truth
  isFlaggedFraud: boolean;
  mlProbability: number; // 0..1 simulated scorer output
  riskScore: number; // 0..100
  riskLevel: RiskLevel;
  prediction: 'NORMAL' | 'SUSPICIOUS';
  status: InvestigationStatus;
  explanation: string[];
  contributingFeatures: { feature: string; value: string; impact: number }[];
  isBlueNetwork?: boolean;
  blueStep?: number;
}

export type AccountKind = 'customer' | 'merchant';

export interface AccountProfile {
  id: string;
  kind: AccountKind;
  label: string;
  roleTag: string; // e.g., "Potential Mule Account", "Standard Customer", "Merchant", "Collection Hub"
  clusterId?: string;
  isBlueNetwork?: boolean;
  blueRole?: 'collection' | 'connected_customer' | 'merchant' | 'receiver';
  incomingCount: number;
  outgoingCount: number;
  totalIncoming: number;
  totalOutgoing: number;
  avgIncoming: number;
  avgOutgoing: number;
  uniqueSenders: number;
  uniqueReceivers: number;
  uniqueCounterparties: number;
  maxStepFanIn: number;
  inOutRatio: number;
  passThroughRatio: number;
  amountStdDev: number;
  amountCV: number; // coefficient of variation
  typeCounts: Record<TransactionType, number>;
  firstStep: number;
  lastStep: number;
  mlScore: number; // 0..100
  graphScore: number; // 0..100
  merchantScore: number; // 0..100
  combinedRiskScore: number; // 0..100
  riskLevel: RiskLevel;
  smurfingScore: number; // 0..100
  smurfingSignals: string[];
  merchantSignals: string[];
  graphIndicators: string[];
  explanation: string[];
  status: InvestigationStatus;
  lastUpdated?: string;
  notes: { id: string; author: string; timestamp: string; text: string }[];
}

export interface AlertItem {
  id: string;
  accountId: string;
  transactionId: string;
  alertType:
    | 'High-Risk Transaction'
    | 'Potential Smurfing'
    | 'Potential Mule Account'
    | 'Suspicious Merchant Activity'
    | 'Rapid Pass-Through';
  riskLevel: RiskLevel;
  riskScore: number;
  timestamp: string;
  step: number;
  status: AlertStatus;
  summary: string;
  isBlueNetwork?: boolean;
  notes: { id: string; author: string; timestamp: string; text: string }[];
  history: { timestamp: string; actor: string; action: string }[];
}

export interface InvestigationReportRecord {
  reportId: string;
  createdAt: string;
  createdBy: string;
  targetType: 'account' | 'transaction';
  targetId: string;
  combinedRiskScore: number;
  riskLevel: RiskLevel;
  status: string;
  summary: string;
}

export interface GraphNodeData {
  id: string;
  kind: AccountKind;
  label: string;
  roleTag: string;
  riskLevel: RiskLevel;
  riskScore: number;
  txCount: number;
  totalVolume: number;
  incomingCount: number;
  outgoingCount: number;
  totalIncoming: number;
  totalOutgoing: number;
  uniqueCounterparties: number;
  graphIndicators: string[];
  clusterId?: string;
  isBlueNetwork?: boolean;
  blueRole?: 'collection' | 'connected_customer' | 'merchant' | 'receiver';
  status: InvestigationStatus;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  txCount: number;
  totalAmount: number;
  maxRiskLevel: RiskLevel;
  types: TransactionType[];
  isBlueNetwork?: boolean;
  blueStep?: number;
}

export interface PredictRequest {
  transaction_id?: string;
  amount: number;
  oldbalanceOrg: number;
  newbalanceOrig: number;
  oldbalanceDest: number;
  newbalanceDest: number;
  type_CASH_IN: number;
  type_CASH_OUT: number;
  type_DEBIT: number;
  type_PAYMENT: number;
  type_TRANSFER: number;
}

export interface PredictResponse {
  transaction_id: string;
  fraud_probability: number;
  risk_score: number;
  risk_level: RiskLevel;
  prediction: 'NORMAL' | 'SUSPICIOUS';
  model_used: string;
  scoring_mode: 'simulated_heuristic_demo';
  explanation: string[];
  contributing_features: { feature: string; value: number; impact: number }[];
}

export interface BlueScenarioStep {
  stepNumber: number;
  title: string;
  phase: string;
  description: string;
  analyticalNote: string;
  activeNodeIds: string[];
  activeEdgePairs: [string, string][];
  transactionIds: string[];
  collectionRiskScore: number;
  receiverRiskScore: number;
  alertsTriggered: string[];
}

export interface ModelExperimentResult {
  key: ModelKey | 'decision_tree_with_step';
  name: string;
  notes?: string;
  hyperparameters: string;
  featuresUsed: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number | null;
  prAuc: number;
  confusionMatrix: [[number, number], [number, number]] | null; // [[TN, FP], [FN, TP]]
  isDiagnostic?: boolean;
  featureImportances?: { feature: string; importance: number }[];
}

export interface ExperimentSuite {
  id: string;
  label: string;
  sourceNotebook: string;
  datasetSummary: string;
  splitStrategy: string;
  totalRows: number;
  fraudRows: number;
  fraudRatePct: number;
  trainRows: number;
  testRows: number;
  testFraudRows: number;
  baselineAccuracy?: number;
  models: ModelExperimentResult[];
  findings: string[];
}

export interface DashboardSummary {
  kpis: {
    totalTransactions: number;
    fraudulentTransactions: number;
    suspiciousAccounts: number;
    potentialMuleAccounts: number;
    highRiskTransactions: number;
    fraudDetectionRate: number;
  };
  activitySeries: {
    bucket: string;
    stepRange: string;
    legitimate: number;
    suspicious: number;
    totalVolume: number;
  }[];
  fraudDistribution: { name: string; value: number; color: string }[];
  riskDistribution: { level: RiskLevel; count: number; color: string }[];
  typeAnalysis: {
    type: TransactionType;
    total: number;
    suspicious: number;
    avgAmount: number;
    volume: number;
  }[];
  recentEvents: {
    id: string;
    txId: string;
    accountId: string;
    type: TransactionType;
    amount: number;
    riskLevel: RiskLevel;
    riskScore: number;
    timestamp: string;
    summary: string;
  }[];
  topHighRiskAccounts: {
    id: string;
    kind: AccountKind;
    roleTag: string;
    combinedRiskScore: number;
    mlScore: number;
    graphScore: number;
    merchantScore: number;
    riskLevel: RiskLevel;
    status: InvestigationStatus;
    totalVolume: number;
  }[];
}
