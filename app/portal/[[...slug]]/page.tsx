import "@/app/features/portal/styles/global/base.css";
import "@/app/features/portal/styles/global/legacy-app.css";
import PortalRouter from "@/app/features/portal/PortalRouter";

export const metadata = {
  title: "Vagas Nordestinas",
};

export default function PortalPage() {
  return <PortalRouter />;
}
