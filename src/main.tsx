import React from "react";
import ReactDOM from "react-dom/client";
import "./i18n";
import App from "./App";
import { AuthProvider } from "./auth/AuthContext";
import "./styles.css";
import { Invitation } from "./components/Invitation";
import { invitationHash } from "./auth/inviteValidation";

const invitation = location.pathname === "/auth/invite" || location.pathname === "/auth/invite/";
const hash = invitation ? invitationHash(new URL(location.href)) : null;
if (invitation) history.replaceState(null, "", "/auth/invite");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {invitation ? <Invitation hash={hash} /> : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </React.StrictMode>,
);
