"use client";

import { useMemo, useState } from "react";
import { Images } from "lucide-react";
import type { Trade } from "@/lib/types";
import { tradeSlides } from "@/lib/trade-gallery";
import { ImageGalleryDialog } from "@/components/image-gallery-dialog";

export function TradeImageGallery({ trades }: { trades: Trade[] }) {
  const [open, setOpen] = useState(false);
  const images = useMemo(() => tradeSlides(trades), [trades]);
  return <div>
    <button type="button" disabled={!images.length} onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line px-4 text-xs font-semibold text-lime hover:bg-white/5 disabled:opacity-40"><Images className="h-4 w-4" /> Bilder durchsehen ({images.length})</button>
    {open && images.length > 0 && <ImageGalleryDialog images={images} onClose={() => setOpen(false)} />}
  </div>;
}
