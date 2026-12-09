import { AuthGate } from "@/components/AuthGate";
import { TabBar } from "@/components/TabBar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <main className="app-main mx-auto max-w-md space-y-4 px-4 pb-28">{children}</main>
      <TabBar />
    </AuthGate>
  );
}
