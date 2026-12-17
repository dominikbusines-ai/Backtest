import { AppShell } from "@/components/app-shell";
import { NotesBoard } from "@/components/notes-board";

export default function NotesPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <NotesBoard />
      </div>
    </AppShell>
  );
}
