import React from 'react';
import { X, Download, ShieldCheck, Clock, ExternalLink } from 'lucide-react';

interface DocumentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  fileName: string;
  mimeType?: string;
  signedUrl: string;
  expiresInSeconds?: number;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  open,
  onClose,
  title,
  fileName,
  mimeType,
  signedUrl,
  expiresInSeconds = 120,
}) => {
  if (!open || !signedUrl) return null;

  const isPdf =
    mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização de ${fileName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="bg-white border border-stone-200 rounded-2xl max-w-4xl w-full h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 bg-[#faf8f6]">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Acesso Privado via Link Assinado Temporário</span>
              <span className="inline-flex items-center gap-1 text-stone-600 ml-2">
                <Clock className="w-3 h-3" />
                Validade: {expiresInSeconds}s
              </span>
            </div>
            <div className="text-sm font-display font-bold text-stone-900">
              {title} — <span className="font-mono text-xs text-stone-600">{fileName}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold rounded-lg"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir em Nova Guia</span>
            </a>
            <a
              href={signedUrl}
              download={fileName}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-burgundy-900 hover:bg-burgundy-800 text-white text-xs font-semibold rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar Arquivo</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualização do documento"
              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-stone-100 p-3 flex items-center justify-center overflow-auto">
          {isPdf ? (
            <iframe
              src={signedUrl}
              title={fileName}
              className="w-full h-full rounded-lg border border-stone-300 bg-white"
            />
          ) : (
            <img
              src={signedUrl}
              alt={fileName}
              className="max-w-full max-h-full object-contain rounded-lg border border-stone-300 bg-white shadow-xs"
            />
          )}
        </div>
      </div>
    </div>
  );
};
