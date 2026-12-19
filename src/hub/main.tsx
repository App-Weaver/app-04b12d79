import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../app/globals.css";
import { HubApp } from "./HubApp";

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <HubApp />
    </StrictMode>,
  );
}
