import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./shell/index.css";
import App from "./App.tsx";
import { loadAdapter } from "./chains/registry";
import { codeFromPath } from "./shell/proof/phoneLinks";
import { ProvePage } from "./shell/proof/ProvePage";

const root = createRoot(document.getElementById("root")!);

// The pool's code is its own chunk: a failed fetch (network blip, chunk replaced by a deploy)
// must show a way out, never a blank page.
Promise.resolve()
  .then(() => loadAdapter(window.location.search))
  .then((adapter) => {
    const { Provider } = adapter;
    // B52: a phone wallet's browser opened the proof page (/prove/<code>): only the covered wallet's send.
    const code = codeFromPath(window.location.pathname);
    root.render(
      <StrictMode>
        <Provider>
          {code ? <ProvePage code={code} {...adapter.proof} /> : <App adapter={adapter} />}
        </Provider>
      </StrictMode>,
    );
  })
  .catch(() => {
    root.render(
      <div className="devnet-badge">
        The page didn't load. <a href={window.location.href}>Reload</a>
      </div>,
    );
  });
