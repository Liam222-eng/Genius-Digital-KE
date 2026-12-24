import { jsPDF } from 'jspdf';
import type {
  PortalInvoiceRecord,
  PortalPaymentRecord,
  QuoteRecord,
  SiteSettings,
} from '../types/models';
import { formatDate, formatKes } from './format';

const OFFICIAL_LOGO_WHITE_URL = '/assets/aistudio/genius-logo-white_d48a2a48.png';
let cachedLogo: { dataUrl: string; aspect: number } | null = null;

async function loadLogoAsset(): Promise<{ dataUrl: string; aspect: number } | null> {
  if (cachedLogo) return cachedLogo;
  if (typeof window === 'undefined') return null;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Logo image failed to load'));
      img.src = OFFICIAL_LOGO_WHITE_URL;
    });
    const w = img.naturalWidth || 2048;
    const h = img.naturalHeight || 703;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    cachedLogo = { dataUrl: canvas.toDataURL('image/png'), aspect: w / h };
    return cachedLogo;
  } catch {
    return null;
  }
}

export async function downloadQuotationPdf(
  quote: QuoteRecord,
  settings: SiteSettings,
): Promise<void> {
  const logo = await loadLogoAsset();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Brand palette
  const deep: [number, number, number] = [9, 25, 41]; // #091929
  const teal: [number, number, number] = [0, 191, 165]; // #00BFA5
  const mint: [number, number, number] = [238, 245, 247]; // light cool surface for print
  const muted: [number, number, number] = [82, 104, 118]; // slate muted text
  const border: [number, number, number] = [205, 220, 226]; // hairline divider

  // Top header band
  doc.setFillColor(...deep);
  doc.rect(0, 0, pageWidth, 40, 'F');

  if (logo) {
    const logoH = 13;
    const logoW = logoH * logo.aspect;
    doc.addImage(logo.dataUrl, 'PNG', margin, 9, logoW, logoH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(0, 246, 197);
    doc.text(settings.location || 'Nairobi, Kenya', margin + 0.5, 29);
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(settings.businessName || 'Genius Digital', margin, 18.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(220, 240, 232);
    doc.text(settings.location || 'Nairobi, Kenya', margin, 24.5);
  }

  // Document heading right-aligned
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('QUOTATION ESTIMATE', pageWidth - margin, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(170, 187, 199);
  doc.text(`Ref: ${quote.referenceId}`, pageWidth - margin, 23, { align: 'right' });
  doc.text(`Status: ${quote.status}`, pageWidth - margin, 28.5, { align: 'right' });

  let y = 50;

  // Meta strip
  const issuedDate = quote.createdAt ? new Date(quote.createdAt) : new Date();
  const validUntil = new Date(issuedDate.getTime() + (quote.validityDays || 30) * 86_400_000);

  doc.setFillColor(...mint);
  doc.roundedRect(margin, y, contentWidth, 20, 2, 2, 'F');

  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('ISSUE DATE', margin + 5, y + 6.5);
  doc.text('VALID UNTIL', margin + 55, y + 6.5);
  doc.text('CURRENCY', margin + 108, y + 6.5);
  doc.text('ESTIMATE TOTAL', pageWidth - margin - 5, y + 6.5, { align: 'right' });

  doc.setTextColor(...deep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(formatDate(issuedDate.toISOString()), margin + 5, y + 13.5);
  doc.text(formatDate(validUntil.toISOString()), margin + 55, y + 13.5);
  doc.text('KES (Working Estimate)', margin + 108, y + 13.5);
  doc.text(formatKes(quote.totalKes), pageWidth - margin - 5, y + 13.5, { align: 'right' });

  y += 29;

  // Customer & Studio columns
  const colW = contentWidth / 2 - 4;
  doc.setTextColor(...teal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PREPARED FOR', margin, y);
  doc.text('FROM', margin + colW + 8, y);

  y += 5.5;
  doc.setTextColor(...deep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(quote.fullName, margin, y);
  doc.text(settings.businessName || 'Genius Digital', margin + colW + 8, y);

  y += 5;
  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const leftLines: string[] = [];
  if (quote.organisation) leftLines.push(quote.organisation);
  leftLines.push(quote.email);
  leftLines.push(quote.phone);
  leftLines.push(`Preferred contact: ${quote.preferredContact}`);
  doc.text(leftLines, margin, y);

  const rightLines = [
    settings.location || 'Nairobi, Kenya',
    settings.email || 'geniusdigitalcreatives@gmail.com',
    `WhatsApp: ${settings.whatsappDisplay || '+254 790 774 787'}`,
  ];
  doc.text(rightLines, margin + colW + 8, y);

  y += Math.max(leftLines.length, rightLines.length) * 4.6 + 8;

  // Project summary
  doc.setDrawColor(...border);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  doc.setTextColor(...teal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PROJECT OVERVIEW', margin, y);
  y += 5.5;

  if (quote.projectTitle || quote.projectType) {
    doc.setTextColor(...deep);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    const titleStr = [quote.projectTitle, quote.projectType].filter(Boolean).join('  ·  ');
    doc.text(doc.splitTextToSize(titleStr, contentWidth), margin, y);
    y += 6.5;
  }

  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  const descLines = doc.splitTextToSize(quote.description || '', contentWidth);
  doc.text(descLines, margin, y);
  y += descLines.length * 4.5 + 3;

  if (quote.estimatedBudget) {
    doc.text(`Client budget note: ${quote.estimatedBudget}`, margin, y);
    y += 5;
  }
  if (quote.additionalNotes) {
    const noteLines = doc.splitTextToSize(`Additional notes: ${quote.additionalNotes}`, contentWidth);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4.3 + 2;
  }

  y += 5;

  // Services table header
  const colService = margin + 3;
  const colQty = margin + 106;
  const colUnit = margin + 132;
  const colTax = margin + 148;
  const colAmount = pageWidth - margin - 3;

  doc.setFillColor(...deep);
  doc.rect(margin, y, contentWidth, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('SERVICE / SCOPE', colService, y + 6);
  doc.text('QTY', colQty, y + 6, { align: 'right' });
  doc.text('UNIT (KES)', colUnit, y + 6, { align: 'right' });
  doc.text('TAX', colTax, y + 6, { align: 'right' });
  doc.text('AMOUNT (KES)', colAmount, y + 6, { align: 'right' });

  y += 9;

  // Line items
  doc.setFontSize(9);
  quote.selectedServices.forEach((line, idx) => {
    if (y > pageHeight - 75) {
      doc.addPage();
      y = 20;
    }
    if (idx % 2 === 1) {
      doc.setFillColor(245, 245, 245);
      doc.rect(margin, y, contentWidth, 12, 'F');
    }
    doc.setTextColor(...deep);
    doc.setFont('helvetica', 'bold');
    const titleTrunc = doc.splitTextToSize(line.title, 88)[0] || line.title;
    doc.text(titleTrunc, colService, y + 5.2);

    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(line.unitLabel || 'Project', colService, y + 9.4);

    doc.setFontSize(8.8);
    doc.setTextColor(...deep);
    doc.text(String(line.quantity), colQty, y + 6.8, { align: 'right' });
    doc.text(Math.round(line.unitPriceKes).toLocaleString('en-KE'), colUnit, y + 6.8, {
      align: 'right',
    });
    doc.text(`${quote.taxRatePct}%`, colTax, y + 6.8, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(Math.round(line.lineAmountKes).toLocaleString('en-KE'), colAmount, y + 6.8, {
      align: 'right',
    });

    y += 12;
    doc.setDrawColor(...border);
    doc.line(margin, y, pageWidth - margin, y);
  });

  // Totals block
  y += 6;
  const totalsLeft = margin + 104;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...muted);
  doc.text('Subtotal', totalsLeft, y + 4);
  doc.setTextColor(...deep);
  doc.text(formatKes(quote.subtotalKes), colAmount, y + 4, { align: 'right' });

  y += 7;
  doc.setTextColor(...muted);
  doc.text(`Tax (${quote.taxRatePct}% working estimate)`, totalsLeft, y + 4);
  doc.setTextColor(...deep);
  doc.text(formatKes(quote.taxAmountKes), colAmount, y + 4, { align: 'right' });

  y += 8;
  doc.setFillColor(...mint);
  doc.rect(totalsLeft - 4, y - 1, pageWidth - margin - (totalsLeft - 4), 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...deep);
  doc.text('Estimated Total', totalsLeft, y + 5.8);
  doc.text(formatKes(quote.totalKes), colAmount, y + 5.8, { align: 'right' });

  y += 18;
  if (y > pageHeight - 75) {
    doc.addPage();
    y = 20;
  }

  // Terms
  doc.setTextColor(...teal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('TERMS & ESTIMATE NOTES', margin, y);
  y += 5;

  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  const termsLines = doc.splitTextToSize(settings.quoteTerms || '', contentWidth);
  doc.text(termsLines, margin, y);
  y += termsLines.length * 3.9 + 10;

  // Acceptance / signature area
  if (y > pageHeight - 45) {
    doc.addPage();
    y = 22;
  }
  doc.setDrawColor(...border);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;
  doc.setTextColor(...deep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('CLIENT ACCEPTANCE (OPTIONAL PENDING WRITTEN AGREEMENT)', margin, y);
  y += 13;

  doc.setDrawColor(...muted);
  doc.line(margin, y, margin + 62, y);
  doc.line(margin + 72, y, margin + 122, y);
  doc.line(margin + 132, y, pageWidth - margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...muted);
  doc.text('Client Name & Signature', margin, y);
  doc.text('Date', margin + 72, y);
  doc.text('For Genius Digital', margin + 132, y);

  // Footer
  doc.setDrawColor(...border);
  doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
  doc.setFontSize(7.8);
  doc.setTextColor(...muted);
  doc.text(
    `${settings.businessName} · ${settings.location} · ${settings.email} · WhatsApp ${settings.whatsappDisplay}`,
    pageWidth / 2,
    pageHeight - 10.5,
    { align: 'center' },
  );

  doc.save(`Genius-Digital-Quote-${quote.referenceId}.pdf`);
}

export async function downloadInvoicePdf(
  invoice: PortalInvoiceRecord,
  payments: PortalPaymentRecord[],
  settings: SiteSettings,
): Promise<void> {
  const logo = await loadLogoAsset();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const deep: [number, number, number] = [9, 25, 41]; // #091929
  const teal: [number, number, number] = [0, 191, 165]; // #00BFA5
  const mint: [number, number, number] = [238, 245, 247]; // light cool surface for print
  const muted: [number, number, number] = [82, 104, 118]; // slate muted text
  const border: [number, number, number] = [205, 220, 226]; // hairline divider

  doc.setFillColor(...deep);
  doc.rect(0, 0, pageWidth, 40, 'F');

  if (logo) {
    const logoH = 13;
    const logoW = logoH * logo.aspect;
    doc.addImage(logo.dataUrl, 'PNG', margin, 9, logoW, logoH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(0, 246, 197);
    doc.text(settings.location || 'Nairobi, Kenya', margin + 0.5, 29);
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(settings.businessName || 'Genius Digital', margin, 18.5);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('INVOICE', pageWidth - margin, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(170, 187, 199);
  doc.text(`No: ${invoice.invoiceNumber}`, pageWidth - margin, 23, { align: 'right' });
  doc.text(`Status: ${invoice.paymentStatus}`, pageWidth - margin, 28.5, { align: 'right' });

  let y = 50;

  doc.setFillColor(...mint);
  doc.roundedRect(margin, y, contentWidth, 20, 2, 2, 'F');

  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('INVOICE DATE', margin + 5, y + 6.5);
  doc.text('DUE DATE', margin + 52, y + 6.5);
  doc.text('AMOUNT PAID', margin + 98, y + 6.5);
  doc.text('BALANCE DUE', pageWidth - margin - 5, y + 6.5, { align: 'right' });

  doc.setTextColor(...deep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(formatDate(invoice.issueDate), margin + 5, y + 13.5);
  doc.text(formatDate(invoice.dueDate), margin + 52, y + 13.5);
  doc.text(formatKes(invoice.amountPaidKes), margin + 98, y + 13.5);
  doc.text(formatKes(invoice.balanceKes), pageWidth - margin - 5, y + 13.5, { align: 'right' });

  y += 29;

  const colW = contentWidth / 2 - 4;
  doc.setTextColor(...teal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('BILLED TO', margin, y);
  doc.text('FROM', margin + colW + 8, y);

  y += 5.5;
  doc.setTextColor(...deep);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(invoice.clientName || 'Client', margin, y);
  doc.text(settings.businessName || 'Genius Digital', margin + colW + 8, y);

  y += 5;
  doc.setTextColor(...muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const leftLines: string[] = [];
  if (invoice.businessName) leftLines.push(invoice.businessName);
  if (invoice.clientEmail) leftLines.push(invoice.clientEmail);
  leftLines.push(`Project: ${invoice.projectName}`);
  doc.text(leftLines, margin, y);

  const rightLines = [
    settings.location || 'Nairobi, Kenya',
    settings.email || 'geniusdigitalcreatives@gmail.com',
    `WhatsApp: ${settings.whatsappDisplay || '+254 790 774 787'}`,
  ];
  doc.text(rightLines, margin + colW + 8, y);

  y += Math.max(leftLines.length, rightLines.length) * 4.6 + 8;

  const colDesc = margin + 3;
  const colQty = margin + 106;
  const colUnit = margin + 134;
  const colAmount = pageWidth - margin - 3;

  doc.setFillColor(...deep);
  doc.rect(margin, y, contentWidth, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('ITEM / DESCRIPTION', colDesc, y + 6);
  doc.text('QTY', colQty, y + 6, { align: 'right' });
  doc.text('UNIT (KES)', colUnit, y + 6, { align: 'right' });
  doc.text('AMOUNT (KES)', colAmount, y + 6, { align: 'right' });

  y += 9;

  invoice.lineItems.forEach((line, idx) => {
    if (y > pageHeight - 75) {
      doc.addPage();
      y = 20;
    }
    if (idx % 2 === 1) {
      doc.setFillColor(245, 245, 245);
      doc.rect(margin, y, contentWidth, 12, 'F');
    }
    doc.setTextColor(...deep);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const trunc = doc.splitTextToSize(line.description, 92)[0] || line.description;
    doc.text(trunc, colDesc, y + 5.2);

    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(line.unitLabel || 'Item', colDesc, y + 9.4);

    doc.setFontSize(8.8);
    doc.setTextColor(...deep);
    doc.text(String(line.quantity), colQty, y + 6.8, { align: 'right' });
    doc.text(Math.round(line.unitPriceKes).toLocaleString('en-KE'), colUnit, y + 6.8, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(Math.round(line.lineAmountKes).toLocaleString('en-KE'), colAmount, y + 6.8, { align: 'right' });

    y += 12;
    doc.setDrawColor(...border);
    doc.line(margin, y, pageWidth - margin, y);
  });

  y += 6;
  const totalsLeft = margin + 104;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...muted);
  doc.text('Subtotal', totalsLeft, y + 4);
  doc.setTextColor(...deep);
  doc.text(formatKes(invoice.subtotalKes), colAmount, y + 4, { align: 'right' });

  y += 7;
  doc.setTextColor(...muted);
  doc.text(`Tax (${invoice.taxRatePct}%)`, totalsLeft, y + 4);
  doc.setTextColor(...deep);
  doc.text(formatKes(invoice.taxAmountKes), colAmount, y + 4, { align: 'right' });

  y += 7;
  doc.setTextColor(...muted);
  doc.text('Total Invoice', totalsLeft, y + 4);
  doc.setTextColor(...deep);
  doc.setFont('helvetica', 'bold');
  doc.text(formatKes(invoice.totalKes), colAmount, y + 4, { align: 'right' });

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...muted);
  doc.text('Verified Payments', totalsLeft, y + 4);
  doc.setTextColor(...deep);
  doc.text(`- ${formatKes(invoice.amountPaidKes)}`, colAmount, y + 4, { align: 'right' });

  y += 8;
  doc.setFillColor(...mint);
  doc.rect(totalsLeft - 4, y - 1, pageWidth - margin - (totalsLeft - 4), 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...deep);
  doc.text('Balance Due', totalsLeft, y + 5.8);
  doc.text(formatKes(invoice.balanceKes), colAmount, y + 5.8, { align: 'right' });

  y += 16;
  const relatedPayments = payments.filter((p) => p.invoiceId === invoice.id);
  if (relatedPayments.length > 0) {
    if (y > pageHeight - 55) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(...teal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('PAYMENT HISTORY', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...muted);
    relatedPayments.forEach((p) => {
      if (y > pageHeight - 25) {
        doc.addPage();
        y = 20;
      }
      const line = `${formatDate(p.paidAt || p.createdAt)} · ${p.method} · Ref: ${p.mpesaReceiptNumber || p.reference} · ${formatKes(p.amountKes)} · ${p.status}`;
      doc.text(line, margin, y);
      y += 4.8;
    });
    y += 5;
  }

  if (invoice.notes) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(...teal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('PAYMENT NOTES', margin, y);
    y += 5;
    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const noteLines = doc.splitTextToSize(invoice.notes, contentWidth);
    doc.text(noteLines, margin, y);
  }

  doc.setDrawColor(...border);
  doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
  doc.setFontSize(7.8);
  doc.setTextColor(...muted);
  doc.text(
    `${settings.businessName} · ${settings.location} · ${settings.email} · WhatsApp ${settings.whatsappDisplay}`,
    pageWidth / 2,
    pageHeight - 10.5,
    { align: 'center' },
  );

  doc.save(`Genius-Digital-Invoice-${invoice.invoiceNumber}.pdf`);
}
