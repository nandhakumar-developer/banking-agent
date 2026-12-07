import type { Metadata } from "next";
import { AssistantCard } from "@/components/assistant/assistant-card";

export const metadata: Metadata = { title: "Video Call | TMB AI Banking Assistant" };

export default function AssistantPage() {
  return (
    <main className="call-page">
      <AssistantCard />
    </main>
  );
}
