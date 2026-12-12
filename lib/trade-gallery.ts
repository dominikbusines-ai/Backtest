import type { Trade } from "@/lib/types";

export type TradeSlide = { id: string; src: string; alt: string; caption: string; href: string };

// Keep the caller's order and filters; entries without an image are skipped.
export function tradeSlides(trades: Trade[]): TradeSlide[] {
  return trades.flatMap((trade) => {
    if (!trade.screenshot_signed_url) return [];
    const date = trade.trade_date.split("-").reverse().join(".");
    const caption = `${trade.trade_mode === "live" ? "Live" : "Backtest"} · ${trade.instrument} · ${date}${trade.trade_time ? ` · ${trade.trade_time.slice(0, 5)}` : ""}`;
    return [{ id: trade.id, src: trade.screenshot_signed_url, alt: `Chart: ${caption}`, caption, href: `/trades/${trade.id}` }];
  });
}

export function galleryIndex(current: number, step: number, count: number) {
  return count > 0 ? Math.max(0, Math.min(count - 1, current + step)) : 0;
}

export function swipeStep(dx: number, dy: number) {
  return Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5 ? (dx < 0 ? 1 : -1) : 0;
}
