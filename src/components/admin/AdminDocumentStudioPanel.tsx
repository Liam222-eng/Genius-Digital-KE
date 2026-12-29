import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { SiteSettings } from '../../types/models';
import { downloadLetterheadPdf, type BrandedDocumentType } from '../../lib/pdf';
import { formatDate, makeReferenceId } from '../../lib/format';
import { DocumentLetterhead } from '../DocumentLetterhead';

interface AdminDocumentStudioPanelProps {
  settings: SiteSettings;
  onNotify: (msg: string) => void;
}

const DOC_TYPES: BrandedDocumentType[] = [
  'OFFICIAL LETTERHEAD',
  'BUSINESS PROPOSAL',
  'PROJECT BRIEF',
  'SERVICE AGREEMENT',
  'REPORT',
];

export function AdminDocumentStudioPanel({
  settings,
  onNotify,
}: AdminDocumentStudioPanelProps) {
  const [documentType, setDocumentType] = useState<BrandedDocumentType>('OFFICIAL LETTERHEAD');
  const [reference, setReference] = useState(() => makeReferenceId('GD'));
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState(
    'Dear Client,\n\nThank you for partnering with Genius Digital. We are pleased to share this official document confirming our agreed direction, next steps, and deliverables.\n\nPlease reach out via email or WhatsApp should you have any questions or require adjustments prior to sign-off.',
  );
  const [includeSignature, setIncludeSignature] = useState(true);
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadLetterheadPdf(
        {
          documentType,
          reference: reference.trim() || makeReferenceId('GD'),
          recipient: recipient.trim() || undefined,
          subject: subject.trim() || undefined,
          bodyText: bodyText.trim() || ' ',
          includeSignatureBlock: includeSignature,
        },
        settings,
      );
      onNotify(`${documentType} PDF generated and downloaded.`);
    } catch {
      onNotify('Could not generate the document PDF right now.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-5 no-print">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5EE] dark:border-[#16404A] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#091929] dark:text-[#F4F7FA]">Branded Documents & Letterhead</h2>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-1">
              Preview, print, or export standardized A4 PDFs with your official logo, Poppins identity, and subtle static network watermark.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-secondary cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Print Preview
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs gd-btn-primary cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {exporting ? 'Generating PDF...' : 'Download A4 PDF'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Document Type</span>
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as BrandedDocumentType)}
              className="w-full px-3 py-2 text-sm gd-input"
            >
              {DOC_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Reference No.</span>
            <input
              type="text"
              value={reference}
              maxLength={40}
              onChange={(e) => setReference(e.target.value)}
              className="w-full px-3 py-2 text-sm gd-input font-mono"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Recipient (optional)</span>
            <input
              type="text"
              value={recipient}
              maxLength={140}
              placeholder="Client or organisation name"
              onChange={(e) => setRecipient(e.target.value)}
              className="w-full px-3 py-2 text-sm gd-input"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Subject / Heading</span>
          <input
            type="text"
            value={subject}
            maxLength={180}
            placeholder="e.g., Website Redesign Proposal — Phase 1"
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 text-sm gd-input"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Document Body</span>
          <textarea
            rows={5}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="w-full px-3 py-2.5 text-sm gd-input resize-y"
          />
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer">
          <input
            type="checkbox"
            checked={includeSignature}
            onChange={(e) => setIncludeSignature(e.target.checked)}
            className="accent-[#00F6C5] w-4 h-4 rounded"
          />
          Include authorized signature lines
        </label>
      </div>

      {/* Live Standardized Printable A4 Preview */}
      <DocumentLetterhead
        title={documentType}
        reference={reference || 'GD-DOC'}
        settings={settings}
      >
        <div className="space-y-5 text-sm text-[#091929]">
          <p className="text-xs text-[#4E6472]">Date: {formatDate(new Date().toISOString())}</p>

          {recipient.trim() && (
            <div>
              <p className="text-[11px] font-bold text-[#00A68F] tracking-wide uppercase">To</p>
              <p className="font-semibold text-[#091929] mt-0.5">{recipient}</p>
            </div>
          )}

          {subject.trim() && (
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-[#091929]">{subject}</h3>
              <div className="w-12 h-[3px] rounded-full bg-[#00F6C5]" aria-hidden="true" />
            </div>
          )}

          <div className="space-y-3 text-sm leading-relaxed text-[#18303E] whitespace-pre-line">
            {bodyText}
          </div>

          {includeSignature && (
            <div className="pt-8 mt-8 border-t border-[#CBDCE2] grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs text-[#4E6472]">
              <div className="pt-8 border-t border-[#6A8390]/60">
                For {settings.businessName || 'Genius Digital'}
              </div>
              <div className="pt-8 border-t border-[#6A8390]/60">
                Recipient Signature &amp; Date
              </div>
            </div>
          )}
        </div>
      </DocumentLetterhead>
    </div>
  );
}
