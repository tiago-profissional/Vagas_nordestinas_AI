import type { Metadata } from "next";

import "@/app/features/portal/styles/global/base.css";
import "@/app/features/portal/styles/global/legacy-app.css";
import PortalRouter from "@/app/features/portal/PortalRouter";
import { defaultPortalMetadata, jobShareMetadata } from "@/app/lib/job-share";

type PortalPageProps = {
  params: Promise<{ slug?: string[] }>;
};

// Card #53: /portal/jobs/[id] ganha título, descrição e imagem próprios
// (Open Graph/Twitter) para o link compartilhado mostrar a vaga.
export async function generateMetadata({ params }: PortalPageProps): Promise<Metadata> {
  const { slug } = await params;
  if (slug?.length === 2 && slug[0] === "jobs" && slug[1]) {
    let jobId = slug[1];
    try {
      jobId = decodeURIComponent(jobId);
    } catch {
      // mantém o valor cru se a URL estiver malformada
    }
    return jobShareMetadata(jobId);
  }
  return defaultPortalMetadata();
}

export default function PortalPage() {
  return <PortalRouter />;
}
