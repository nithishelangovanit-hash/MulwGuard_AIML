import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AccountProfile, RiskConfig, Transaction } from './types';
import { formatCurrency, formatShortDate } from './formatters';

export const REPORT_DISCLAIMER =
  'This report is an automated analytical assessment. It does not establish criminal activity or replace formal financial investigation.';

interface AccountReportArgs {
  reportId: string;
  generatedBy: string;
  account: AccountProfile;
  transactions: Transaction[];
  riskConfig: RiskConfig;
}

interface TransactionReportArgs {
  reportId: string;
  generatedBy: string;
  transaction: Transaction;
  sender: AccountProfile | null;
  receiver: AccountProfile | null;
}

function drawHeader(doc: jsPDF, reportId: string, subtitle: string) {
  doc.setFillColor(7, 17, 31);
  doc.rect(0, 0, 210, 32, 'F');

  doc.setFillColor(6, 182, 212);
  doc.rect(0, 31, 210, 1.5, 'F');

  doc.setTextColor(34, 211, 238);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('MULEGUARD', 14, 15);

  doc.setTextColor(214, 228, 244);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(subtitle, 14, 23);

  doc.setTextColor(155, 176, 201);
  doc.setFontSize(8.5);
  doc.text(`Report ID: ${reportId}`, 196, 15, { align: 'right' });
  doc.text(`Generated: ${new Date().toLocaleString('en-US')}`, 196, 22, { align: 'right' });
}

function drawDisclaimer(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(31, 51, 77);
    doc.line(14, 274, 196, 274);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(REPORT_DISCLAIMER, 14, 280, { maxWidth: 162 });
    doc.setFont('helvetica', 'normal');
    doc.text(`Page ${i} / ${pageCount}`, 196, 280, { align: 'right' });
  }
}

export function downloadAccountPdfReport(args: AccountReportArgs): void {
  const { reportId, generatedBy, account, transactions, riskConfig } = args;
  const doc = new jsPDF();
  drawHeader(doc, reportId, 'Financial Crime Intelligence — Automated Account Assessment (Simulated Demo)');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Account Subject: ${account.id}`, 14, 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Prepared by: ${generatedBy}  |  Classification: ${account.roleTag}  |  Workflow Status: ${account.status}`, 14, 49);

  autoTable(doc, {
    startY: 54,
    theme: 'grid',
    headStyles: { fillColor: [16, 29, 46], textColor: [230, 238, 248], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      ['Account Type', account.kind === 'merchant' ? 'Merchant (M*)' : 'Customer (C*)', 'Risk Level', `${account.riskLevel} (${account.combinedRiskScore}/100)`],
      ['Incoming Count', String(account.incomingCount), 'Outgoing Count', String(account.outgoingCount)],
      ['Total Incoming', formatCurrency(account.totalIncoming), 'Total Outgoing', formatCurrency(account.totalOutgoing)],
      ['Unique Counterparties', String(account.uniqueCounterparties), 'Pass-Through Ratio', `${(account.passThroughRatio * 100).toFixed(1)}%`],
      ['Smurfing Score', `${account.smurfingScore}/100`, 'Max Step Fan-In', `${account.maxStepFanIn} senders`],
    ],
  });

  const yAfterSummary = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Hybrid Risk Scoring Breakdown', 14, yAfterSummary + 10);

  autoTable(doc, {
    startY: yAfterSummary + 13,
    theme: 'striped',
    headStyles: { fillColor: [16, 29, 46], textColor: [230, 238, 248], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Component', 'Configured Weight', 'Component Score', 'Weighted Contribution']],
    body: [
      ['Simulated ML Fraud Engine', `${Math.round(riskConfig.mlWeight * 100)}%`, `${account.mlScore}/100`, (account.mlScore * riskConfig.mlWeight).toFixed(1)],
      ['Graph Network Intelligence', `${Math.round(riskConfig.graphWeight * 100)}%`, `${account.graphScore}/100`, (account.graphScore * riskConfig.graphWeight).toFixed(1)],
      ['Merchant Behavioral Signals', `${Math.round(riskConfig.merchantWeight * 100)}%`, `${account.merchantScore}/100`, (account.merchantScore * riskConfig.merchantWeight).toFixed(1)],
      ['Combined Hybrid Score', '100%', `${account.combinedRiskScore}/100`, `${account.riskLevel}`],
    ],
  });

  const yAfterScores = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 145;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Key Analytical Indicators & Explanation', 14, yAfterScores + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  let y = yAfterScores + 16;
  for (const item of account.explanation) {
    doc.text(`• ${item}`, 16, y, { maxWidth: 178 });
    y += 5.5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Recommended Next Steps', 14, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const nextSteps =
    account.riskLevel === 'HIGH'
      ? '1. Place account under analyst investigation and verify KYC/source-of-funds records. 2. Review linked counterparty cluster in Graph Intelligence. 3. Document findings before any escalation.'
      : account.riskLevel === 'MEDIUM'
        ? '1. Monitor transaction velocity and fan-in count across the next monitoring window. 2. Compare incoming amounts against historical merchant/customer baseline.'
        : '1. Retain standard automated monitoring. No immediate manual escalation indicated.';
  doc.text(nextSteps, 16, y + 12, { maxWidth: 178 });

  if (transactions.length > 0) {
    autoTable(doc, {
      startY: y + 24,
      theme: 'grid',
      headStyles: { fillColor: [16, 29, 46], textColor: [230, 238, 248], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2 },
      head: [['Txn ID', 'Timestamp', 'Type', 'Origin', 'Destination', 'Amount', 'Risk']],
      body: transactions.slice(0, 12).map((t) => [
        t.id,
        formatShortDate(t.timestamp),
        t.type,
        t.nameOrig,
        t.nameDest,
        formatCurrency(t.amount),
        `${t.riskLevel} (${t.riskScore})`,
      ]),
    });
  }

  drawDisclaimer(doc);
  doc.save(`MULEGUARD_${reportId}_${account.id}.pdf`);
}

export function downloadTransactionPdfReport(args: TransactionReportArgs): void {
  const { reportId, generatedBy, transaction: tx, sender, receiver } = args;
  const doc = new jsPDF();
  drawHeader(doc, reportId, 'Financial Crime Intelligence — Transaction Investigation Report (Simulated Demo)');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Transaction Subject: ${tx.id}`, 14, 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Prepared by: ${generatedBy}  |  Timestamp: ${formatShortDate(tx.timestamp)}  |  Status: ${tx.status}`, 14, 49);

  autoTable(doc, {
    startY: 54,
    theme: 'grid',
    headStyles: { fillColor: [16, 29, 46], textColor: [230, 238, 248], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Field', 'Value', 'Field', 'Value']],
    body: [
      ['Transaction Type', tx.type, 'Amount', formatCurrency(tx.amount)],
      ['Sender Account', tx.nameOrig, 'Receiver Account', tx.nameDest],
      ['Sender Old Balance', formatCurrency(tx.oldbalanceOrg), 'Sender New Balance', formatCurrency(tx.newbalanceOrig)],
      ['Receiver Old Balance', formatCurrency(tx.oldbalanceDest), 'Receiver New Balance', formatCurrency(tx.newbalanceDest)],
      ['Simulated ML Prob.', `${(tx.mlProbability * 100).toFixed(1)}%`, 'Risk Score / Band', `${tx.riskScore}/100 (${tx.riskLevel})`],
      ['Sender Risk Context', sender ? `${sender.combinedRiskScore}/100 (${sender.roleTag})` : 'N/A', 'Receiver Risk Context', receiver ? `${receiver.combinedRiskScore}/100 (${receiver.roleTag})` : 'N/A'],
    ],
  });

  const yAfter = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 112;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Analytical Explanation', 14, yAfter + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  let y = yAfter + 16;
  for (const line of tx.explanation) {
    doc.text(`• ${line}`, 16, y, { maxWidth: 178 });
    y += 5.5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Recommended Action', 14, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    tx.riskLevel === 'HIGH'
      ? 'Escalate to manual analyst review. Cross-check origin balance depletion and related incoming/outgoing transfers in Graph Intelligence.'
      : 'Keep under standard automated monitoring. Re-evaluate if connected accounts show escalating fan-in or structuring patterns.',
    16,
    y + 12,
    { maxWidth: 178 }
  );

  drawDisclaimer(doc);
  doc.save(`MULEGUARD_${reportId}_${tx.id}.pdf`);
}
