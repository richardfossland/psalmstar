import { Component, type ComponentChildren } from "preact";
import { uiText } from "./uiText";

interface Props {
  children: ComponentChildren;
  onBack: () => void;
  onReload: () => void;
}

/** Feiler en skjerm, får man en vei videre i stedet for en svart storskjerm. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  override componentDidCatch(e: unknown): void {
    console.error(e);
    this.setState({ failed: true });
  }

  override render({ children, onBack, onReload }: Props) {
    if (!this.state.failed) return children;
    const t = uiText.feil;
    return (
      <div class="screen">
        <div class="message" role="alert">
          <h1>{t.tittel}</h1>
          <p>{t.tekst}</p>
          <div>
            <button class="secondary" onClick={onReload}>
              {t.lastPaaNytt}
            </button>
            <button
              class="primary"
              onClick={() => {
                this.setState({ failed: false });
                onBack();
              }}
            >
              {t.tilbake}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
