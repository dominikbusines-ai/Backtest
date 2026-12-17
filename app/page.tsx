import { AppShell } from "@/components/app-shell";
import { BacktestForm } from "@/components/backtest-form";

export default function TradePage() {
  return (
    <AppShell>
      <h1 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">Trade erfassen</h1>
      <BacktestForm />
    </AppShell>
  );
}
