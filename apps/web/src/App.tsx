import { LogoIcon } from "./icons.tsx";

export function App() {
  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="logo">
            <LogoIcon />
          </span>
          Rainier Library
        </div>
      </header>

      <h1>Library</h1>
      <p className="lede">
        Every record your organization holds. Describe what you want in a sentence, and AI search
        finds the matching records.
      </p>
    </div>
  );
}
