import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Expand, ImageOff } from "lucide-react";
import { getSignedPqrsScreenshotUrl } from "@/lib/pqrsService";
import type { PqrsAttachment } from "@/types";

interface PqrsAttachmentImageProps {
  attachment: PqrsAttachment;
}

export function PqrsAttachmentImage({ attachment }: PqrsAttachmentImageProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void getSignedPqrsScreenshotUrl(attachment.path)
      .then((url) => {
        if (active) setSignedUrl(url);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attachment.path]);

  if (loading) {
    return (
      <div className="w-48 h-28 rounded-xl bg-slate-100 border border-slate-200 animate-pulse" />
    );
  }

  if (!signedUrl) {
    return (
      <div className="w-48 h-24 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-[11px] text-slate-400 p-2">
        <ImageOff className="size-4" />
        <span className="truncate max-w-full">{attachment.file_name}</span>
      </div>
    );
  }

  return (
    <>
      <div className="group relative rounded-2xl overflow-hidden border border-slate-200 bg-white max-w-xs shadow-2xs">
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          className="block w-full text-left cursor-pointer"
        >
          <img
            src={signedUrl}
            alt={attachment.file_name}
            loading="lazy"
            className="w-full max-h-48 object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-slate-50/90 border-t border-slate-100 text-[10px] text-slate-600 font-medium">
            <span className="truncate">{attachment.file_name}</span>
            <Expand className="size-3 shrink-0 text-slate-400 group-hover:text-teal-600" />
          </div>
        </button>
      </div>

      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="max-w-4xl p-4 rounded-3xl bg-white border border-slate-200">
          <DialogHeader className="flex flex-row items-center justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="text-sm font-bold text-slate-900">
                {attachment.file_name}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Captura adjunta privada del hilo PQRS
              </DialogDescription>
            </div>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="rounded-xl gap-1.5 text-xs"
            >
              <a
                href={signedUrl}
                download={attachment.file_name}
                target="_blank"
                rel="noreferrer"
              >
                <Download className="size-3.5" />
                <span>Descargar</span>
              </a>
            </Button>
          </DialogHeader>
          <div className="max-h-[75vh] overflow-auto rounded-2xl border border-slate-100 bg-slate-50 flex items-center justify-center p-2">
            <img
              src={signedUrl}
              alt={attachment.file_name}
              className="max-w-full max-h-[70vh] object-contain rounded-xl"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
