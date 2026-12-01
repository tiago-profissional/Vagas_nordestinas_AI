import { useEffect } from "react";

export default function AiResume() {
  useEffect(() => {
    window.location.replace("/dashboard");
  }, []);

  return null;
}
