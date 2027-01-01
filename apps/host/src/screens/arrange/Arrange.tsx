import guide from "../../../../../content/guide.nb.json";
import { MODES } from "../songs/singers";
import { uiText } from "../../uiText";

const t = guide.arrangor;

/** For den som arrangerer: utstyr, spillemåter og hjelp, på én skjerm. */
export function Arrange({ onBack }: { onBack: () => void }) {
  const ways: [string, string][] = [...MODES.map((m): [string, string] => [uiText.spillemaate[m].navn, t.maater[m]]), [uiText.turnering.tittel, t.maater.turnering], [uiText.meny.leker.quiz.navn, t.maater.quiz], [uiText.solo.tittel, t.maater.solo]];
  return (
    <div class="screen">
      <div class="stage arrange">
        <header>
          <h1>{t.tittel}</h1>
          <button class="primary" onClick={onBack}>
            {uiText.meny.tilbake}
          </button>
        </header>
        <main>
          <section>
            <h2>{t.klart.tittel}</h2>
            <ol>
              {t.klart.steg.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>
          <section>
            <h2>{t.maaterTittel}</h2>
            <dl>
              {ways.map(([name, text]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <h2>{t.hjelp.tittel}</h2>
            <dl>
              {t.hjelp.svar.map(([q, a]) => (
                <div key={q}>
                  <dt>{q}</dt>
                  <dd>{a}</dd>
                </div>
              ))}
            </dl>
          </section>
        </main>
      </div>
    </div>
  );
}
