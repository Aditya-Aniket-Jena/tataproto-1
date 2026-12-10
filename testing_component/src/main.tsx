import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "react-isokit/styles.css";
import "react-isokit/themes.css";
import "./preview.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
