import React from "react";
import { createRoot } from "react-dom/client";
import AdminApp from "./AdminApp";
import { adminConfiguration, createAdminClient } from "./adminClient";
import "./admin.css";
let client,
  configurationError = false;
try {
  client = createAdminClient(
    adminConfiguration(import.meta.env, import.meta.env.DEV)
  );
} catch {
  configurationError = true;
}
const onLocalOperator =
  import.meta.env.DEV && import.meta.env.VITE_ADMIN_LOCAL_DEMO === "true"
    ? async () => {
        const response = await fetch(
          "/admin-api/test-dev-identity/admin-bootstrap",
          { method: "POST", credentials: "omit", cache: "no-store" }
        );
        if (!response.ok) throw new Error("Local fixture unavailable");
        return response.json();
      }
    : undefined;
createRoot(document.getElementById("root")).render(
  <AdminApp
    client={client}
    configurationError={configurationError}
    onLocalOperator={onLocalOperator}
  />
);
