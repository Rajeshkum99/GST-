import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { processUploadedSignatureFile } from '../utils/signatureCrypto';

interface SignaturePadProps {
  value?: string;
  companyName: string;
  signatoryName: string;
  designation: string;
  onChange: (dataUrl: string | undefined) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  value,
  companyName,
  signatoryName,
  designation,
  onChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [inkColor, setInkColor] = useState<'#0F294A' | '#0F172A'>('#0F294A');
  const [hasStrokes, setHasStrokes] = useState(false);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const displayW = 480;
    const displayH = 150;
    canvas.width = displayW * dpr;
    canvas.height = displayH * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = 480 / Math.max(1, rect.width);
    const scaleY = 150 / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPointRef.current) return;

    const pt = getPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const commitCanvasToParent = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    commitCanvasToParent();
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    setHasStrokes(false);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    try {
      const processed = await processUploadedSignatureFile(file, removeWhiteBg);
      handleClearCanvas();
      onChange(processed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load signature image.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
      {/* Draw or Upload Area */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            <PenTool className="w-3.5 h-3.5 text-[#0F294A]" />
            <span>Draw Signature (Mouse or Touch)</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInkColor('#0F294A')}
              className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                inkColor === '#0F294A' ? 'bg-[#0F294A] text-white border-[#0F294A]' : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Blue Ink
            </button>
            <button
              type="button"
              onClick={() => setInkColor('#0F172A')}
              className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                inkColor === '#0F172A' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Black Ink
            </button>
            <button
              type="button"
              onClick={handleClearCanvas}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Eraser className="w-3 h-3" />
              <span>Clear Pad</span>
            </button>
          </div>
        </div>

        <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-[150px] touch-none cursor-crosshair block bg-white"
          />
          {!hasStrokes && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
              Sign inside this box — auto-applies as your digital signature
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleUploadFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Signature Image</span>
            </button>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={removeWhiteBg}
                onChange={(e) => setRemoveWhiteBg(e.target.checked)}
              />
              <span>Transparent paper bg</span>
            </label>
          </div>

          {value && (
            <button
              type="button"
              onClick={() => {
                handleClearCanvas();
                onChange(undefined);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-red-700 hover:bg-red-50 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove Saved</span>
            </button>
          )}
        </div>

        {uploadError && (
          <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-700">{uploadError}</div>
        )}
      </div>

      {/* Live Digital Signature Stamp Preview */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
          <span>Invoice Footer Preview</span>
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <ShieldCheck className="w-3.5 h-3.5" />
            SHA-256 e-Sign Stamp
          </span>
        </div>

        <div className="my-3 bg-white border border-slate-200 rounded-lg p-3.5 text-right space-y-1.5">
          <div className="font-bold uppercase text-xs text-slate-900">For {companyName || 'YOUR COMPANY'}</div>
          <div className="h-14 flex items-center justify-end">
            {value ? (
              <img
                src={value}
                alt="Saved digital signature"
                className="max-h-14 max-w-[200px] object-contain"
              />
            ) : (
              <span className="text-[11px] italic text-slate-400">No signature image drawn or uploaded yet</span>
            )}
          </div>
          <div className="inline-block text-left border border-emerald-200 bg-emerald-50/70 rounded px-2 py-1 text-[10px] text-emerald-900">
            <div className="font-bold">Digitally Signed by {signatoryName || 'Authorised Signatory'}</div>
            <div className="text-[9.5px] text-emerald-800">{designation || 'Authorised Signatory'} · SHA-256 Verified</div>
          </div>
          <div className="text-[11px] font-medium text-slate-800 pt-0.5">Authorised Signatory</div>
        </div>

        <p className="text-[11px] text-slate-500">
          Printed on A4 PDF &amp; invoice previews along with per-invoice SHA-256 tamper-evident hash when enabled.
        </p>
      </div>
    </div>
  );
};
