import { jsPDF } from 'jspdf';
import type {
  PortalInvoiceRecord,
  PortalPaymentRecord,
  QuoteRecord,
  SiteSettings,
} from '../types/models';
import { formatDate, formatKes } from './format';

const OFFICIAL_LOGO_WHITE_URL = '/assets/aistudio/Genius_Digital_Brand_Logo_1b5039c6.png';
let cachedLogo: { dataUrl: string; aspect: number } | null = null;
let cachedPoppins: { regular: string; bold: string } | null | 'unavailable' = null;

// Brand palette RGB tuples
const DEEP_NAVY: [number, number, number] = [9, 25, 41]; // #091929
const MIDNIGHT_NAVY: [number, number, number] = [9, 25, 41]; // #091929
const DARK_TEAL: [number, number, number] = [15, 37, 50]; // #0F2532
const ELECTRIC_CYAN: [number, number, number] = [0, 246, 197]; // #00F6C5
const SECONDARY_TEAL: [number, number, number] = [0, 191, 165]; // #00BFA5
const TEXT_WHITE: [number, number, number] = [244, 247, 250]; // #F4F7FA
const MUTED_LIGHT: [number, number, number] = [170, 187, 199]; // #AABBC7
const SURFACE_PRINT: [number, number, number] = [238, 246, 248]; // soft light print surface
const ROW_ALT: [number, number, number] = [246, 250, 251]; // alternating row tint
const MUTED_DARK: [number, number, number] = [78, 100, 114]; // legible slate for body copy
const BORDER_LIGHT: [number, number, number] = [202, 219, 226]; // hairline divider
// Pre-blended ultra-low-opacity cyan tones on white so watermarks print crisply in colour AND grayscale
const WM_LINE_LIGHT: [number, number, number] = [214, 240, 237];
const WM_NODE_LIGHT: [number, number, number] = [194, 236, 230];
// Subtle dark-mode network tones inside Navy headers
const WM_LINE_DARK: [number, number, number] = [18, 72, 82];
const WM_NODE_DARK: [number, number, number] = [0, 166, 152];
const WM_CORE_DARK: [number, number, number] = [0, 246, 197];

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 16;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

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
    const w = img.naturalWidth || 2139;
    const h = img.naturalHeight || 735;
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Attempts to embed Poppins Regular & Bold TTF fonts for crisp brand fidelity.
 * Uses a fast timeout and falls back cleanly to Helvetica if offline or unavailable.
 */
async function tryLoadPoppinsFonts(): Promise<{ regular: string; bold: string } | null> {
  if (cachedPoppins === 'unavailable') return null;
  if (cachedPoppins) return cachedPoppins;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    const [regRes, boldRes] = await Promise.all([
      fetch(
        'https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Regular.ttf',
        { signal: controller.signal },
      ),
      fetch(
        'https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Bold.ttf',
        { signal: controller.signal },
      ),
    ]);
    window.clearTimeout(timer);
    if (!regRes.ok || !boldRes.ok) {
      cachedPoppins = 'unavailable';
      return null;
    }
    const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
    cachedPoppins = {
      regular: arrayBufferToBase64(regBuf),
      bold: arrayBufferToBase64(boldBuf),
    };
    return cachedPoppins;
  } catch {
    cachedPoppins = 'unavailable';
    return null;
  }
}

async function createBrandedDoc(): Promise<{
  doc: jsPDF;
  logo: { dataUrl: string; aspect: number } | null;
  fontFamily: string;
}> {
  const [logo, fontData] = await Promise.all([loadLogoAsset(), tryLoadPoppinsFonts()]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  let fontFamily = 'helvetica';
  if (fontData) {
    try {
      doc.addFileToVFS('Poppins-Regular.ttf', fontData.regular);
      doc.addFont('Poppins-Regular.ttf', 'Poppins', 'normal');
      doc.addFileToVFS('Poppins-Bold.ttf', fontData.bold);
      doc.addFont('Poppins-Bold.ttf', 'Poppins', 'bold');
      fontFamily = 'Poppins';
    } catch {
      fontFamily = 'helvetica';
    }
  }
  return { doc, logo, fontFamily };
}

/**
 * Draws subtle static vector network nodes & lines inside the dark Navy header band.
 */
function drawHeaderNetwork(doc: jsPDF, headerHeight: number) {
  const nodes: Array<[number, number, number]> = [
    [96, headerHeight * 0.85, 0.9],
    [114, headerHeight * 0.42, 1.3],
    [134, headerHeight * 0.72, 1.0],
    [146, headerHeight * 0.22, 1.1],
    [164, headerHeight * 0.48, 1.4],
    [176, headerHeight * 0.84, 0.8],
    [188, headerHeight * 0.26, 1.0],
    [200, headerHeight * 0.62, 1.2],
    [82, headerHeight * 0.3, 0.7],
    [122, headerHeight * 0.14, 0.7],
  ];
  const edges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 4],
    [2, 5],
    [4, 5],
    [4, 6],
    [4, 7],
    [6, 7],
    [5, 7],
    [8, 1],
    [8, 9],
    [9, 3],
  ];

  doc.setDrawColor(...WM_LINE_DARK);
  doc.setLineWidth(0.28);
  edges.forEach(([i, j]) => {
    doc.line(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1]);
  });

  nodes.forEach(([nx, ny, nr], idx) => {
    doc.setFillColor(...(idx % 3 === 1 ? WM_CORE_DARK : WM_NODE_DARK));
    doc.circle(nx, ny, nr * 0.85, 'F');
    if (idx % 3 === 1) {
      doc.setFillColor(...TEXT_WHITE);
      doc.circle(nx, ny, nr * 0.35, 'F');
    }
  });
}

/**
 * Draws a whisper-light static vector network watermark in safe page margins
 * (bottom-right & top-right edge) so it never obscures pricing tables or body text.
 */
function drawPageWatermark(doc: jsPDF) {
  const nodes: Array<[number, number, number]> = [
    [140, 274, 0.9],
    [156, 260, 1.1],
    [172, 269, 0.95],
    [186, 250, 1.2],
    [200, 262, 0.85],
    [194, 277, 0.8],
    [164, 245, 0.9],
    [179, 232, 0.75],
    [199, 238, 0.85],
  ];
  const edges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [1, 6],
    [2, 3],
    [6, 3],
    [3, 4],
    [2, 5],
    [4, 5],
    [6, 7],
    [7, 8],
    [3, 8],
  ];

  doc.setDrawColor(...WM_LINE_LIGHT);
  doc.setLineWidth(0.24);
  edges.forEach(([i, j]) => {
    doc.line(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1]);
  });
  doc.setFillColor(...WM_NODE_LIGHT);
  nodes.forEach(([nx, ny, nr]) => {
    doc.circle(nx, ny, nr * 0.75, 'F');
  });

  // Tiny complementary left-margin accent nodes near footer
  const leftNodes: Array<[number, number, number]> = [
    [10, 262, 0.7],
    [22, 271, 0.9],
    [35, 264, 0.65],
    [18, 250, 0.6],
  ];
  doc.setDrawColor(...WM_LINE_LIGHT);
  doc.line(leftNodes[0][0], leftNodes[0][1], leftNodes[1][0], leftNodes[1][1]);
  doc.line(leftNodes[1][0], leftNodes[1][1], leftNodes[2][0], leftNodes[2][1]);
  doc.line(leftNodes[0][0], leftNodes[0][1], leftNodes[3][0], leftNodes[3][1]);
  doc.line(leftNodes[3][0], leftNodes[3][1], leftNodes[2][0], leftNodes[2][1]);
  doc.setFillColor(...WM_NODE_LIGHT);
  leftNodes.forEach(([nx, ny, nr]) => {
    doc.circle(nx, ny, nr * 0.72, 'F');
  });
}

function drawPrimaryHeader(
  doc: jsPDF,
  logo: { dataUrl: string; aspect: number } | null,
  fontFamily: string,
  settings: SiteSettings,
  docTitle: string,
  refText: string,
  statusText?: string,
) {
  const headerH = 42;
  doc.setFillColor(...DEEP_NAVY);
  doc.rect(0, 0, PAGE_WIDTH, headerH, 'F');
  doc.setFillColor(...DARK_TEAL);
  doc.rect(122, 0, PAGE_WIDTH - 122, headerH, 'F');

  // Subtle network vector mesh over dark header
  drawHeaderNetwork(doc, headerH);

  // Electric Cyan bottom accent bar
  doc.setFillColor(...ELECTRIC_CYAN);
  doc.rect(0, headerH - 1.2, PAGE_WIDTH, 1.2, 'F');

  if (logo) {
    const logoH = 12.5;
    const logoW = logoH * logo.aspect;
    doc.addImage(logo.dataUrl, 'PNG', MARGIN, 10, logoW, logoH);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...ELECTRIC_CYAN);
    if (settings.location) doc.text(settings.location, MARGIN + 0.4, 28.5);
    doc.setTextColor(...MUTED_LIGHT);
    const contactLine = [settings.email, settings.whatsappDisplay].filter(Boolean).join('  ·  ');
    if (contactLine) doc.text(contactLine, MARGIN + 0.4, 33.5);
  } else {
    doc.setTextColor(...TEXT_WHITE);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(17);
    doc.text(settings.businessName || 'Genius Digital', MARGIN, 18.5);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...ELECTRIC_CYAN);
    if (settings.location) doc.text(settings.location, MARGIN, 25);
    doc.setTextColor(...MUTED_LIGHT);
    const contactLine = [settings.email, settings.whatsappDisplay].filter(Boolean).join('  ·  ');
    if (contactLine) doc.text(contactLine, MARGIN, 30);
  }

  // Right-aligned title block
  doc.setTextColor(...TEXT_WHITE);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(docTitle.length > 14 ? 12.5 : 15);
  doc.text(docTitle, PAGE_WIDTH - MARGIN, 17, { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...MUTED_LIGHT);
  doc.text(refText, PAGE_WIDTH - MARGIN, 23.2, { align: 'right' });

  if (statusText) {
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...ELECTRIC_CYAN);
    doc.text(`STATUS: ${statusText.toUpperCase()}`, PAGE_WIDTH - MARGIN, 29.2, { align: 'right' });
  }
}

function drawContinuationHeader(
  doc: jsPDF,
  fontFamily: string,
  settings: SiteSettings,
  docTitle: string,
  refText: string,
) {
  doc.setFillColor(...DEEP_NAVY);
  doc.rect(0, 0, PAGE_WIDTH, 14, 'F');
  doc.setFillColor(...ELECTRIC_CYAN);
  doc.rect(0, 13.4, PAGE_WIDTH, 0.7, 'F');

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...TEXT_WHITE);
  doc.text((settings.businessName || 'GENIUS DIGITAL').toUpperCase(), MARGIN, 9);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED_LIGHT);
  doc.text(`${docTitle}  ·  ${refText}`, PAGE_WIDTH - MARGIN, 9, { align: 'right' });
}

function applyFootersAndPageNumbers(
  doc: jsPDF,
  fontFamily: string,
  settings: SiteSettings,
) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawPageWatermark(doc);

    // Subtle hairline + branded footer
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, PAGE_HEIGHT - 16, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 16);

    // Tiny cyan accent dot in left footer
    doc.setFillColor(...SECONDARY_TEAL);
    doc.circle(MARGIN + 1.2, PAGE_HEIGHT - 11.1, 0.9, 'F');

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...MUTED_DARK);
    doc.text(
      `${settings.businessName || 'Genius Digital'} · ${settings.location || 'Nairobi, Kenya'} · ${settings.email} · WhatsApp ${settings.whatsappDisplay}`,
      MARGIN + 4.5,
      PAGE_HEIGHT - 10.2,
    );

    doc.setFont(fontFamily, 'bold');
    doc.setTextColor(...MIDNIGHT_NAVY);
    doc.text(`Page ${p} of ${totalPages}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 10.2, {
      align: 'right',
    });
  }
}

export async function downloadQuotationPdf(
  quote: QuoteRecord,
  settings: SiteSettings,
): Promise<void> {
  const { doc, logo, fontFamily } = await createBrandedDoc();
  const refText = `Ref: ${quote.referenceId}`;

  drawPrimaryHeader(doc, logo, fontFamily, settings, 'QUOTATION', refText, quote.status);

  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > PAGE_HEIGHT - 24) {
      doc.addPage();
      drawContinuationHeader(doc, fontFamily, settings, 'QUOTATION', refText);
      y = 22;
    }
  };

  // Meta strip
  const issuedDate = quote.createdAt ? new Date(quote.createdAt) : new Date();
  const validUntil = new Date(issuedDate.getTime() + (quote.validityDays || 30) * 86_400_000);

  doc.setFillColor(...SURFACE_PRINT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, 20, 2, 2, 'FD');

  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.4);
  doc.text('ISSUE DATE', MARGIN + 5, y + 6.5);
  doc.text('VALID UNTIL', MARGIN + 52, y + 6.5);
  doc.text('CURRENCY', MARGIN + 102, y + 6.5);
  doc.text('ESTIMATE TOTAL', PAGE_WIDTH - MARGIN - 5, y + 6.5, { align: 'right' });

  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.8);
  doc.text(formatDate(issuedDate.toISOString()), MARGIN + 5, y + 13.8);
  doc.text(formatDate(validUntil.toISOString()), MARGIN + 52, y + 13.8);
  doc.text('KES (Estimate)', MARGIN + 102, y + 13.8);
  doc.text(formatKes(quote.totalKes), PAGE_WIDTH - MARGIN - 5, y + 13.8, { align: 'right' });

  y += 28;

  // Client & Studio columns
  const colW = CONTENT_WIDTH / 2 - 4;
  doc.setTextColor(...SECONDARY_TEAL);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('PREPARED FOR', MARGIN, y);
  doc.text('FROM', MARGIN + colW + 8, y);

  y += 5.5;
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10.5);
  doc.text(quote.fullName, MARGIN, y);
  doc.text(settings.businessName || 'Genius Digital', MARGIN + colW + 8, y);

  y += 5;
  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  const leftLines: string[] = [];
  if (quote.organisation) leftLines.push(quote.organisation);
  leftLines.push(quote.email);
  leftLines.push(quote.phone);
  leftLines.push(`Preferred contact: ${quote.preferredContact}`);
  doc.text(leftLines, MARGIN, y);

  const rightLines = [
    settings.location,
    settings.email,
    settings.whatsappDisplay ? `WhatsApp: ${settings.whatsappDisplay}` : '',
  ].filter(Boolean);
  doc.text(rightLines, MARGIN + colW + 8, y);

  y += Math.max(leftLines.length, rightLines.length) * 4.6 + 7;

  // Project summary
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  y += 7;

  doc.setTextColor(...SECONDARY_TEAL);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('PROJECT OVERVIEW', MARGIN, y);
  y += 5.5;

  if (quote.projectTitle || quote.projectType) {
    doc.setTextColor(...MIDNIGHT_NAVY);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.2);
    const titleStr = [quote.projectTitle, quote.projectType].filter(Boolean).join('  ·  ');
    const titleLines = doc.splitTextToSize(titleStr, CONTENT_WIDTH);
    doc.text(titleLines, MARGIN, y);
    y += titleLines.length * 4.8 + 1.5;
  }

  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.9);
  const descLines = doc.splitTextToSize(quote.description || '', CONTENT_WIDTH);
  doc.text(descLines, MARGIN, y);
  y += descLines.length * 4.4 + 3;

  if (quote.estimatedBudget) {
    doc.text(`Client budget note: ${quote.estimatedBudget}`, MARGIN, y);
    y += 4.8;
  }
  if (quote.additionalNotes) {
    const noteLines = doc.splitTextToSize(`Additional notes: ${quote.additionalNotes}`, CONTENT_WIDTH);
    doc.text(noteLines, MARGIN, y);
    y += noteLines.length * 4.2 + 2;
  }

  y += 5;

  // Services table header
  const colService = MARGIN + 3;
  const colQty = MARGIN + 106;
  const colUnit = MARGIN + 132;
  const colTax = MARGIN + 148;
  const colAmount = PAGE_WIDTH - MARGIN - 3;

  const drawTableHeader = () => {
    doc.setFillColor(...MIDNIGHT_NAVY);
    doc.rect(MARGIN, y, CONTENT_WIDTH, 9, 'F');
    doc.setFillColor(...ELECTRIC_CYAN);
    doc.rect(MARGIN, y + 8.4, CONTENT_WIDTH, 0.6, 'F');
    doc.setTextColor(...TEXT_WHITE);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(7.8);
    doc.text('SERVICE / DESCRIPTION', colService, y + 5.8);
    doc.text('QTY', colQty, y + 5.8, { align: 'right' });
    doc.text('UNIT (KES)', colUnit, y + 5.8, { align: 'right' });
    doc.text('TAX', colTax, y + 5.8, { align: 'right' });
    doc.text('AMOUNT (KES)', colAmount, y + 5.8, { align: 'right' });
    y += 9;
  };

  ensureSpace(22);
  drawTableHeader();

  // Line items
  quote.selectedServices.forEach((line, idx) => {
    if (y + 14 > PAGE_HEIGHT - 28) {
      doc.addPage();
      drawContinuationHeader(doc, fontFamily, settings, 'QUOTATION', refText);
      y = 22;
      drawTableHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(...ROW_ALT);
      doc.rect(MARGIN, y, CONTENT_WIDTH, 12, 'F');
    }
    doc.setTextColor(...MIDNIGHT_NAVY);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8.8);
    const titleTrunc = doc.splitTextToSize(line.title, 88)[0] || line.title;
    doc.text(titleTrunc, colService, y + 5.2);

    doc.setTextColor(...MUTED_DARK);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.text(line.unitLabel || 'Project', colService, y + 9.4);

    doc.setFontSize(8.6);
    doc.setTextColor(...MIDNIGHT_NAVY);
    doc.text(String(line.quantity), colQty, y + 6.8, { align: 'right' });
    doc.text(Math.round(line.unitPriceKes).toLocaleString('en-KE'), colUnit, y + 6.8, {
      align: 'right',
    });
    doc.text(`${quote.taxRatePct}%`, colTax, y + 6.8, { align: 'right' });
    doc.setFont(fontFamily, 'bold');
    doc.text(Math.round(line.lineAmountKes).toLocaleString('en-KE'), colAmount, y + 6.8, {
      align: 'right',
    });

    y += 12;
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  });

  // Totals block
  y += 6;
  const hasDiscount = Number(quote.discountKes || 0) > 0;
  ensureSpace(hasDiscount ? 42 : 34);
  const totalsLeft = MARGIN + 102;
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED_DARK);
  doc.text('Subtotal', totalsLeft, y + 4);
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.text(formatKes(quote.subtotalKes), colAmount, y + 4, { align: 'right' });

  if (hasDiscount) {
    y += 6.5;
    doc.setTextColor(...MUTED_DARK);
    const label = quote.discountLabel ? `Discount (${quote.discountLabel})` : 'Discount';
    doc.text(label.slice(0, 34), totalsLeft, y + 4);
    doc.setTextColor(...SECONDARY_TEAL);
    doc.text(`- ${formatKes(quote.discountKes || 0)}`, colAmount, y + 4, { align: 'right' });
  }

  y += 6.5;
  doc.setTextColor(...MUTED_DARK);
  doc.text(`Tax (${quote.taxRatePct}% working estimate)`, totalsLeft, y + 4);
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.text(formatKes(quote.taxAmountKes), colAmount, y + 4, { align: 'right' });

  y += 8;
  doc.setFillColor(...MIDNIGHT_NAVY);
  doc.roundedRect(totalsLeft - 4, y - 1, PAGE_WIDTH - MARGIN - (totalsLeft - 4), 10.5, 1.5, 1.5, 'F');
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...TEXT_WHITE);
  doc.text('Estimated Total', totalsLeft, y + 6);
  doc.setTextColor(...ELECTRIC_CYAN);
  doc.text(formatKes(quote.totalKes), colAmount, y + 6, { align: 'right' });

  y += 18;
  ensureSpace(38);

  // Payment & Terms
  doc.setTextColor(...SECONDARY_TEAL);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('TERMS, PAYMENT & ESTIMATE NOTES', MARGIN, y);
  y += 4.8;

  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.9);
  const termsText = [
    settings.quoteTerms || '',
    'Payment instructions are issued upon written agreement and confirmed invoice. Online payments are not active through this PDF.',
  ]
    .filter(Boolean)
    .join('\n');
  const termsLines = doc.splitTextToSize(termsText, CONTENT_WIDTH);
  termsLines.forEach((ln: string) => {
    ensureSpace(6);
    doc.text(ln, MARGIN, y);
    y += 3.9;
  });
  y += 8;

  // Authorized Signature Block
  ensureSpace(30);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  y += 6.5;
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('CLIENT ACCEPTANCE & AUTHORIZATION', MARGIN, y);
  y += 13;

  doc.setDrawColor(...MUTED_DARK);
  doc.setLineWidth(0.25);
  doc.line(MARGIN, y, MARGIN + 62, y);
  doc.line(MARGIN + 72, y, MARGIN + 120, y);
  doc.line(MARGIN + 130, y, PAGE_WIDTH - MARGIN, y);
  y += 4.3;
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...MUTED_DARK);
  doc.text('Client Name & Signature', MARGIN, y);
  doc.text('Date', MARGIN + 72, y);
  doc.text(`Authorized Signature · ${settings.businessName || 'Genius Digital'}`, MARGIN + 130, y);

  applyFootersAndPageNumbers(doc, fontFamily, settings);
  doc.save(`Genius-Digital-Quote-${quote.referenceId}.pdf`);
}

export async function downloadInvoicePdf(
  invoice: PortalInvoiceRecord,
  payments: PortalPaymentRecord[],
  settings: SiteSettings,
): Promise<void> {
  const { doc, logo, fontFamily } = await createBrandedDoc();
  const refText = `No: ${invoice.invoiceNumber}`;

  drawPrimaryHeader(doc, logo, fontFamily, settings, 'INVOICE', refText, invoice.paymentStatus);

  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > PAGE_HEIGHT - 24) {
      doc.addPage();
      drawContinuationHeader(doc, fontFamily, settings, 'INVOICE', refText);
      y = 22;
    }
  };

  doc.setFillColor(...SURFACE_PRINT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, 20, 2, 2, 'FD');

  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.4);
  doc.text('ISSUE DATE', MARGIN + 5, y + 6.5);
  doc.text('DUE DATE', MARGIN + 50, y + 6.5);
  doc.text('AMOUNT PAID', MARGIN + 98, y + 6.5);
  doc.text('BALANCE DUE', PAGE_WIDTH - MARGIN - 5, y + 6.5, { align: 'right' });

  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.8);
  doc.text(formatDate(invoice.issueDate), MARGIN + 5, y + 13.8);
  doc.text(formatDate(invoice.dueDate), MARGIN + 50, y + 13.8);
  doc.text(formatKes(invoice.amountPaidKes), MARGIN + 98, y + 13.8);
  doc.text(formatKes(invoice.balanceKes), PAGE_WIDTH - MARGIN - 5, y + 13.8, { align: 'right' });

  y += 28;

  const colW = CONTENT_WIDTH / 2 - 4;
  doc.setTextColor(...SECONDARY_TEAL);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('BILLED TO', MARGIN, y);
  doc.text('FROM', MARGIN + colW + 8, y);

  y += 5.5;
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10.5);
  doc.text(invoice.clientName || 'Client', MARGIN, y);
  doc.text(settings.businessName || 'Genius Digital', MARGIN + colW + 8, y);

  y += 5;
  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  const leftLines: string[] = [];
  if (invoice.businessName) leftLines.push(invoice.businessName);
  if (invoice.clientEmail) leftLines.push(invoice.clientEmail);
  leftLines.push(`Project: ${invoice.projectName}`);
  doc.text(leftLines, MARGIN, y);

  const rightLines = [
    settings.location,
    settings.email,
    settings.whatsappDisplay ? `WhatsApp: ${settings.whatsappDisplay}` : '',
  ].filter(Boolean);
  doc.text(rightLines, MARGIN + colW + 8, y);

  y += Math.max(leftLines.length, rightLines.length) * 4.6 + 8;

  const colDesc = MARGIN + 3;
  const colQty = MARGIN + 106;
  const colUnit = MARGIN + 134;
  const colAmount = PAGE_WIDTH - MARGIN - 3;

  const drawTableHeader = () => {
    doc.setFillColor(...MIDNIGHT_NAVY);
    doc.rect(MARGIN, y, CONTENT_WIDTH, 9, 'F');
    doc.setFillColor(...ELECTRIC_CYAN);
    doc.rect(MARGIN, y + 8.4, CONTENT_WIDTH, 0.6, 'F');
    doc.setTextColor(...TEXT_WHITE);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(7.8);
    doc.text('ITEM / DESCRIPTION', colDesc, y + 5.8);
    doc.text('QTY', colQty, y + 5.8, { align: 'right' });
    doc.text('UNIT (KES)', colUnit, y + 5.8, { align: 'right' });
    doc.text('AMOUNT (KES)', colAmount, y + 5.8, { align: 'right' });
    y += 9;
  };

  ensureSpace(22);
  drawTableHeader();

  invoice.lineItems.forEach((line, idx) => {
    if (y + 14 > PAGE_HEIGHT - 28) {
      doc.addPage();
      drawContinuationHeader(doc, fontFamily, settings, 'INVOICE', refText);
      y = 22;
      drawTableHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(...ROW_ALT);
      doc.rect(MARGIN, y, CONTENT_WIDTH, 12, 'F');
    }
    doc.setTextColor(...MIDNIGHT_NAVY);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8.8);
    const trunc = doc.splitTextToSize(line.description, 92)[0] || line.description;
    doc.text(trunc, colDesc, y + 5.2);

    doc.setTextColor(...MUTED_DARK);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.text(line.unitLabel || 'Item', colDesc, y + 9.4);

    doc.setFontSize(8.6);
    doc.setTextColor(...MIDNIGHT_NAVY);
    doc.text(String(line.quantity), colQty, y + 6.8, { align: 'right' });
    doc.text(Math.round(line.unitPriceKes).toLocaleString('en-KE'), colUnit, y + 6.8, { align: 'right' });
    doc.setFont(fontFamily, 'bold');
    doc.text(Math.round(line.lineAmountKes).toLocaleString('en-KE'), colAmount, y + 6.8, { align: 'right' });

    y += 12;
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  });

  y += 6;
  ensureSpace(44);
  const totalsLeft = MARGIN + 102;
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED_DARK);
  doc.text('Subtotal', totalsLeft, y + 4);
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.text(formatKes(invoice.subtotalKes), colAmount, y + 4, { align: 'right' });

  y += 6.5;
  doc.setTextColor(...MUTED_DARK);
  doc.text(`Tax (${invoice.taxRatePct}%)`, totalsLeft, y + 4);
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.text(formatKes(invoice.taxAmountKes), colAmount, y + 4, { align: 'right' });

  y += 6.5;
  doc.setTextColor(...MUTED_DARK);
  doc.text('Total Invoice', totalsLeft, y + 4);
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.text(formatKes(invoice.totalKes), colAmount, y + 4, { align: 'right' });

  y += 6.5;
  doc.setFont(fontFamily, 'normal');
  doc.setTextColor(...MUTED_DARK);
  doc.text('Verified Payments', totalsLeft, y + 4);
  doc.setTextColor(...SECONDARY_TEAL);
  doc.text(`- ${formatKes(invoice.amountPaidKes)}`, colAmount, y + 4, { align: 'right' });

  y += 8;
  doc.setFillColor(...MIDNIGHT_NAVY);
  doc.roundedRect(totalsLeft - 4, y - 1, PAGE_WIDTH - MARGIN - (totalsLeft - 4), 10.5, 1.5, 1.5, 'F');
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...TEXT_WHITE);
  doc.text('Balance Due', totalsLeft, y + 6);
  doc.setTextColor(...ELECTRIC_CYAN);
  doc.text(formatKes(invoice.balanceKes), colAmount, y + 6, { align: 'right' });

  y += 16;
  const relatedPayments = payments.filter((p) => p.invoiceId === invoice.id);
  if (relatedPayments.length > 0) {
    ensureSpace(18);
    doc.setTextColor(...SECONDARY_TEAL);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8);
    doc.text('PAYMENT HISTORY', MARGIN, y);
    y += 5;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...MUTED_DARK);
    relatedPayments.forEach((p) => {
      ensureSpace(8);
      const line = `${formatDate(p.paidAt || p.createdAt)} · ${p.method} · Ref: ${p.mpesaReceiptNumber || p.reference} · ${formatKes(p.amountKes)} · ${p.status}`;
      doc.text(line, MARGIN, y);
      y += 4.8;
    });
    y += 5;
  }

  ensureSpace(22);
  doc.setTextColor(...SECONDARY_TEAL);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('PAYMENT INSTRUCTIONS & NOTES', MARGIN, y);
  y += 4.8;
  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  const notesText =
    invoice.notes ||
    `Please quote invoice number ${invoice.invoiceNumber} on all bank transfers or M-Pesa confirmations and email proof to ${settings.email}.`;
  const noteLines = doc.splitTextToSize(notesText, CONTENT_WIDTH);
  noteLines.forEach((ln: string) => {
    ensureSpace(6);
    doc.text(ln, MARGIN, y);
    y += 4.1;
  });

  applyFootersAndPageNumbers(doc, fontFamily, settings);
  doc.save(`Genius-Digital-Invoice-${invoice.invoiceNumber}.pdf`);
}

export async function downloadReceiptPdf(
  payment: PortalPaymentRecord,
  invoice: PortalInvoiceRecord | undefined,
  settings: SiteSettings,
): Promise<void> {
  const { doc, logo, fontFamily } = await createBrandedDoc();
  const receiptRef = payment.mpesaReceiptNumber || payment.reference || payment.id;

  drawPrimaryHeader(
    doc,
    logo,
    fontFamily,
    settings,
    'PAYMENT RECEIPT',
    `Receipt: ${receiptRef}`,
    payment.status,
  );

  let y = 54;
  doc.setFillColor(...SURFACE_PRINT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, 22, 2, 2, 'FD');

  doc.setTextColor(...MUTED_DARK);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.5);
  doc.text('PAYMENT DATE', MARGIN + 5, y + 7);
  doc.text('METHOD', MARGIN + 56, y + 7);
  doc.text('INVOICE NO.', MARGIN + 104, y + 7);
  doc.text('AMOUNT RECEIVED', PAGE_WIDTH - MARGIN - 5, y + 7, { align: 'right' });

  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.text(formatDate(payment.paidAt || payment.createdAt), MARGIN + 5, y + 14.5);
  doc.text(payment.method, MARGIN + 56, y + 14.5);
  doc.text(payment.invoiceNumber, MARGIN + 104, y + 14.5);
  doc.text(formatKes(payment.amountKes), PAGE_WIDTH - MARGIN - 5, y + 14.5, { align: 'right' });

  y += 32;
  doc.setTextColor(...SECONDARY_TEAL);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(8);
  doc.text('RECEIVED FROM', MARGIN, y);
  y += 5.5;
  doc.setTextColor(...MIDNIGHT_NAVY);
  doc.setFontSize(11);
  doc.text(invoice?.clientName || invoice?.businessName || 'Valued Client', MARGIN, y);
  y += 5.5;
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED_DARK);
  if (invoice?.projectName) {
    doc.text(`Project: ${invoice.projectName}`, MARGIN, y);
    y += 5;
  }
  if (payment.notes) {
    const lines = doc.splitTextToSize(`Notes: ${payment.notes}`, CONTENT_WIDTH);
    doc.text(lines, MARGIN, y);
    y += lines.length * 4.5 + 4;
  }

  y += 12;
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  y += 8;
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_DARK);
  doc.text(
    `Thank you for choosing ${settings.businessName || 'Genius Digital'}. This receipt acknowledges the payment record above.`,
    MARGIN,
    y,
  );

  applyFootersAndPageNumbers(doc, fontFamily, settings);
  doc.save(`Genius-Digital-Receipt-${receiptRef}.pdf`);
}

export type BrandedDocumentType =
  | 'OFFICIAL LETTERHEAD'
  | 'BUSINESS PROPOSAL'
  | 'PROJECT BRIEF'
  | 'SERVICE AGREEMENT'
  | 'REPORT';

export interface LetterheadDocumentOptions {
  documentType: BrandedDocumentType;
  reference: string;
  recipient?: string;
  subject?: string;
  bodyText: string;
  includeSignatureBlock?: boolean;
}

/**
 * Standardized multi-purpose official Genius Digital A4 document generator
 * supporting letterheads, proposals, project briefs, agreements, and reports.
 */
export async function downloadLetterheadPdf(
  options: LetterheadDocumentOptions,
  settings: SiteSettings,
): Promise<void> {
  const { doc, logo, fontFamily } = await createBrandedDoc();
  const refText = `Ref: ${options.reference}`;

  drawPrimaryHeader(doc, logo, fontFamily, settings, options.documentType, refText);

  let y = 54;
  const ensureSpace = (needed: number) => {
    if (y + needed > PAGE_HEIGHT - 24) {
      doc.addPage();
      drawContinuationHeader(doc, fontFamily, settings, options.documentType, refText);
      y = 24;
    }
  };

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_DARK);
  doc.text(`Date: ${formatDate(new Date().toISOString())}`, MARGIN, y);
  y += 8;

  if (options.recipient) {
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SECONDARY_TEAL);
    doc.text('TO', MARGIN, y);
    y += 4.8;
    doc.setFontSize(10);
    doc.setTextColor(...MIDNIGHT_NAVY);
    const recLines = doc.splitTextToSize(options.recipient, CONTENT_WIDTH);
    doc.text(recLines, MARGIN, y);
    y += recLines.length * 4.8 + 6;
  }

  if (options.subject) {
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...MIDNIGHT_NAVY);
    const subLines = doc.splitTextToSize(options.subject, CONTENT_WIDTH);
    doc.text(subLines, MARGIN, y);
    y += subLines.length * 5.2 + 2;
    doc.setDrawColor(...ELECTRIC_CYAN);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, y, MARGIN + 34, y);
    y += 8;
  }

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MIDNIGHT_NAVY);
  const paragraphs = options.bodyText.split(/\n{2,}/);
  paragraphs.forEach((para) => {
    const wrapped = doc.splitTextToSize(para.trim(), CONTENT_WIDTH);
    wrapped.forEach((line: string) => {
      ensureSpace(6);
      doc.text(line, MARGIN, y);
      y += 4.8;
    });
    y += 3.5;
  });

  if (options.includeSignatureBlock) {
    y += 10;
    ensureSpace(32);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
    y += 14;
    doc.setDrawColor(...MUTED_DARK);
    doc.line(MARGIN, y, MARGIN + 65, y);
    doc.line(MARGIN + 105, y, PAGE_WIDTH - MARGIN, y);
    y += 4.5;
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED_DARK);
    doc.text(`For ${settings.businessName || 'Genius Digital'}`, MARGIN, y);
    doc.text('Recipient Signature & Date', MARGIN + 105, y);
  }

  applyFootersAndPageNumbers(doc, fontFamily, settings);
  const slug = options.documentType.toLowerCase().replace(/\s+/g, '-');
  doc.save(`Genius-Digital-${slug}-${options.reference}.pdf`);
}
